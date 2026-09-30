from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.crypto import get_crypto
from app.core.errors import NotFoundError
from app.db import get_session
from app.models.users import User
from app.services.auth import (
    SIGN_IN_STATUSES,
    AccessClaims,
    AuthError,
    AuthService,
    ForbiddenError,
    decode_access_token,
    revoked_key,
)
from app.services.email import EmailSender, get_email_sender
from app.services.email_verification import EmailVerificationService
from app.services.sms import SmsSender, get_sms_sender

DbSession = Annotated[AsyncSession, Depends(get_session)]
AppSettings = Annotated[Settings, Depends(get_settings)]


def get_redis(request: Request) -> Redis:
    return request.app.state.redis


RedisDep = Annotated[Redis, Depends(get_redis)]


def get_auth_service(
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
    sms: Annotated[SmsSender, Depends(get_sms_sender)],
) -> AuthService:
    return AuthService(session, redis, get_crypto(), sms, settings)


EmailSenderDep = Annotated[EmailSender, Depends(get_email_sender)]


def get_email_verification_service(
    session: DbSession, settings: AppSettings, sender: EmailSenderDep
) -> EmailVerificationService:
    return EmailVerificationService(session, get_crypto(), sender, settings)


_bearer = HTTPBearer(auto_error=False)


async def _check_token(token: str, settings: Settings, redis: Redis) -> AccessClaims:
    claims = decode_access_token(token, settings)
    if await redis.exists(revoked_key(claims.session_id)):
        raise AuthError("session revoked")
    return claims


async def get_claims(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    settings: AppSettings,
    redis: RedisDep,
) -> AccessClaims:
    if creds is None:
        raise AuthError("not signed in")
    return await _check_token(creds.credentials, settings, redis)


Claims = Annotated[AccessClaims, Depends(get_claims)]


async def get_optional_claims(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    settings: AppSettings,
    redis: RedisDep,
) -> AccessClaims | None:
    """Public routes: no token = signed out. A bad or expired token still answers 401
    (the app refreshes it) instead of silently showing the signed-out view."""
    if creds is None:
        return None
    return await _check_token(creds.credentials, settings, redis)


OptionalClaims = Annotated[AccessClaims | None, Depends(get_optional_claims)]


async def get_optional_user(claims: OptionalClaims, session: DbSession) -> User | None:
    """Public routes that adapt to the reader (community pages, feed, assistant): the
    signed-in user or None. Suspended accounts can still read and ask for help."""
    if claims is None:
        return None
    user = await session.get(User, claims.user_id)
    if user is None or user.status not in SIGN_IN_STATUSES:
        raise AuthError("not signed in")
    return user


OptionalUser = Annotated[User | None, Depends(get_optional_user)]


async def get_current_user(claims: Claims, session: DbSession) -> User:
    user = await session.get(User, claims.user_id)
    if user is None:
        raise AuthError("not signed in")
    if user.status != "active":
        raise ForbiddenError("account not active", code="account_inactive")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def get_current_user_allow_suspended(claims: Claims, session: DbSession) -> User:
    """For the few routes a suspended account keeps: its profile, claims about it, the
    right of reply and appeals. Every other route uses CurrentUser."""
    user = await session.get(User, claims.user_id)
    if user is None:
        raise AuthError("not signed in")
    if user.status not in SIGN_IN_STATUSES:
        raise ForbiddenError("account not active", code="account_inactive")
    return user


CurrentUserAllowSuspended = Annotated[User, Depends(get_current_user_allow_suspended)]


def require_demo_tools(settings: AppSettings) -> None:
    """Dev-only routes (/api/v1/dev): 404 unless APP_ENV=dev and DEMO_TOOLS is on."""
    if not settings.demo_tools_enabled:
        raise NotFoundError("not found")


def require_role(*roles: str):
    async def _check(user: CurrentUser) -> User:
        if user.role_code not in roles:
            raise ForbiddenError("not allowed")
        return user

    return _check
