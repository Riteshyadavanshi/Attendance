from fastapi import APIRouter, BackgroundTasks

from app.core.deps import DbSession
from app.core.exceptions import ServiceUnavailableError
from app.schemas import (
    APIResponse,
    LoginRequest,
    OtpRequest,
    RefreshRequest,
    SetPasswordRequest,
)
from app.services.accounts import account_service
from app.services.mailer import email_available, send_mails

router = APIRouter()


@router.post("/login")
async def login(body: LoginRequest, db: DbSession):
    return APIResponse(data=await account_service.login(db, body.identifier, body.password))


@router.post("/refresh")
async def refresh(body: RefreshRequest, db: DbSession):
    return APIResponse(data=await account_service.refresh(db, body.refresh_token))


@router.post("/otp/request")
async def request_otp(body: OtpRequest, db: DbSession, tasks: BackgroundTasks):
    """First step of both account activation and password reset."""
    if not email_available():
        raise ServiceUnavailableError("Email is not set up on the server yet. Contact HR.")
    mail = await account_service.request_otp(db, body.identifier)
    if mail:
        tasks.add_task(send_mails, [mail])
    return APIResponse(
        message="If this SAP ID or email is registered, a code was sent to the official email."
    )


@router.post("/otp/confirm")
async def confirm_otp(body: SetPasswordRequest, db: DbSession):
    await account_service.set_password_with_otp(db, body.identifier, body.code, body.password)
    return APIResponse(message="Password saved. You can sign in now.")
