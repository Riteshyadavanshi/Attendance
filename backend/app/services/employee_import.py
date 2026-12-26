"""Master CSV import: creates new employees and updates existing ones by SAP ID."""

import re
from uuid import UUID

from email_validator import EmailNotValidError, validate_email
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ServiceUnavailableError
from app.models import Employee, Role, User, UserRole
from app.services.accounts import UNUSABLE_PASSWORD

REQUIRED_COLUMNS = (
    "sap_id",
    "full_name",
    "email",
    "mobile_number",
    "workplace",
    "zone",
    "cadre",
)
ALIASES = {
    "employee_code": "sap_id",
    "employee_id": "sap_id",
    "name": "full_name",
    "employee_name": "full_name",
    "email_address": "email",
    "official_email": "email",
    "mobile": "mobile_number",
    "department": "cadre",
}
CADRES = ("HR", "IT", "Finance", "Civil", "Electrical", "Admin")
ZONES = ("Mumbai", "Pune", "Nagpur", "Nashik", "Aurangabad", "Amravati")

_LIMITS = {"sap_id": 50, "full_name": 255, "workplace": 255, "zone": 100, "cadre": 100}
_MOBILE = re.compile(r"^[6-9]\d{9}$")


def normalize_mobile(value: str) -> str | None:
    """10-digit Indian mobile number, or None if it is not one."""
    digits = re.sub(r"[\s\-()+]", "", value)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits if _MOBILE.match(digits) else None


def normalize_email(value: str) -> str | None:
    try:
        return validate_email(value, check_deliverability=False).normalized.lower()
    except EmailNotValidError:
        return None


async def import_employees(
    db: AsyncSession, org_id: UUID, rows: list[dict[str, str]], dry_run: bool
) -> dict:
    result = await db.execute(
        select(Employee)
        .options(selectinload(Employee.user).selectinload(User.roles))
        .where(Employee.organization_id == org_id)
    )
    employees = result.scalars().all()
    by_sap = {e.employee_code.lower(): e for e in employees}
    # Who owns each email and mobile, keyed by SAP ID, updated as rows are accepted.
    email_owner = {e.user.email.lower(): e.employee_code.lower() for e in employees}
    mobile_owner = {
        (normalize_mobile(e.mobile) or e.mobile): e.employee_code.lower()
        for e in employees
        if e.mobile
    }
    # Logins without an employee profile also hold their email address.
    orphans = await db.execute(
        select(User.email)
        .outerjoin(Employee, Employee.user_id == User.id)
        .where(User.organization_id == org_id, Employee.id.is_(None))
    )
    email_owner.update({email.lower(): "" for email in orphans.scalars()})

    # "mumbai" and "MUMBAI" must not become separate groups in reports.
    known_cadres = {c.lower(): c for c in (*CADRES, *(e.cadre for e in employees if e.cadre))}
    known_zones = {z.lower(): z for z in (*ZONES, *(e.zone for e in employees if e.zone))}

    role = await db.scalar(select(Role).where(Role.name == "employee"))
    if not role:
        raise ServiceUnavailableError("The 'employee' role is missing. Run the seed script first.")

    created = updated = unchanged = 0
    errors: list[dict] = []
    new_users: list[tuple[User, dict]] = []
    seen: set[str] = set()

    for line, row in enumerate(rows, start=2):
        if not any(row.values()):
            continue
        sap_id = row["sap_id"]
        key = sap_id.lower()
        problems = [f"{c} is empty" for c in REQUIRED_COLUMNS if not row[c]]
        problems += [f"{c} is too long" for c, n in _LIMITS.items() if len(row[c]) > n]
        if "@" in sap_id:
            problems.append("sap_id must not be an email address")

        email = normalize_email(row["email"]) if row["email"] else None
        if row["email"] and not email:
            problems.append("email is not valid")
        mobile = normalize_mobile(row["mobile_number"]) if row["mobile_number"] else None
        if row["mobile_number"] and not mobile:
            problems.append("mobile_number must be a 10-digit Indian mobile number")

        if key and key in seen:
            problems.append("sap_id appears more than once in this file")
        if email and email_owner.get(email, key) != key:
            problems.append("email belongs to another employee")
        if mobile and mobile_owner.get(mobile, key) != key:
            problems.append("mobile_number belongs to another employee")

        if problems:
            errors.append({"row": line, "sap_id": sap_id, "message": "; ".join(problems)})
            continue

        seen.add(key)
        email_owner[email] = key
        mobile_owner[mobile] = key
        values = {
            "full_name": row["full_name"],
            "mobile": mobile,
            "workplace": row["workplace"],
            "zone": known_zones.setdefault(row["zone"].lower(), row["zone"]),
            "cadre": known_cadres.setdefault(row["cadre"].lower(), row["cadre"]),
        }
        if row.get("designation"):
            values["designation"] = row["designation"][:255]

        employee = by_sap.get(key)
        if employee is None:
            created += 1
            if not dry_run:
                user = User(
                    organization_id=org_id,
                    email=email,
                    password_hash=UNUSABLE_PASSWORD,
                    is_activated=False,
                )
                new_users.append((user, {"employee_code": sap_id, **values}))
            continue

        changes = {k: v for k, v in values.items() if getattr(employee, k) != v}
        email_changed = employee.user.email.lower() != email
        # OTP goes to this address, so changing it hands over the account.
        if email_changed and {r.name for r in employee.user.roles} - {"employee"}:
            errors.append(
                {"row": line, "sap_id": sap_id,
                 "message": "email of an HR or admin account cannot be changed by import"}
            )  # fmt: skip
            continue
        if not changes and not email_changed:
            unchanged += 1
            continue
        updated += 1
        if not dry_run:
            for name, value in changes.items():
                setattr(employee, name, value)
            if email_changed:
                employee.user.email = email

    if not dry_run:
        # Release changed emails before inserting rows that may reuse them.
        await db.flush()
        db.add_all([user for user, _ in new_users])
        await db.flush()
        for user, values in new_users:
            db.add(UserRole(user_id=user.id, role_id=role.id, organization_id=org_id))
            db.add(Employee(organization_id=org_id, user_id=user.id, **values))
        await db.flush()

    return {
        "dry_run": dry_run,
        "created": created,
        "updated": updated,
        "unchanged": unchanged,
        "error_count": len(errors),
        "errors": errors[:200],
    }
