"""Optional email confirmation (the account works before it)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUserAllowSuspended, RedisDep, get_email_verification_service
from app.services.email_verification import EmailVerificationService

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

Verification = Annotated[EmailVerificationService, Depends(get_email_verification_service)]


class EmailVerifyIn(BaseModel):
    token: str = Field(
        min_length=16, max_length=128, description="the `token` query value of the email link"
    )


class EmailVerifyOut(BaseModel):
    verified: bool = True


class EmailResendOut(BaseModel):
    sent: bool = True


@router.post("/email/verify", response_model=EmailVerifyOut, summary="Confirm the email address")
async def verify_email(body: EmailVerifyIn, svc: Verification) -> EmailVerifyOut:
    """Anyone with the link (no sign-in needed): the web page `/verify-email?token=...`
    posts the token. Opening a link again after the address is confirmed answers
    success too.

    Errors: `400 email_token_invalid` (unknown, used, expired or replaced by a newer
    link, or the account's email changed since)."""
    await svc.verify(body.token)
    await svc.s.commit()
    return EmailVerifyOut()


@router.post(
    "/email/resend",
    response_model=EmailResendOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send a new email confirmation link",
)
async def resend_email_verification(
    user: CurrentUserAllowSuspended, redis: RedisDep, svc: Verification
) -> EmailResendOut:
    """Signed in (suspended accounts too). Emails a new link; older links stop working.

    Errors: `400 no_email`, `409 email_already_verified`, `429 rate_limited` (setting
    `email_resend_per_user_hour`), `503 email_unavailable` (the email server did not
    accept it)."""
    await svc.resend(user, redis)
    await svc.s.commit()
    return EmailResendOut()
