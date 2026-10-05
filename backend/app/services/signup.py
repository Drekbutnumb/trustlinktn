"""Sign-up form: phone first (SMS code), then the form, in one transaction.

1. start: text a code (purpose "signup", Tunisian numbers only). Same answer whether
   or not the number has an account (no enumeration before the code is proven).
2. verify-phone: the code is proven -> a single-use signup token (Redis, keyed by its
   sha256, TTL setting `signup_token_ttl_seconds`). A number that already has an
   account gets `409 account_exists` here, only after the code.
3. signup: token + form. Everything is validated before anything is written; then the
   user, the phone identifier, the session, the store verification (store accounts)
   and the `email.verify` outbox job are written together. The token is consumed last.

Store accounts come in two kinds (`store_kind`): "page" (a page elsewhere: its link, then
the code in its bio; omitted with a `store_url` = "page") and "here" (a store born on
TrustLinkTN: its name; verified when the e-mail is confirmed, services/native_store.py).

Private fields (the user + staff only): full name and email, AES-GCM encrypted with the
identifier convention (aad = the field's type code: "full_name", "email"); the email is
also HMAC'd (type "email") for uniqueness and later sign-in lookup. The nickname is the
public name; `display_name` mirrors it for older readers.
"""

import hashlib
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import ValidationFailedError
from app.models.identity import Identifier, Profile
from app.models.ownership import OwnershipChallenge
from app.models.system import OutboxJob
from app.models.users import User
from app.services.auth import AuthError, AuthService, TokenPair
from app.services.claims import ConflictError
from app.services.email import decrypt_email, email_hmac, encrypt_email
from app.services.identity.service import IdentityService, resolve
from app.services.native_store import NativeStore, NativeStoreService
from app.services.nicknames import check_nickname
from app.services.ownership import (
    RESOLVABLE_STORE_PLATFORMS,
    OwnershipService,
    refuse_native_link,
)
from app.services.passwords import check_password, hash_password_async
from app.services.settings import get_setting

FULL_NAME_AAD = "full_name"
FULL_NAME_MIN, FULL_NAME_MAX = 2, 80
_EMAIL_RE = re.compile(
    r"^[a-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@(?=.{1,253}$)"
    r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*"
    r"\.[a-z]{2,63}$"
)


# ---------- private fields ----------


def validate_email(raw: str) -> str:
    """Trimmed, lowercase, and shaped like an address (else 422 email_invalid)."""
    email = raw.strip().lower()
    local = email.partition("@")[0]
    if (
        len(email) > 254
        or not _EMAIL_RE.fullmatch(email)
        or local.startswith(".")
        or local.endswith(".")
        or ".." in email
    ):
        raise ValidationFailedError("this email address doesn't look right", code="email_invalid")
    return email


def user_email(crypto: IdentifierCrypto, user: User) -> str | None:
    """The account's email in clear (own /me, staff). Storage helpers: services/email.py."""
    return decrypt_email(crypto, user.email_encrypted) if user.email_encrypted else None


def decrypt_full_name(crypto: IdentifierCrypto, user: User) -> str | None:
    if not user.full_name_encrypted:
        return None
    return crypto.decrypt(user.full_name_encrypted, aad=FULL_NAME_AAD)


def normalize_full_name(raw: str) -> str:
    name = " ".join(raw.split())
    if not FULL_NAME_MIN <= len(name) <= FULL_NAME_MAX:
        raise ValidationFailedError(
            f"{FULL_NAME_MIN} to {FULL_NAME_MAX} characters", code="full_name_invalid"
        )
    return name


async def find_user_by_phone(
    session: AsyncSession, crypto: IdentifierCrypto, phone_e164: str
) -> User | None:
    return await session.scalar(
        select(User)
        .join(Identifier, User.phone_identifier_id == Identifier.id)
        .where(
            Identifier.type_code == "phone",
            Identifier.value_hmac == crypto.hmac("phone", phone_e164),
        )
    )


# ---------- flow ----------


class AccountExistsError(ConflictError):
    code = "account_exists"


class PhoneAccountDeletedError(ConflictError):
    """The number belonged to an account that was deleted (ACC-7): the identity core keeps the
    number, so it cannot sign up again; a moderator can free it."""

    code = "phone_account_deleted"


async def refuse_taken_phone(
    session: AsyncSession, crypto: IdentifierCrypto, phone_e164: str
) -> None:
    """`409 account_exists` when an account holds this number, `409 phone_account_deleted` when
    the account that held it was deleted."""
    existing = await find_user_by_phone(session, crypto, phone_e164)
    if existing is None:
        return
    if existing.status == "deleted":
        raise PhoneAccountDeletedError(
            "the account of this number was deleted: ask a moderator to free the number"
        )
    raise AccountExistsError("this number already has an account, sign in instead")


class EmailTakenError(ConflictError):
    code = "email_taken"


def _token_key(token: str) -> str:
    return "signup:" + hashlib.sha256(token.encode()).hexdigest()


@dataclass
class SignupForm:
    signup_token: str
    full_name: str
    nickname: str
    email: str
    password: str
    account_type: str  # buyer | store
    store_url: str | None = None
    language: str = "fr"
    store_kind: str | None = None  # page | here (None: "page")
    store_name: str | None = None  # store_kind "here"


@dataclass
class SignupResult:
    tokens: TokenPair
    email_verification_sent: bool
    challenge: OwnershipChallenge | None = None
    store: Profile | None = None
    native_store: NativeStore | None = None  # store_kind "here"


class StoreUrlNotAllowedError(ValidationFailedError):
    code = "store_url_not_allowed"

    def __init__(self) -> None:
        super().__init__("a store born on TrustLinkTN has no link to send")
        self.extra = {"field": "store_url"}


class SignupService:
    def __init__(self, auth: AuthService):
        self.auth = auth
        self.s = auth.s
        self.redis = auth.redis
        self.crypto = auth.crypto

    async def start(self, raw_phone: str, ip: str | None) -> int:
        _, ttl = await self.auth.send_phone_code(raw_phone, "signup", ip, tunisian_only=True)
        return ttl

    async def verify_phone(self, raw_phone: str, code: str) -> tuple[str, int]:
        """(signup token, seconds valid). Errors: otp_invalid, otp_locked, account_exists,
        phone_account_deleted."""
        phone = await self.auth.check_phone_code(raw_phone, code, "signup")
        try:
            await refuse_taken_phone(self.s, self.crypto, phone)
        except (AccountExistsError, PhoneAccountDeletedError):
            await self.s.commit()  # the code is used up either way
            raise
        ttl = int(await get_setting(self.s, "signup_token_ttl_seconds"))
        token = secrets.token_urlsafe(32)
        await self.redis.set(_token_key(token), phone, ex=ttl)
        return token, ttl

    async def _phone_for(self, token: str) -> str:
        phone = await self.redis.get(_token_key(token))
        if not phone:
            raise AuthError(
                "sign-up session expired, confirm your number again", code="signup_token_invalid"
            )
        return phone.decode() if isinstance(phone, bytes) else phone

    async def _check_store_url(self, url: str | None) -> str:
        """Validate the store link without writing anything (ownership start redoes it)."""
        if not url or not url.strip():
            raise ValidationFailedError(
                "a store account needs the store's link", code="store_url_required"
            )
        resolved = resolve("profile", url)  # invalid_identifier
        parsed = resolved.profile
        if parsed is None:
            raise ValidationFailedError("that link is not a store profile", code="not_a_store")
        refuse_native_link(url)  # a TrustLinkTN store page: born here, not "a page elsewhere"
        if parsed.needs_resolution and parsed.platform not in RESOLVABLE_STORE_PLATFORMS:
            raise ValidationFailedError(
                "paste your store's profile link (for example tiktok.com/@name or "
                "facebook.com/name), not a share link",
                code="profile_link_needed",
            )
        ident = await IdentityService(self.s, self.crypto).find("profile", url)
        profile = (
            await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
            if ident
            else None
        )
        if profile:
            period = await OwnershipService(self.s, self.crypto).active_period(profile.id)
            if period and period.valid_until > datetime.now(UTC):
                raise ConflictError(
                    "this store is already verified by someone else",
                    code="store_already_verified",
                )
        return url.strip()

    async def signup(
        self,
        form: SignupForm,
        *,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> SignupResult:
        phone = await self._phone_for(form.signup_token)

        # ---- validate everything first ----
        full_name = normalize_full_name(form.full_name)
        nickname = await check_nickname(self.s, form.nickname)
        email = validate_email(form.email)
        e_hmac = email_hmac(self.crypto, email)
        if await self.s.scalar(select(User.id).where(User.email_hmac == e_hmac)):
            raise EmailTakenError("this email is already used by another account")
        min_length = int(await get_setting(self.s, "password_min_length"))
        check_password(form.password, min_length, nickname=nickname, phone_e164=phone)
        if form.account_type not in ("buyer", "store"):
            raise ValidationFailedError("buyer or store", code="account_type_invalid")
        store_url = store_name = None
        native = NativeStoreService(self.s, self.crypto)
        if form.account_type == "store":
            if form.store_kind == "here":
                if form.store_url and form.store_url.strip():
                    raise StoreUrlNotAllowedError()
                store_name = await native.check_name(form.store_name)
            elif form.store_kind in (None, "page"):
                store_url = await self._check_store_url(form.store_url)
            else:
                raise ValidationFailedError("page or here", code="store_kind_invalid")
        await refuse_taken_phone(self.s, self.crypto, phone)
        password_hash = await hash_password_async(form.password)

        # ---- write, one transaction ----
        now = datetime.now(UTC)
        ident, _ = await IdentityService(self.s, self.crypto).add(
            "phone", phone, source="user_signup"
        )
        user = User(
            id=uuid.uuid4(),
            phone_identifier_id=ident.id,
            role_code="user",
            display_name=nickname,
            nickname=nickname,
            language=form.language,
            full_name_encrypted=self.crypto.encrypt(full_name, aad=FULL_NAME_AAD),
            email_hmac=e_hmac,
            email_encrypted=encrypt_email(self.crypto, email),
            password_hash=password_hash,
            password_changed_at=now,
            account_type=form.account_type,
            last_active_at=now,
        )
        self.s.add(user)
        await self.s.flush()
        await self.s.refresh(user)

        challenge = profile = born_here = None
        if store_url:
            challenge, profile = await OwnershipService(self.s, self.crypto).start(user, store_url)
        if store_name:
            # Verified when the e-mail is confirmed: its challenge lives as long as the link.
            hours = int(await get_setting(self.s, "email_token_ttl_hours"))
            born_here = await native.create(
                user, store_name, email_expires_at=now + timedelta(hours=hours)
            )
        # Sends the confirmation link (the account works before it is confirmed).
        self.s.add(OutboxJob(job_type="email.verify", payload={"user_id": str(user.id)}))

        device = await self.auth._upsert_device(user.id, device_key, platform, user_agent, ip)
        pair = await self.auth._new_session(user, device.id if device else None, uuid.uuid4())
        pair.is_new_user = True
        await self.s.flush()

        # Single use: the first request to consume the token wins.
        if not await self.redis.getdel(_token_key(form.signup_token)):
            raise AuthError("sign-up session already used", code="signup_token_invalid")
        return SignupResult(pair, True, challenge, profile, born_here)
