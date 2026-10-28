from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, EmailSenderDep
from app.api.v1.auth import Auth, ClientType, TokenOut, client_ip, respond_with_tokens
from app.services.staff_accounts.signin import StaffSignInService

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def get_staff_sign_in_service(auth: Auth, sender: EmailSenderDep) -> StaffSignInService:
    return StaffSignInService(auth, sender)


StaffSignIn = Annotated[StaffSignInService, Depends(get_staff_sign_in_service)]


class StaffSignInIn(BaseModel):
    email: str = Field(
        min_length=3,
        max_length=254,
        description="the staff account's e-mail address",
        examples=["sana.team@demo.trustlink.test"],
    )
    password: str = Field(min_length=1, max_length=128)
    device_key: str | None = Field(default=None, min_length=16, max_length=128)
    platform: Literal["web", "android", "ios", "other"] = "web"


class StaffVerifyIn(BaseModel):
    """The staff sign-in's second step: the token from `staff_code_required` and the e-mail code."""

    staff_token: str = Field(min_length=16, max_length=128)
    code: str = Field(
        pattern=r"^\d{6}$", description="the 6-digit code sent by e-mail", examples=["123456"]
    )
    device_key: str | None = Field(default=None, min_length=16, max_length=128)
    platform: Literal["web", "android", "ios", "other"] = "web"


@router.post("/staff/sign-in", response_model=TokenOut, summary="Staff sign-in: e-mail + password")
async def staff_sign_in(
    body: StaffSignInIn,
    request: Request,
    response: Response,
    svc: StaffSignIn,
    settings: AppSettings,
    x_client_type: ClientType = None,
) -> TokenOut:
    """Staff console (a moderator or an admin account; staff never sign in at `/auth/login`).
    Returns the tokens like `/auth/login` (refresh cookie for web); a staff sign-in lasts
    `STAFF_REFRESH_TOKEN_TTL_HOURS` (12 h), never extended by a refresh, and is logged as
    `auth.staff_sign_in` (`second_factor` "none"). When the account's e-mail code is on, the right
    password sends a 6-digit code to its e-mail and answers `401 staff_code_required` with
    `staff_token`, `expires_in` and `sent_to` (masked e-mail); finish with `POST
    /auth/staff/verify`.
    Errors: `401 invalid_credentials` (wrong e-mail, wrong password, or an account that is not
    staff: the same answer), `401 staff_code_required` (the e-mail code is on: second step),
    `403 account_inactive` (suspended), `429 rate_limited` (too many failures for this e-mail, or
    too many codes sent: `retry_after_seconds`), `503 email_unavailable` (the code could not be
    sent)."""
    pair = await svc.sign_in(
        body.email,
        body.password,
        device_key=body.device_key,
        platform=body.platform,
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await svc.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)


@router.post("/staff/verify", response_model=TokenOut, summary="Staff sign-in: the e-mail code")
async def staff_verify(
    body: StaffVerifyIn,
    request: Request,
    response: Response,
    svc: StaffSignIn,
    settings: AppSettings,
    x_client_type: ClientType = None,
) -> TokenOut:
    """Staff (moderator, admin) after `401 staff_code_required` at `POST /auth/staff/sign-in`.
    Checks the e-mail code and signs in (logged as `auth.staff_sign_in`, `second_factor`
    "email"). After `staff_email_code_max_attempts` wrong codes the token is spent.
    Errors: `401 staff_token_invalid` (expired, unknown or spent: sign in again), `401
    code_invalid` (wrong code, with `attempts_left`), `403 account_inactive`."""
    pair = await svc.verify(
        body.staff_token,
        body.code,
        device_key=body.device_key,
        platform=body.platform,
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await svc.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)
