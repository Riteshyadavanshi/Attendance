"""Sign-in by SAP ID or email, token refresh, and OTP activation / password reset."""

import hmac
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from jose import JWTError
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.exceptions import BadRequestError, TooManyRequestsError, UnauthorizedError
from app.core.rate_limit import rate_limiter
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_otp,
    hash_password,
    password_fingerprint,
    verify_password,
)
from app.models import Employee, OtpCode, User
from app.services.mailer import Mail
from app.services.timezone_utils import as_utc

settings = get_settings()

# Stored for employees who have not activated yet. Never a valid bcrypt hash.
UNUSABLE_PASSWORD = "!"

_WINDOW = 15 * 60
_MAX_FAILED_LOGINS = 10
_MAX_OTP_REQUESTS = 5
_INVALID_LOGIN = (
    "Invalid SAP ID/email or password. First time here? Activate your account first."
)
_INVALID_OTP = "Invalid or expired code. Request a new one and try again."


class AccountService:
    async def find_user(self, db: AsyncSession, identifier: str) -> User | None:
        value = identifier.strip().lower()
        query = (
            select(User)
            .options(selectinload(User.roles), selectinload(User.employee))
            .where(User.is_active.is_(True))
        )
        if "@" in value:
            query = query.where(func.lower(User.email) == value)
        else:
            query = query.join(Employee, Employee.user_id == User.id).where(
                func.lower(Employee.employee_code) == value
            )
        users = (await db.execute(query.limit(2))).scalars().all()
        # Refuse to guess if two organizations share the same ID.
        return users[0] if len(users) == 1 else None

    def _session(self, user: User) -> dict:
        roles = [r.name for r in user.roles]
        employee = user.employee
        return {
            "access_token": create_access_token(
                str(user.id),
                str(user.organization_id),
                roles,
                str(employee.id) if employee else None,
            ),
            "refresh_token": create_refresh_token(str(user.id), user.password_hash),
            "expires_in": settings.access_token_expire_minutes * 60,
            "user": {
                "id": user.id,
                "email": user.email,
                "roles": roles,
                "organization_id": user.organization_id,
                "employee_id": employee.id if employee else None,
                "full_name": employee.full_name if employee else None,
            },
        }

    async def login(self, db: AsyncSession, identifier: str, password: str) -> dict:
        key = f"login:{identifier.strip().lower()}"
        if await rate_limiter.count(key) >= _MAX_FAILED_LOGINS:
            raise TooManyRequestsError()

        user = await self.find_user(db, identifier)
        if not user or not user.is_activated or not verify_password(password, user.password_hash):
            await rate_limiter.hit(key, _WINDOW)
            raise UnauthorizedError(_INVALID_LOGIN)

        await rate_limiter.clear(key)
        user.last_login_at = datetime.now(timezone.utc)
        return self._session(user)

    async def refresh(self, db: AsyncSession, refresh_token: str) -> dict:
        try:
            payload = decode_token(refresh_token)
        except JWTError:
            raise UnauthorizedError("Invalid token") from None
        if payload.get("type") != "refresh":
            raise UnauthorizedError("Invalid token type")

        result = await db.execute(
            select(User)
            .options(selectinload(User.roles), selectinload(User.employee))
            .where(User.id == UUID(payload["sub"]), User.is_active.is_(True))
        )
        user = result.scalar_one_or_none()
        if not user or payload.get("pwf") != password_fingerprint(user.password_hash):
            raise UnauthorizedError("Invalid token")
        return self._session(user)

    async def request_otp(self, db: AsyncSession, identifier: str) -> Mail | None:
        """Create a code. Returns None silently when there is nothing to send, so the
        API response never reveals whether an account exists."""
        await rate_limiter.enforce(
            f"otp:{identifier.strip().lower()}", _MAX_OTP_REQUESTS, _WINDOW
        )
        user = await self.find_user(db, identifier)
        if not user:
            return None

        now = datetime.now(timezone.utc)
        latest = await db.scalar(
            select(OtpCode)
            .where(OtpCode.user_id == user.id)
            .order_by(OtpCode.created_at.desc())
            .limit(1)
        )
        if (
            latest
            and latest.consumed_at is None
            and as_utc(latest.created_at) > now - timedelta(seconds=settings.otp_resend_seconds)
        ):
            return None

        # Only the newest code is ever valid.
        await db.execute(
            update(OtpCode)
            .where(OtpCode.user_id == user.id, OtpCode.consumed_at.is_(None))
            .values(consumed_at=now)
        )
        code = f"{secrets.randbelow(1_000_000):06d}"
        db.add(
            OtpCode(
                user_id=user.id,
                code_hash=hash_otp(user.id, code),
                expires_at=now + timedelta(minutes=settings.otp_expire_minutes),
                created_at=now,
            )
        )
        await db.flush()
        name = user.employee.full_name if user.employee else "Colleague"
        return Mail(
            to=user.email,
            subject="Your verification code",
            body=(
                f"Dear {name},\n\n"
                f"Your verification code is {code}. "
                f"It is valid for {settings.otp_expire_minutes} minutes.\n\n"
                "Do not share this code with anyone. If you did not request it, "
                "you can ignore this email.\n"
            ),
        )

    async def set_password_with_otp(
        self, db: AsyncSession, identifier: str, code: str, password: str
    ) -> None:
        user = await self.find_user(db, identifier)
        if not user:
            raise BadRequestError(_INVALID_OTP)

        now = datetime.now(timezone.utc)
        otp = await db.scalar(
            select(OtpCode)
            .where(OtpCode.user_id == user.id, OtpCode.consumed_at.is_(None))
            .order_by(OtpCode.created_at.desc())
            .limit(1)
        )
        if not otp or as_utc(otp.expires_at) < now:
            raise BadRequestError(_INVALID_OTP)

        # Count the attempt atomically and commit it, because raising rolls back.
        counted = await db.execute(
            update(OtpCode)
            .where(OtpCode.id == otp.id, OtpCode.attempts < settings.otp_max_attempts)
            .values(attempts=OtpCode.attempts + 1)
            .execution_options(synchronize_session=False)
        )
        await db.commit()
        if counted.rowcount != 1 or not hmac.compare_digest(
            otp.code_hash, hash_otp(user.id, code.strip())
        ):
            raise BadRequestError(_INVALID_OTP)

        # Claim the code, so two parallel requests cannot both use it.
        claimed = await db.execute(
            update(OtpCode)
            .where(OtpCode.id == otp.id, OtpCode.consumed_at.is_(None))
            .values(consumed_at=now)
            .execution_options(synchronize_session=False)
        )
        if claimed.rowcount != 1:
            raise BadRequestError(_INVALID_OTP)

        user.password_hash = hash_password(password)
        user.is_activated = True
        await db.flush()
        await rate_limiter.clear(f"login:{identifier.strip().lower()}")


account_service = AccountService()
