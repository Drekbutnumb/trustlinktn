from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Cookie, Depends, Header, Query, Request, Response, status
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, Claims, get_auth_service
from app.core.config import Settings
from app.core.rate_limit import hit
from app.services.auth import AuthError, AuthService, TokenPair
from app.services.login import LoginService
from app.services.nicknames import availability
from app.services.signup import SignupForm, SignupResult, SignupService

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
    is_new: bool = Field(default=False, description="true: this request created the account")
    deletion_cancelled: bool = Field(
        default=False,
        description="true: this sign-in cancelled an account deletion she had asked for (told "
        'once; the app says "Votre suppression est annulée")',
    )


NICKNAME_DESCRIPTION = (
    "public name: 3-20 characters, a-z 0-9 . _ (stored lowercase), unique; no phone "
    "number, label word or reserved name"
)
NICKNAME_CHECKS_PER_IP_MINUTE = 30


class SignupStartIn(BaseModel):
    phone: str = Field(
        min_length=6,
        max_length=32,
        description="Tunisian phone number (+216), any usual writing",
        examples=["+216 20 123 456"],
    )


class SignupVerifyIn(SignupStartIn):
    code: str = Field(
        pattern=r"^\d{6}$", description="the 6-digit code sent by SMS", examples=["123456"]
    )


class SignupTokenOut(BaseModel):
    signup_token: str = Field(description="send it with the form (single use)")
    expires_in: int = Field(description="seconds left to send the form")


class SignupIn(BaseModel):
    signup_token: str = Field(min_length=16, max_length=128)
    full_name: str = Field(
        min_length=2, max_length=80, description="private: only you and staff see it"
    )
    nickname: str = Field(min_length=1, max_length=40, description=NICKNAME_DESCRIPTION)
    email: str = Field(
        min_length=3, max_length=254, description="private; confirming it is optional"
    )
    password: str = Field(min_length=1, max_length=256)
    account_type: Literal["buyer", "store"]
    store_url: str | None = Field(
        default=None,
        max_length=2048,
        description="store accounts with a page elsewhere: the store's profile link "
        "(verification starts now)",
    )
    store_kind: Literal["page", "here"] | None = Field(
        default=None,
        description="store accounts: 'page' = it has a page elsewhere (store_url required); "
        "'here' = a store born on TrustLinkTN (store_name required; verified by the e-mail). "
        "Omitted with a store_url = 'page'",
    )
    store_name: str | None = Field(
        default=None,
        min_length=2,
        max_length=60,
        description="store born here: its name (must not look like a verified store's)",
    )
    language: Literal["ar", "fr", "en"] = "fr"
    device_key: str | None = Field(
        default=None,
        min_length=16,
        max_length=128,
        description="stable random id the app keeps per device (sessions list per device)",
    )
    platform: Literal["web", "android", "ios", "other"] = "web"


class SignupChallengeOut(BaseModel):
    """Store ownership verification started with the account (see /stores/ownership)."""

    challenge_id: str
    code: str = Field(description="put it in the store's bio, then run the check")
    expires_at: datetime
    platform: str
    handle: str | None


class NativeStoreOut(BaseModel):
    """A store born here (store_kind 'here'): its page on TrustLinkTN, verified once the
    account's e-mail is confirmed (`POST /auth/email/verify`)."""

    profile_id: str
    slug: str
    url: str
    name: str


class SignupOut(TokenOut):
    email_verification_sent: bool = Field(description="a confirmation link is on its way")
    store_challenge: SignupChallengeOut | None = None
    native_store: NativeStoreOut | None = None


class NicknameAvailableOut(BaseModel):
    available: bool
    reason: str | None = Field(
        default=None,
        description="null | nickname_invalid | nickname_reserved | nickname_not_allowed "
        "| nickname_taken",
    )


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def respond_with_tokens(
    pair: TokenPair, response: Response, is_web: bool, settings: Settings
) -> TokenOut:
    if is_web:
        response.set_cookie(
            REFRESH_COOKIE,
            pair.refresh_token,
            max_age=pair.refresh_max_age or settings.refresh_token_ttl_days * 86_400,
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
        deletion_cancelled=pair.deletion_cancelled,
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
    """Anyone. Sends a 6-digit sign-in code to the number (same answer whether or not it
    has an account). Returns how long the code stays valid. New accounts use `/signup/*`.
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
    """Anyone with the code, for an existing account (sign-up never happens here).
    Returns the access token (and the refresh token: body for mobile, cookie for web). Signing in
    during the days of a pending account deletion cancels it (`deletion_cancelled: true`, once).
    A staff account (moderator, admin) never signs in with a code alone: password first
    (`POST /auth/login`), then the code.
    Errors: `401 otp_invalid` (wrong or expired code), `401 otp_locked` (too many wrong
    codes), `401 account_deleted` (the account was deleted, or its deletion is due now),
    `404 no_account` (the number has no account: sign up; said only after the
    code is proven), `403 staff_password_required` (a staff account: said only after the code is
    proven), `403 account_inactive`, `422 invalid_identifier`."""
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


def get_signup_service(auth: Auth) -> SignupService:
    return SignupService(auth)


Signup = Annotated[SignupService, Depends(get_signup_service)]


@router.post(
    "/signup/start",
    response_model=OtpRequestOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Sign-up step 1: text a code to the phone",
)
async def signup_start(body: SignupStartIn, request: Request, svc: Signup) -> OtpRequestOut:
    """Anyone. Sends a 6-digit code to a Tunisian number. Same answer whether or not the
    number has an account. Returns how long the code stays valid.
    Errors: `422 phone_not_tunisian`, `422 invalid_identifier`, `429 rate_limited`."""
    ttl = await svc.start(body.phone, client_ip(request))
    await svc.s.commit()
    return OtpRequestOut(expires_in=ttl)


@router.post(
    "/signup/verify-phone",
    response_model=SignupTokenOut,
    summary="Sign-up step 2: confirm the phone with the code",
)
async def signup_verify_phone(body: SignupVerifyIn, svc: Signup) -> SignupTokenOut:
    """Anyone with the code. Returns a single-use sign-up token for the form (valid
    `expires_in` seconds).
    Errors: `401 otp_invalid`, `401 otp_locked`, `409 account_exists` (the number
    already has an account: sign in; said only after the code is proven), `409
    phone_account_deleted` (the account of this number was deleted: a moderator can free the
    number), `422 invalid_identifier`."""
    token, ttl = await svc.verify_phone(body.phone, body.code)
    await svc.s.commit()
    return SignupTokenOut(signup_token=token, expires_in=ttl)


def _signup_out(
    result: SignupResult, response: Response, is_web: bool, settings: Settings
) -> SignupOut:
    tokens = respond_with_tokens(result.tokens, response, is_web, settings)
    challenge = None
    if result.challenge is not None and result.store is not None:
        challenge = SignupChallengeOut(
            challenge_id=str(result.challenge.id),
            code=result.challenge.code,
            expires_at=result.challenge.expires_at,
            platform=result.store.platform_code,
            handle=result.store.current_handle,
        )
    return SignupOut(
        **tokens.model_dump(),
        email_verification_sent=result.email_verification_sent,
        store_challenge=challenge,
        native_store=NativeStoreOut(
            profile_id=str(result.native_store.profile.id),
            slug=result.native_store.slug,
            url=result.native_store.url,
            name=result.native_store.name,
        )
        if result.native_store is not None
        else None,
    )


@router.post(
    "/signup",
    response_model=SignupOut,
    status_code=status.HTTP_201_CREATED,
    summary="Sign-up step 3: create the account",
)
async def signup(
    body: SignupIn,
    request: Request,
    response: Response,
    svc: Signup,
    settings: AppSettings,
    x_client_type: ClientType = None,
) -> SignupOut:
    """Anyone holding a sign-up token. Creates the account and signs in (`is_new`: true;
    web gets the refresh cookie). A store with a page elsewhere (`store_kind` "page", or
    omitted with a `store_url`) also gets its verification code (`store_challenge`). A
    store born here (`store_kind` "here" + `store_name`) gets its page on TrustLinkTN
    (`native_store`), verified once the e-mail is confirmed (`POST /auth/email/verify` or
    `/auth/email/verify-code`). A confirmation email is sent; the account works before it.
    Errors: `401 signup_token_invalid` (expired or used: confirm the phone again), `409
    account_exists`, `409 phone_account_deleted`, `409 nickname_taken`, `409 email_taken`, `409
    store_already_verified`, `409 store_name_taken` (too close to a verified store's name
    or handle), `422 full_name_invalid`, `422 nickname_invalid`, `422
    nickname_reserved`, `422 nickname_not_allowed` (phone number or label word), `422
    email_invalid`, `422 password_too_short`, `422 password_too_long`, `422
    password_too_common`, `422 password_contains_personal` (nickname or phone digits),
    `422 store_url_required`, `422 not_a_store`, `422 profile_link_needed`, `422
    invalid_identifier` (store link not understood), `422 store_url_not_allowed` (a link
    with "here"), `422 store_name_required`, `422 store_name_invalid` (3 to
    `store_name_max_length` characters), `422 phone_number_not_allowed` / `422
    accusation_not_allowed` (in the store name; `field`: "store_name")."""
    result = await svc.signup(
        SignupForm(
            signup_token=body.signup_token,
            full_name=body.full_name,
            nickname=body.nickname,
            email=body.email,
            password=body.password,
            account_type=body.account_type,
            store_url=body.store_url,
            language=body.language,
            store_kind=body.store_kind,
            store_name=body.store_name,
        ),
        device_key=body.device_key,
        platform=body.platform,
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await svc.s.commit()
    return _signup_out(result, response, x_client_type == "web", settings)


@router.get(
    "/nickname-available",
    response_model=NicknameAvailableOut,
    summary="Can I take this nickname?",
)
async def nickname_available(
    request: Request,
    auth: Auth,
    nickname: Annotated[str, Query(max_length=40, description=NICKNAME_DESCRIPTION)],
) -> NicknameAvailableOut:
    """Anyone (the sign-up form, while typing). `reason` says why not.
    Errors: `429 rate_limited`."""
    ip = client_ip(request)
    tag = auth.crypto.hmac("ip", ip).hex()[:32] if ip else "none"
    await hit(auth.redis, f"nickname:ip:{tag}", NICKNAME_CHECKS_PER_IP_MINUTE, 60)
    reason = await availability(auth.s, nickname)
    return NicknameAvailableOut(available=reason is None, reason=reason)


class LoginIn(BaseModel):
    identifier: str = Field(
        min_length=3,
        max_length=254,
        description="phone number (Tunisian by default) or e-mail address",
        examples=["22 510 101", "amira@exemple.tn"],
    )
    password: str = Field(min_length=1, max_length=128)
    device_key: str | None = Field(default=None, min_length=16, max_length=128)
    platform: Literal["web", "android", "ios", "other"] = "web"


class ResetStartIn(BaseModel):
    phone: str = Field(min_length=6, max_length=32, description=PHONE_DESCRIPTION)


class ResetVerifyIn(BaseModel):
    phone: str = Field(min_length=6, max_length=32, description=PHONE_DESCRIPTION)
    code: str = Field(pattern=r"^\d{6}$")


class ResetTokenOut(BaseModel):
    reset_token: str = Field(description="single use; send it with the new password")
    expires_in: int


class ResetIn(BaseModel):
    reset_token: str = Field(min_length=10, max_length=128)
    password: str = Field(min_length=1, max_length=128)
    device_key: str | None = Field(default=None, min_length=16, max_length=128)
    platform: Literal["web", "android", "ios", "other"] = "web"


@router.post("/login", response_model=TokenOut, summary="Sign in with a password")
async def login(
    body: LoginIn,
    request: Request,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    x_client_type: ClientType = None,
) -> TokenOut:
    """Anyone. Phone or e-mail + password. Same answer for an unknown account and a wrong
    password. Returns the tokens like `/otp/verify` (refresh cookie for web). Signing in during
    the days of a pending account deletion cancels it (`deletion_cancelled: true`, once).
    A staff account (moderator, admin) gets no tokens here: the right password sends a code by
    SMS and answers `401 staff_code_required` with `staff_token` and `expires_in`; finish with
    `POST /auth/staff/verify`.
    Errors: `401 invalid_credentials` (a deleted account too), `401 account_deleted` (its deletion
    is due now), `401 staff_code_required` (staff: second step), `429 rate_limited` (too many
    failures for this identifier: `retry_after_seconds`), `403 account_inactive`, `422
    invalid_identifier`."""
    pair = await LoginService(auth).login(
        body.identifier,
        body.password,
        device_key=body.device_key,
        platform=body.platform,
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await auth.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)


class StaffVerifyIn(BaseModel):
    """The staff sign-in's second step: the token from `staff_code_required` and the SMS code."""

    staff_token: str = Field(min_length=16, max_length=128)
    code: str = Field(
        pattern=r"^\d{6}$", description="the 6-digit code sent by SMS", examples=["123456"]
    )
    device_key: str | None = Field(default=None, min_length=16, max_length=128)
    platform: Literal["web", "android", "ios", "other"] = "web"


@router.post(
    "/staff/verify", response_model=TokenOut, summary="Staff sign-in: the code after the password"
)
async def staff_verify(
    body: StaffVerifyIn,
    request: Request,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    x_client_type: ClientType = None,
) -> TokenOut:
    """Staff (moderator, admin) after a right password at `POST /auth/login`. Checks the SMS code
    sent to the account's number and signs in (logged as `auth.staff_sign_in`). A staff sign-in
    lasts `STAFF_REFRESH_TOKEN_TTL_HOURS` (12 h), never extended by a refresh.
    Errors: `401 staff_token_invalid` (expired or unknown: sign in again), `401 otp_invalid`
    (with `attempts_left`), `401 otp_locked`, `403 account_inactive`."""
    pair = await LoginService(auth).staff_verify(
        body.staff_token,
        body.code,
        device_key=body.device_key,
        platform=body.platform,
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await auth.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)


@router.post(
    "/password/reset/start",
    response_model=OtpRequestOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Forgot password: send a code by SMS",
)
async def reset_start(body: ResetStartIn, request: Request, auth: Auth) -> OtpRequestOut:
    """Anyone. Tunisian numbers only. Same answer whether the number has an account.
    Errors: `422 phone_not_tunisian` / `invalid_identifier`, `429 rate_limited`."""
    ttl = await LoginService(auth).reset_start(body.phone, client_ip(request))
    await auth.s.commit()
    return OtpRequestOut(expires_in=ttl)


@router.post(
    "/password/reset/verify",
    response_model=ResetTokenOut,
    summary="Forgot password: check the code",
)
async def reset_verify(body: ResetVerifyIn, auth: Auth) -> ResetTokenOut:
    """Anyone with the code. Returns a single-use reset token (15 min). A staff account's
    password is never reset by an SMS code alone (it is the second factor): settings or an
    administrator (`python -m app.cli staff-password`).
    Errors: `401 otp_invalid` (with `attempts_left`) / `otp_locked`, `404 no_account` (only
    after the code is proven), `403 staff_reset_blocked` (a staff account, said only after the
    code is proven)."""
    token, ttl = await LoginService(auth).reset_verify(body.phone, body.code)
    await auth.s.commit()
    return ResetTokenOut(reset_token=token, expires_in=ttl)


@router.post("/password/reset", response_model=TokenOut, summary="Forgot password: set it")
async def reset_complete(
    body: ResetIn,
    request: Request,
    response: Response,
    auth: Auth,
    settings: AppSettings,
    x_client_type: ClientType = None,
) -> TokenOut:
    """Anyone with a reset token. Sets the new password (sign-up rules), signs every other
    session out and signs this device in.
    Errors: `401 reset_token_invalid`, `422 password_too_short` / `password_too_long` /
    `password_too_common` / `password_contains_personal`, `403 account_inactive`."""
    pair = await LoginService(auth).reset_complete(
        body.reset_token,
        body.password,
        device_key=body.device_key,
        platform=body.platform,
        user_agent=request.headers.get("user-agent"),
        ip=client_ip(request),
    )
    await auth.s.commit()
    return respond_with_tokens(pair, response, x_client_type == "web", settings)
