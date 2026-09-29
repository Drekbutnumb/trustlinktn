"""Phone OTP sign-in (sign-up is the same flow: first verified login creates the account).

Refresh token: returned in the body (mobile). Web clients send `X-Client-Type: web`
and get it as an httpOnly cookie instead, never readable by JS.
"""

from typing import Annotated, Literal

from fastapi import APIRouter, Cookie, Depends, Header, Request, Response, status
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, Claims, get_auth_service
from app.core.config import Settings
from app.services.auth import AuthError, AuthService, TokenPair

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

REFRESH_COOKIE = "tl_refresh"
Auth = Annotated[AuthService, Depends(get_auth_service)]


PHONE_DESCRIPTION = "Phone number, any usual writing (Tunisian by default: +216 is added)"


class OtpRequestIn(BaseModel):
    phone: str = Field(
        min_length=6, max_length=32, description=PHONE_DESCRIPTION, examples=["+216 20 123 456"]
    )


class OtpRequestOut(BaseModel):
    expires_in: int = Field(description="seconds before the code expires")


class OtpVerifyIn(BaseModel):
    phone: str = Field(
        min_length=6, max_length=32, description=PHONE_DESCRIPTION, examples=["+216 20 123 456"]
    )
    code: str = Field(
        pattern=r"^\d{6}$", description="the 6-digit code sent by SMS", examples=["123456"]
    )
    device_key: str | None = Field(
        default=None,
        min_length=16,
        max_length=128,
        description="stable random id the app keeps per device (sessions list per device)",
    )
    platform: Literal["web", "android", "ios", "other"] = "web"


class RefreshIn(BaseModel):
    refresh_token: str | None = Field(
        default=None, description="mobile: the refresh token; web: omit it (sent as a cookie)"
    )


class TokenOut(BaseModel):
    access_token: str = Field(description="send as `Authorization: Bearer <token>`")
    token_type: str = "bearer"
    expires_in: int = Field(description="seconds before the access token expires")
    refresh_token: str | None = Field(
        default=None, description="null for web clients (httpOnly cookie instead)"
    )
    user_id: str
    role: str = Field(description="user | moderator | admin")
    is_new: bool = Field(default=False, description="true: this sign-in created the account")


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def respond_with_tokens(
    pair: TokenPair, response: Response, is_web: bool, settings: Settings
) -> TokenOut:
    if is_web:
        response.set_cookie(
            REFRESH_COOKIE,
            pair.refresh_token,
            max_age=settings.refresh_token_ttl_days * 86_400,
            httponly=True,
            secure=settings.is_prod,
            samesite="strict",
            path="/api/v1/auth",
        )
    return TokenOut(
        access_token=pair.access_token,
        expires_in=pair.access_expires_in,
        refresh_token=None if is_web else pair.refresh_token,
        user_id=str(pair.user.id),
        role=pair.user.role_code,
        is_new=pair.is_new_user,
    )


ClientType = Annotated[
    str | None,
    Header(description='"web": the refresh token comes as an httpOnly cookie, not in the body'),
]


@router.post(
    "/otp/request",
    response_model=OtpRequestOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send a sign-in code by SMS",
)
async def request_otp(body: OtpRequestIn, request: Request, auth: Auth) -> OtpRequestOut:
    """Anyone. Sends a 6-digit code to the number (sign-up and sign-in are the same flow).
    Returns how long the code stays valid.

    Errors: `422 invalid_identifier` (not a phone number), `429 rate_limited`."""
    ttl = await auth.request_otp(body.phone, client_ip(request))
    await auth.s.commit()
    return OtpRequestOut(expires_in=ttl)


@router.post("/otp/verify", response_model=TokenOut, summary="Sign in with the SMS code")
async def verify_otp(
    body: OtpVerifyIn,
    request: Request,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    x_client_type: ClientType = None,
) -> TokenOut:
    """Anyone with the code. The first verified sign-in creates the account (`is_new`).
    Returns the access token (and the refresh token: body for mobile, cookie for web).

    Errors: `401 otp_invalid` (wrong or expired code), `401 otp_locked` (too many wrong
    codes), `403 account_inactive`, `422 invalid_identifier`."""
    pair = await auth.verify_otp(
        body.phone,
        body.code,
        device_key=body.device_key,
        platform=body.platform,
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await auth.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)


@router.post("/refresh", response_model=TokenOut, summary="Get a new access token")
async def refresh_tokens(
    response: Response,
    auth: Auth,
    settings: AppSettings,
    body: RefreshIn | None = None,
    tl_refresh: Annotated[
        str | None, Cookie(description="web: the refresh cookie set at sign-in")
    ] = None,
    x_client_type: ClientType = None,
) -> TokenOut:
    """Anyone holding a refresh token (body for mobile, cookie for web). Rotates it:
    returns a new access token and a new refresh token; the old one stops working.

    Errors: `401 unauthorized` (missing, unknown or revoked token; an old token coming
    back signs the whole session out), `401 refresh_superseded` (another tab refreshed
    at the same moment: retry with the token it got), `403 account_inactive`."""
    token = (body.refresh_token if body else None) or tl_refresh
    if not token:
        raise AuthError("missing refresh token")
    pair = await auth.refresh(token)
    await auth.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Sign out")
async def logout(claims: Claims, response: Response, auth: Auth) -> None:
    """Signed-in user (a suspended account too). Ends this session (its access and
    refresh tokens) and clears the web refresh cookie. No body.

    Errors: `401 unauthorized`, `401 token_expired`."""
    await auth.logout(claims.session_id)
    await auth.s.commit()
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
