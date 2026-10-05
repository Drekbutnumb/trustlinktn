"""The account and its security (build map 8b, ACC-3 and ACC-6): what the settings page changes
about the account itself, and the devices signed in to it.

Everything is the signed-in person's own. Her full name, e-mail and phone are private (herself and
staff): they appear in her own settings only, never in another response. The e-mail and the phone
change only once the new one is proved (a link or code, an SMS code); the password change signs the
other devices out. Logic lives in `app.services.account`; these routes only translate.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request, status

from app.api.deps import (
    AppSettings,
    Claims,
    CurrentUser,
    CurrentUserAllowSuspended,
    DbSession,
    EmailSenderDep,
    RedisDep,
    get_auth_service,
)
from app.api.v1.account_schemas import (
    EmailChangeConfirmIn,
    EmailChangeConfirmOut,
    EmailChangeStartIn,
    EmailChangeStartOut,
    MySessionOut,
    MySessionsOut,
    MySettingsOut,
    MySettingsPatchIn,
    OtherSessionsRevokedOut,
    PasswordChangeIn,
    PasswordChangeOut,
    PhoneChangeStartIn,
    PhoneChangeStartOut,
    PhoneChangeVerifyIn,
    PhoneChangeVerifyOut,
    SecurityChoicesIn,
    SecurityChoicesOut,
    SessionDeviceOut,
)
from app.api.v1.auth import client_ip
from app.core.crypto import get_crypto
from app.services.account.alerts import alert_enabled, set_alert
from app.services.account.email_change import EmailChangeService
from app.services.account.password import PasswordChangeService
from app.services.account.phone_change import PhoneChangeService
from app.services.account.profile import AccountProfileService
from app.services.account.sessions import SessionService
from app.services.auth import AuthService

router = APIRouter(prefix="/api/v1/me", tags=["account"])

Auth = Annotated[AuthService, Depends(get_auth_service)]
SessionId = Annotated[uuid.UUID, Path(description="a sign-in `id` of `GET /me/sessions`")]


# ---------- the settings page ----------


@router.get("/settings", response_model=MySettingsOut, summary="My account settings")
async def get_account_settings(
    user: CurrentUserAllowSuspended, session: DbSession
) -> MySettingsOut:
    """Signed-in user (a suspended account too). Her own account as the settings page shows it:
    nickname and when it can change again (`nickname_change_after`, null = now), full name, e-mail
    (and whether it is confirmed), her own phone in E.164, whether a password is set and when it
    last changed, language, and `protection` ("compte protégé 3 sur 4": phone, confirmed e-mail,
    password, alert on a new sign-in; facts of her own account, not the trust score). Private to
    her: nobody else's response ever carries these."""
    return await AccountProfileService(session, get_crypto()).view(user)


@router.patch(
    "/settings", response_model=MySettingsOut, summary="Change my name, language or nickname"
)
async def update_account_settings(
    body: MySettingsPatchIn, user: CurrentUser, session: DbSession
) -> MySettingsOut:
    """Signed-in, active user. Send only what changes (`null` or a missing field: unchanged).
    Returns the settings as they are now.

    The nickname is the public name and follows the sign-up's rules; it changes once every
    `nickname_change_days` (30). Errors: `409 nickname_too_soon` (with `next_at`), `409
    nickname_taken`, `422 nickname_invalid`, `422 nickname_reserved`, `422 nickname_not_allowed`
    (a phone number or a label word), `422 full_name_invalid` (2 to 80 characters), `422
    invalid_input` (an unknown language)."""
    svc = AccountProfileService(session, get_crypto())
    await svc.update(user, full_name=body.full_name, language=body.language, nickname=body.nickname)
    await session.commit()
    return await svc.view(user)


# ---------- e-mail ----------


@router.post("/email/change", response_model=EmailChangeStartOut, summary="Ask to change my e-mail")
async def start_email_change(
    body: EmailChangeStartIn,
    user: CurrentUser,
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
    sender: EmailSenderDep,
) -> EmailChangeStartOut:
    """Signed-in, active user. Mails the NEW address a link and a 6-digit code; the account keeps
    its address until one of them is sent back to `POST /me/email/confirm`. Only the newest e-mail
    works; both last `email_token_ttl_hours`.

    Errors: `422 email_invalid`, `409 email_unchanged` (already hers), `409 email_taken` (another
    account has it), `429 rate_limited` (3 asks per hour), `503 email_unavailable` (the e-mail
    server did not accept it)."""
    await EmailChangeService(session, redis, get_crypto(), sender, settings).start(user, body.email)
    await session.commit()
    return EmailChangeStartOut()


@router.post(
    "/email/confirm", response_model=EmailChangeConfirmOut, summary="Confirm my new e-mail"
)
async def confirm_email_change(
    body: EmailChangeConfirmIn,
    user: CurrentUser,
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
    sender: EmailSenderDep,
) -> EmailChangeConfirmOut:
    """Signed-in, active user (the same account that asked). Send the `token` of the e-mail's link
    or its 6-digit `code`: the new address becomes the account's and counts as confirmed (so a
    store born on TrustLinkTN waiting for its e-mail is verified, `native_store_verified`).

    Errors: `400 email_token_invalid` (token), `400 email_code_invalid` (code): wrong, used,
    expired, or replaced by a newer e-mail; `409 email_taken` (someone took it meanwhile); `429
    rate_limited` (5 tries per hour); `422 invalid_input` (send the token or the code, one of
    them)."""
    done = await EmailChangeService(session, redis, get_crypto(), sender, settings).confirm(
        user, token=body.token, code=body.code
    )
    await session.commit()
    return EmailChangeConfirmOut(email=done.email, native_store_verified=done.native_store_verified)


# ---------- phone ----------


@router.post(
    "/phone/change/start",
    response_model=PhoneChangeStartOut,
    summary="Ask to change my sign-in phone",
)
async def start_phone_change(
    body: PhoneChangeStartIn, request: Request, user: CurrentUser, auth: Auth
) -> PhoneChangeStartOut:
    """Signed-in, active user. Texts a 6-digit code to the NEW number (Tunisian only); the account
    keeps its number until `POST /me/phone/change/verify` gets the code back.

    Errors: `422 invalid_identifier` (not a phone number), `422 phone_not_tunisian`, `409
    phone_unchanged` (already hers), `409 phone_taken` (another account has it), `429
    rate_limited` (5 asks per day, and the sign-up's code limits)."""
    challenge_id, expires_at = await PhoneChangeService(auth).start(
        user, body.phone, client_ip(request)
    )
    await auth.s.commit()
    return PhoneChangeStartOut(challenge_id=challenge_id, expires_at=expires_at)


@router.post(
    "/phone/change/verify",
    response_model=PhoneChangeVerifyOut,
    summary="Confirm my new sign-in phone with the code",
)
async def verify_phone_change(
    body: PhoneChangeVerifyIn, user: CurrentUser, auth: Auth
) -> PhoneChangeVerifyOut:
    """Signed-in, active user (the same account that asked). The code sent to the new number moves
    the account to it: it becomes the sign-in number, and the OLD number gets a notice SMS. The
    move is written to the audit log.

    Errors: `401 otp_invalid` (wrong code, expired, replaced by a newer one, or not this
    account's challenge), `401 otp_locked` (too many wrong codes), `409 phone_taken` (taken
    meanwhile)."""
    phone = await PhoneChangeService(auth).verify(user, body.challenge_id, body.code)
    await auth.s.commit()
    return PhoneChangeVerifyOut(phone=phone)


# ---------- password ----------


@router.post("/password", response_model=PasswordChangeOut, summary="Change my password")
async def change_my_password(
    body: PasswordChangeIn,
    user: CurrentUserAllowSuspended,
    claims: Claims,
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
) -> PasswordChangeOut:
    """Signed-in user (a suspended account too). Sets a new password (argon2id, the sign-up's
    strength rules) and signs every other device out; this one stays signed in. `current` may be
    left out only while the account has no password yet.

    Errors: `400 wrong_password`, `422 password_too_short`, `422 password_too_long`, `422
    password_too_common`, `422 password_contains_personal` (nickname or phone digits), `422
    password_unchanged` (the same as now), `429 rate_limited` (10 tries per hour)."""
    revoked = await PasswordChangeService(session, redis, get_crypto(), settings).change(
        user, body.current, body.new, claims.session_id
    )
    await session.commit()
    return PasswordChangeOut(other_sessions_revoked=revoked)


# ---------- the devices signed in ----------


@router.get(
    "/sessions", response_model=MySessionsOut, summary="The devices signed in to my account"
)
async def list_my_sessions(
    request: Request,
    user: CurrentUserAllowSuspended,
    claims: Claims,
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
) -> MySessionsOut:
    """Signed-in user (a suspended account too). Every device signed in to the account, the one
    making this request first (`current`), then the latest used. A device is named by browser and
    system read from its user agent; there is no address, token or hash. Also says whether the
    alert on a new sign-in is on (`PUT /me/security`)."""
    views = await SessionService(session, redis, settings).list_devices(
        user, claims.session_id, request.headers.get("user-agent")
    )
    return MySessionsOut(
        items=[
            MySessionOut(
                id=v.id,
                device=SessionDeviceOut(
                    platform=v.device.platform,  # type: ignore[arg-type]
                    browser=v.device.browser,
                    system=v.device.system,
                ),
                first_seen=v.first_seen,
                last_used_at=v.last_used_at,
                current=v.current,
            )
            for v in views
        ],
        alert_new_sign_in=await alert_enabled(session, user),
    )


@router.post(
    "/sessions/revoke-others",
    response_model=OtherSessionsRevokedOut,
    summary="Sign my other devices out",
)
async def revoke_my_other_sessions(
    user: CurrentUserAllowSuspended,
    claims: Claims,
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
) -> OtherSessionsRevokedOut:
    """Signed-in user (a suspended account too). Signs every other device out at once (their
    access and refresh tokens stop working); this one stays. Returns how many were signed out."""
    revoked = await SessionService(session, redis, settings).revoke_others(user, claims.session_id)
    await session.commit()
    return OtherSessionsRevokedOut(revoked=revoked)


@router.delete(
    "/sessions/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign one device out",
)
async def revoke_my_session(
    session_id: SessionId,
    user: CurrentUserAllowSuspended,
    claims: Claims,
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
) -> None:
    """Signed-in user (a suspended account too). Signs that device out (its access and refresh
    tokens stop working). No body.

    Errors: `409 current_session` (the device making this request: use the sign-out), `404
    session_not_found` (unknown, not hers, or already signed out)."""
    await SessionService(session, redis, settings).revoke(user, session_id, claims.session_id)
    await session.commit()


@router.put(
    "/security", response_model=SecurityChoicesOut, summary="Set the alert on a new sign-in"
)
async def set_my_security(
    body: SecurityChoicesIn, user: CurrentUserAllowSuspended, session: DbSession
) -> SecurityChoicesOut:
    """Signed-in user (a suspended account too). Turns "Me prévenir à chaque nouvelle connexion"
    on or off (on until she chooses). A sign-in from a device never seen on the account then
    writes a bell notification `account.new_sign_in` (with the device's browser and system)."""
    set_alert(user, body.alert_new_sign_in)
    await session.commit()
    return SecurityChoicesOut(alert_new_sign_in=await alert_enabled(session, user))
