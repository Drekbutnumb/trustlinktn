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


class OtpRequestIn(BaseModel):
    phone: str = Field(min_length=6, max_length=32)


class OtpRequestOut(BaseModel):
    expires_in: int


class OtpVerifyIn(BaseModel):
    phone: str = Field(min_length=6, max_length=32)
    code: str = Field(pattern=r"^\d{6}$")
    device_key: str | None = Field(default=None, min_length=16, max_length=128)
    platform: Literal["web", "android", "ios", "other"] = "web"


class RefreshIn(BaseModel):
    refresh_token: str | None = None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    refresh_token: str | None = None  # omitted for web (cookie)
    user_id: str
    role: str
    is_new: bool = False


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


@router.post("/otp/request", response_model=OtpRequestOut, status_code=status.HTTP_202_ACCEPTED)
async def request_otp(body: OtpRequestIn, request: Request, auth: Auth) -> OtpRequestOut:
    ttl = await auth.request_otp(body.phone, client_ip(request))
    await auth.s.commit()
    return OtpRequestOut(expires_in=ttl)


@router.post("/otp/verify", response_model=TokenOut)
async def verify_otp(
    body: OtpVerifyIn,
    request: Request,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    x_client_type: Annotated[str | None, Header()] = None,
) -> TokenOut:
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


@router.post("/refresh", response_model=TokenOut)
async def refresh(
    response: Response,
    auth: Auth,
    settings: AppSettings,
    body: RefreshIn | None = None,
    tl_refresh: Annotated[str | None, Cookie()] = None,
    x_client_type: Annotated[str | None, Header()] = None,
) -> TokenOut:
    token = (body.refresh_token if body else None) or tl_refresh
    if not token:
        raise AuthError("missing refresh token")
    pair = await auth.refresh(token)
    await auth.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(claims: Claims, response: Response, auth: Auth) -> None:
    await auth.logout(claims.session_id)
    await auth.s.commit()
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
