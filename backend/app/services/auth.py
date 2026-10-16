"""Phone OTP login + token sessions.

- OTP: 6 digits, stored as HMAC, limited attempts, short expiry, rate-limited.
- Same response whether the number has an account or not (no enumeration).
- Access token: short-lived JWT. Refresh token: random, stored hashed, rotated on use.
  Reusing an already-rotated refresh token revokes its whole family (theft signal).
- Revoked sessions are pushed to Redis so access tokens die before they expire.
"""

import hashlib
import hmac
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import jwt
from redis.asyncio import Redis
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.identity import Identifier
from app.models.users import Device, OtpChallenge, Session, User
from app.services.account.alerts import alert_new_device
from app.services.account_data.pending import cancel_if_pending
from app.services.identity.normalize import normalize_phone
from app.services.identity.service import IdentityService
from app.services.push.devices import revoke_push_devices
from app.services.settings import get_setting
from app.services.sms import SmsSender

JWT_ALG = "HS256"
# Account statuses that may hold a session. "suspended" can still reply and appeal.
SIGN_IN_STATUSES = ("active", "suspended")


class AuthError(AppError):
    status_code = 401
    code = "unauthorized"


class ForbiddenError(AppError):
    status_code = 403
    code = "forbidden"


@dataclass
class TokenPair:
    access_token: str
    refresh_token: str
    access_expires_in: int
    user: User
    is_new_user: bool = False
    # This sign-in cancelled a pending account deletion (ACC-7): told once.
    deletion_cancelled: bool = False


@dataclass
class AccessClaims:
    user_id: uuid.UUID
    session_id: uuid.UUID
    role: str


def _sha256(value: str) -> bytes:
    return hashlib.sha256(value.encode()).digest()


def revoked_key(session_id: uuid.UUID) -> str:
    return f"revoked:{session_id}"


class AuthService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis,
        crypto: IdentifierCrypto,
        sms: SmsSender,
        settings: Settings,
    ):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.sms = sms
        self.settings = settings

    def _ip_hash(self, ip: str | None) -> bytes | None:
        return self.crypto.hmac("ip", ip) if ip else None

    def _code_hash(self, challenge_phone_hmac: bytes, code: str) -> bytes:
        return self.crypto.hmac("otp", challenge_phone_hmac.hex() + ":" + code)

    # ---------- OTP ----------
    # One code flow for every purpose: "login", "signup", "business_phone" (a store's
    # public number). A code only works for the purpose it was sent for.

    async def send_phone_code(
        self, raw_phone: str, purpose: str, ip: str | None, *, tunisian_only: bool = False
    ) -> tuple[str, int]:
        """Rate-limit, store and text a 6-digit code. Returns (E.164 phone, seconds valid)."""
        phone = normalize_phone(raw_phone)
        if tunisian_only and not phone.startswith("+216"):
            raise ValidationFailedError("only Tunisian numbers (+216)", code="phone_not_tunisian")
        phone_hmac = self.crypto.hmac("phone", phone)
        tag = phone_hmac.hex()[:32]
        # Limits are settings rows: an admin can raise them live (e.g. demo from one laptop).
        per_10min = await get_setting(self.s, "otp_per_phone_10min")
        per_day = await get_setting(self.s, "otp_per_phone_day")
        await hit(self.redis, f"otp:phone:{tag}", limit=per_10min, window_seconds=600)
        await hit(self.redis, f"otp:phone-day:{tag}", limit=per_day, window_seconds=86_400)
        if ip:
            per_ip = await get_setting(self.s, "otp_per_ip_hour")
            await hit(self.redis, f"otp:ip:{self._ip_hash(ip).hex()[:32]}", per_ip, 3600)

        now = datetime.now(UTC)
        # Only the newest code of a purpose is valid.
        await self.s.execute(
            update(OtpChallenge)
            .where(
                OtpChallenge.phone_hmac == phone_hmac,
                OtpChallenge.purpose == purpose,
                OtpChallenge.consumed_at.is_(None),
                OtpChallenge.expires_at > now,
            )
            .values(expires_at=now)
        )
        code = f"{secrets.randbelow(1_000_000):06d}"
        self.s.add(
            OtpChallenge(
                phone_hmac=phone_hmac,
                code_hash=self._code_hash(phone_hmac, code),
                purpose=purpose,
                max_attempts=self.settings.otp_max_attempts,
                expires_at=now + timedelta(seconds=self.settings.otp_ttl_seconds),
                ip_hash=self._ip_hash(ip),
            )
        )
        await self.s.flush()
        await self.sms.send(phone, f"TrustLinkTN: {code}")
        return phone, self.settings.otp_ttl_seconds

    async def check_phone_code(self, raw_phone: str, code: str, purpose: str) -> str:
        """Consume the newest code of this purpose. Returns the E.164 phone.
        Errors: `otp_invalid` (wrong / expired / not requested), `otp_locked`."""
        phone = normalize_phone(raw_phone)
        phone_hmac = self.crypto.hmac("phone", phone)
        now = datetime.now(UTC)
        challenge = await self.s.scalar(
            select(OtpChallenge)
            .where(
                OtpChallenge.phone_hmac == phone_hmac,
                OtpChallenge.purpose == purpose,
                OtpChallenge.consumed_at.is_(None),
                OtpChallenge.expires_at > now,
            )
            .order_by(OtpChallenge.created_at.desc())
            .limit(1)
            .with_for_update()
        )
        if challenge is None:
            raise AuthError("code expired or not requested", code="otp_invalid")
        if challenge.attempts >= challenge.max_attempts:
            err = AuthError("too many attempts, request a new code", code="otp_locked")
            err.extra = {"attempts_left": 0}
            raise err
        challenge.attempts += 1
        if not hmac.compare_digest(challenge.code_hash, self._code_hash(phone_hmac, code)):
            await self.s.commit()  # keep the attempt count even though we fail
            err = AuthError("wrong code", code="otp_invalid")
            # The screen shows "4 essais restants"; 0 means the next try is refused (otp_locked).
            err.extra = {"attempts_left": max(0, challenge.max_attempts - challenge.attempts)}
            raise err
        challenge.consumed_at = now
        return phone

    async def request_otp(self, raw_phone: str, ip: str | None) -> int:
        _, ttl = await self.send_phone_code(raw_phone, "login", ip)
        return ttl

    async def verify_otp(
        self,
        raw_phone: str,
        code: str,
        *,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> TokenPair:
        phone = await self.check_phone_code(raw_phone, code, "login")
        # Accounts are created only by the sign-up form (services/signup.py). Said only
        # after the code is proven, so the code request never reveals who has an account.
        known = await self.s.scalar(
            select(User.id)
            .join(Identifier, User.phone_identifier_id == Identifier.id)
            .where(
                Identifier.type_code == "phone",
                Identifier.value_hmac == self.crypto.hmac("phone", phone),
            )
        )
        if known is None:
            await self.s.commit()  # the code is used up
            raise NotFoundError("no account for this number, sign up first", code="no_account")
        return await self._sign_in(phone, device_key, platform, user_agent, ip)

    async def dev_sign_in(
        self,
        raw_phone: str,
        *,
        role_if_new: str = "user",
        device_key: str | None = None,
        platform: str = "web",
        user_agent: str | None = None,
        ip: str | None = None,
    ) -> TokenPair:
        """Demo tools only (APP_ENV=dev + DEMO_TOOLS): sign in as a demo persona, no OTP.
        A missing account is created with the persona's role (new personas work without
        re-seeding)."""
        if not self.settings.demo_tools_enabled:
            raise ForbiddenError("demo tools are off", code="demo_tools_disabled")
        phone = normalize_phone(raw_phone)
        return await self._sign_in(
            phone, device_key, platform, user_agent, ip, role_if_new=role_if_new
        )

    async def _sign_in(
        self,
        phone: str,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
        *,
        role_if_new: str = "user",
    ) -> TokenPair:
        now = datetime.now(UTC)
        identity = IdentityService(self.s, self.crypto)
        ident, _ = await identity.add("phone", phone, source="user_signup")
        user = await self.s.scalar(select(User).where(User.phone_identifier_id == ident.id))
        is_new = user is None
        if user is None:
            user = User(phone_identifier_id=ident.id, role_code=role_if_new)
            self.s.add(user)
            await self.s.flush()
            await self.s.refresh(user)
        # A deleted account cannot sign in; a sign-in before the due date cancels a pending
        # deletion (ACC-7).
        cancelled = await cancel_if_pending(self.s, user, now)
        # Suspended accounts still sign in: replying to claims and appealing are never
        # blocked. Routes pick what they allow (CurrentUser vs CurrentUserAllowSuspended).
        if user.status not in SIGN_IN_STATUSES:
            raise ForbiddenError("account not active", code="account_inactive")
        user.last_active_at = now

        device = await self._upsert_device(user.id, device_key, platform, user_agent, ip)
        pair = await self._new_session(user, device.id if device else None, uuid.uuid4())
        pair.is_new_user = is_new
        pair.deletion_cancelled = cancelled
        return pair

    async def _sign_in_user(
        self,
        user: User,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> TokenPair:
        """A new session for an account already proven (password sign-in, password reset)."""
        cancelled = await cancel_if_pending(self.s, user)  # ACC-7, as in `_sign_in`
        if user.status not in SIGN_IN_STATUSES:
            raise ForbiddenError("account not active", code="account_inactive")
        user.last_active_at = datetime.now(UTC)
        device = await self._upsert_device(user.id, device_key, platform, user_agent, ip)
        pair = await self._new_session(user, device.id if device else None, uuid.uuid4())
        pair.deletion_cancelled = cancelled
        return pair

    # ---------- sessions ----------

    async def _upsert_device(
        self,
        user_id: uuid.UUID,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> Device | None:
        if not device_key:
            return None
        key_hash = _sha256(device_key)
        device = await self.s.scalar(
            select(Device).where(Device.user_id == user_id, Device.device_key_hash == key_hash)
        )
        is_new = device is None
        if device is None:
            device = Device(user_id=user_id, device_key_hash=key_hash, platform=platform)
            self.s.add(device)
        device.user_agent = (user_agent or "")[:512] or None
        device.ip_hash = self._ip_hash(ip)
        device.last_seen = datetime.now(UTC)
        await self.s.flush()
        if is_new:  # ACC-6: a device never seen on this account tells her (not her first one)
            await alert_new_device(self.s, user_id, device)
        return device

    async def _new_session(
        self, user: User, device_id: uuid.UUID | None, family_id: uuid.UUID
    ) -> TokenPair:
        refresh = secrets.token_urlsafe(32)
        session = Session(
            user_id=user.id,
            device_id=device_id,
            family_id=family_id,
            refresh_token_hash=_sha256(refresh),
            expires_at=datetime.now(UTC) + timedelta(days=self.settings.refresh_token_ttl_days),
        )
        self.s.add(session)
        await self.s.flush()
        ttl = self.settings.access_token_ttl_minutes * 60
        return TokenPair(self._access_token(user, session.id, ttl), refresh, ttl, user)

    def _access_token(self, user: User, session_id: uuid.UUID, ttl: int) -> str:
        now = datetime.now(UTC)
        payload = {
            "sub": str(user.id),
            "sid": str(session_id),
            "role": user.role_code,
            "typ": "access",
            "iat": now,
            "exp": now + timedelta(seconds=ttl),
        }
        return jwt.encode(payload, self.settings.jwt_secret.get_secret_value(), JWT_ALG)

    async def refresh(self, refresh_token: str) -> TokenPair:
        now = datetime.now(UTC)
        session = await self.s.scalar(
            select(Session)
            .where(Session.refresh_token_hash == _sha256(refresh_token))
            .with_for_update()
        )
        if session is None:
            raise AuthError("invalid refresh token")
        if session.revoked_at is not None:
            if session.revoked_reason == "rotated":
                grace = await get_setting(self.s, "refresh_reuse_grace_seconds")
                if now - session.revoked_at < timedelta(seconds=grace):
                    replacement = (
                        await self.s.get(Session, session.replaced_by_id)
                        if session.replaced_by_id
                        else None
                    )
                    if (
                        replacement is not None
                        and replacement.revoked_at is None
                        and replacement.last_used_at is None
                    ):
                        # The rotated token never reached its client (a reload aborted the
                        # response, so the browser kept the old cookie). Hand out a fresh
                        # one in the same family instead of signing the user out; the lost
                        # replacement is retired (its access token simply expires).
                        user = await self.s.get_one(User, session.user_id)
                        if user.status not in SIGN_IN_STATUSES:
                            raise ForbiddenError("account not active", code="account_inactive")
                        pair = await self._new_session(user, session.device_id, session.family_id)
                        replacement.revoked_at = now
                        replacement.revoked_reason = "superseded"
                        session.replaced_by_id = await self.s.scalar(
                            select(Session.id).where(
                                Session.refresh_token_hash == _sha256(pair.refresh_token)
                            )
                        )
                        user.last_active_at = now
                        return pair
                    # Two tabs / parallel retries refreshed at once: the other request
                    # won. Not theft; the client retries with the token it just got.
                    raise AuthError("refresh token already used", code="refresh_superseded")
                # An old token came back: someone else may hold the family. Kill it.
                await self._revoke_family(session.family_id, "reuse_detected")
                await self.s.commit()
            raise AuthError("session revoked")
        if session.expires_at <= now:
            raise AuthError("session expired")
        user = await self.s.get_one(User, session.user_id)
        if user.status not in SIGN_IN_STATUSES:
            raise ForbiddenError("account not active", code="account_inactive")

        pair = await self._new_session(user, session.device_id, session.family_id)
        new_id = await self.s.scalar(
            select(Session.id).where(Session.refresh_token_hash == _sha256(pair.refresh_token))
        )
        session.revoked_at = now
        session.revoked_reason = "rotated"
        session.replaced_by_id = new_id
        session.last_used_at = now
        user.last_active_at = now
        return pair

    async def logout(self, session_id: uuid.UUID) -> None:
        await self._revoke(
            select(Session).where(Session.id == session_id, Session.revoked_at.is_(None)),
            "logout",
        )

    async def _revoke_family(self, family_id: uuid.UUID, reason: str) -> None:
        await self._revoke(
            select(Session).where(Session.family_id == family_id, Session.revoked_at.is_(None)),
            reason,
        )

    async def _revoke(self, stmt, reason: str) -> None:
        now = datetime.now(UTC)
        ttl = self.settings.access_token_ttl_minutes * 60
        ended: dict[uuid.UUID, set[uuid.UUID]] = {}  # user -> the sign-ins that end
        for session in await self.s.scalars(stmt):
            session.revoked_at = now
            session.revoked_reason = reason
            ended.setdefault(session.user_id, set()).add(session.family_id)
            await self.redis.set(revoked_key(session.id), "1", ex=ttl)
        for user_id, families in ended.items():  # their phones stop getting pushes
            await revoke_push_devices(self.s, user_id, reason, families, now=now)
        await self.s.flush()


def decode_access_token(token: str, settings: Settings) -> AccessClaims:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret.get_secret_value(),
            algorithms=[JWT_ALG],
            options={"require": ["exp", "sub", "sid"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthError("token expired", code="token_expired") from exc
    except jwt.InvalidTokenError as exc:
        raise AuthError("invalid token") from exc
    if payload.get("typ") != "access":
        raise AuthError("invalid token")
    return AccessClaims(uuid.UUID(payload["sub"]), uuid.UUID(payload["sid"]), payload["role"])
