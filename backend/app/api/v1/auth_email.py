"""Optional email confirmation (the account works before it). Confirming also verifies the
account's store born here ("Vérifiée sur TrustLinkTN")."""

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


class EmailCodeIn(BaseModel):
    code: str = Field(
        # ASCII, Arabic-Indic, Persian or full-width digits (the service reads them as one)
        pattern="^[0-9\u0660-\u0669\u06f0-\u06f9\uff10-\uff19]{6}$",
        description="the 6-digit code of the email",
        examples=["482913"],
    )


class EmailVerifyOut(BaseModel):
    verified: bool = True
    # A store born here is verified by this confirmation (tag "Vérifiée sur TrustLinkTN").
    native_store_verified: bool = False


class EmailResendOut(BaseModel):
    sent: bool = True


@router.post("/email/verify", response_model=EmailVerifyOut, summary="Confirm the email address")
async def verify_email(body: EmailVerifyIn, svc: Verification) -> EmailVerifyOut:
    """Anyone with the link (no sign-in needed): the web page `/verify-email?token=...`
    posts the token. Opening a link again after the address is confirmed answers
    success too. `native_store_verified`: the account's store born here is verified.

    Errors: `400 email_token_invalid` (unknown, used, expired or replaced by a newer
    link, or the account's email changed since)."""
    done = await svc.confirm_link(body.token)
    await svc.s.commit()
    return EmailVerifyOut(native_store_verified=done.native_store_verified)


@router.post(
    "/email/verify-code",
    response_model=EmailVerifyOut,
    summary="Confirm the email address with its code",
)
async def verify_email_code(
    body: EmailCodeIn, user: CurrentUserAllowSuspended, redis: RedisDep, svc: Verification
) -> EmailVerifyOut:
    """Signed in (suspended accounts too). The 6-digit code of the newest confirmation
    email (same lifetime as its link). Same result as the link: the address is confirmed
    and the account's store born here is verified (`native_store_verified`).

    Errors: `400 email_code_invalid` (wrong, used, expired or replaced by a newer email),
    `400 no_email`, `409 email_already_verified`, `429 rate_limited` (5 tries per account
    per hour)."""
    done = await svc.confirm_code(user, body.code, redis)
    await svc.s.commit()
    return EmailVerifyOut(native_store_verified=done.native_store_verified)


@router.post(
    "/email/resend",
    response_model=EmailResendOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send a new email confirmation link",
)
async def resend_email_verification(
    user: CurrentUserAllowSuspended, redis: RedisDep, svc: Verification
) -> EmailResendOut:
    """Signed in (suspended accounts too). Emails a new link and code; older ones stop
    working.

    Errors: `400 no_email`, `409 email_already_verified`, `429 rate_limited` (setting
    `email_resend_per_user_hour`), `503 email_unavailable` (the email server did not
    accept it)."""
    await svc.resend(user, redis)
    await svc.s.commit()
    return EmailResendOut()
