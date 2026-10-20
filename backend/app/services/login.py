import hashlib
import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import select

from app.core.errors import NotFoundError
from app.core.rate_limit import RateLimitedError, hit
from app.models.identity import Identifier
from app.models.users import Session, User
from app.services.audit import audit
from app.services.auth import SIGN_IN_STATUSES, AuthError, AuthService, ForbiddenError, TokenPair
from app.services.email import email_hmac
from app.services.identity.normalize import normalize_phone
from app.services.passwords import (
    check_password,
    hash_password_async,
    needs_rehash,
    verify_password_async,
)
from app.services.permissions import STAFF_ROLES
from app.services.settings import get_setting
from app.services.signup import find_user_by_phone

_DUMMY_HASH: str | None = None
LOGIN_ATTEMPTS_PER_IP_HOUR = 60
STAFF_PURPOSE = "staff_login"


class InvalidCredentialsError(AuthError):
    code = "invalid_credentials"


class StaffCodeRequiredError(AuthError):
    code = "staff_code_required"


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _staff_key(token: str) -> str:
    return f"staff_login:{_sha256(token)}"


class LoginService:
    def __init__(self, auth: AuthService):
        self.auth = auth
        self.s = auth.s
        self.redis = auth.redis
        self.crypto = auth.crypto

    async def _find(self, identifier: str) -> tuple[User | None, str]:
        raw = identifier.strip()
        if "@" in raw:
            digest = email_hmac(self.crypto, raw)
            user = await self.s.scalar(select(User).where(User.email_hmac == digest))
            return user, "e:" + digest.hex()[:32]
        phone = normalize_phone(raw)
        user = await find_user_by_phone(self.s, self.crypto, phone)
        return user, "p:" + self.crypto.hmac("phone", phone).hex()[:32]

    async def login(
        self,
        identifier: str,
        password: str,
        *,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> TokenPair:
        if ip:
            await hit(
                self.redis,
                f"login:ip:{self.auth._ip_hash(ip).hex()[:32]}",
                LOGIN_ATTEMPTS_PER_IP_HOUR,
                3600,
            )
        user, key = await self._find(identifier)
        lock_key = f"login:lock:{key}"
        ttl = int(await self.redis.ttl(lock_key))
        if ttl > 0:
            raise RateLimitedError("too many failed attempts", retry_after_seconds=ttl)

        global _DUMMY_HASH
        if _DUMMY_HASH is None:
            _DUMMY_HASH = await hash_password_async(secrets.token_urlsafe(16))
        gone = user is None or user.status == "deleted"
        stored = user.password_hash if not gone else None
        ok = await verify_password_async(stored or _DUMMY_HASH, password)
        if not ok or gone or stored is None:
            await self._fail(key)
            raise InvalidCredentialsError("wrong phone / e-mail or password")
        if user.status not in SIGN_IN_STATUSES:
            raise ForbiddenError("account not active", code="account_inactive")

        await self.redis.delete(f"login:fail:{key}")
        if needs_rehash(stored):
            user.password_hash = await hash_password_async(password)
        if user.role_code in STAFF_ROLES:
            await self._staff_second_step(user, ip)
        return await self.auth._sign_in_user(user, device_key, platform, user_agent, ip)

    async def _staff_second_step(self, user: User, ip: str | None) -> None:
        phone = await self._user_phone(user)
        if phone is None:
            raise InvalidCredentialsError("wrong phone / e-mail or password")
        _, ttl = await self.auth.send_phone_code(phone, STAFF_PURPOSE, ip)
        token = secrets.token_urlsafe(32)
        await self.redis.set(_staff_key(token), str(user.id), ex=ttl)
        await self.s.commit()
        err = StaffCodeRequiredError("staff account: enter the code sent by SMS")
        err.extra = {"staff_token": token, "expires_in": ttl}
        raise err

    async def staff_verify(
        self,
        token: str,
        code: str,
        *,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> TokenPair:
        gone = AuthError("the code expired: sign in again", code="staff_token_invalid")
        raw = await self.redis.get(_staff_key(token))
        if not raw:
            raise gone
        user = await self.s.get(User, uuid.UUID(raw.decode() if isinstance(raw, bytes) else raw))
        if user is None or user.role_code not in STAFF_ROLES:
            raise gone
        phone = await self._user_phone(user)
        if phone is None:
            raise gone
        await self.auth.check_phone_code(phone, code, STAFF_PURPOSE)
        await self.redis.delete(_staff_key(token))
        audit(self.s, user.id, "auth.staff_sign_in", "user", user.id, {"second_factor": "sms"})
        return await self.auth._sign_in_user(user, device_key, platform, user_agent, ip)

    async def _fail(self, key: str) -> None:
        window = await get_setting(self.s, "login_failure_window_seconds")
        limit = await get_setting(self.s, "login_max_failures")
        fail_key = f"login:fail:{key}"
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.incr(fail_key)
            pipe.expire(fail_key, window, nx=True)
            count, _ = await pipe.execute()
        if count >= limit:
            lock = await get_setting(self.s, "login_lock_seconds")
            await self.redis.set(f"login:lock:{key}", "1", ex=lock)
            await self.redis.delete(fail_key)

    async def reset_start(self, raw_phone: str, ip: str | None) -> int:
        _, ttl = await self.auth.send_phone_code(raw_phone, "reset", ip, tunisian_only=True)
        return ttl

    async def reset_verify(self, raw_phone: str, code: str) -> tuple[str, int]:
        phone = await self.auth.check_phone_code(raw_phone, code, "reset")
        user = await find_user_by_phone(self.s, self.crypto, phone)
        if user is None:
            raise NotFoundError("no account for this number", code="no_account")
        if user.role_code in STAFF_ROLES:
            await self.s.commit()
            raise ForbiddenError(
                "a staff password is changed in the settings or by an administrator",
                code="staff_reset_blocked",
            )
        token = secrets.token_urlsafe(32)
        ttl = await get_setting(self.s, "signup_token_ttl_seconds")
        await self.redis.set(f"reset:{_sha256(token)}", str(user.id), ex=ttl)
        return token, ttl

    async def reset_complete(
        self,
        token: str,
        new_password: str,
        *,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> TokenPair:
        key = f"reset:{_sha256(token)}"
        user_id = await self.redis.get(key)
        if not user_id:
            raise AuthError("reset link expired, start again", code="reset_token_invalid")
        user = await self.s.get(
            User, uuid.UUID(user_id.decode() if isinstance(user_id, bytes) else user_id)
        )
        if user is None:
            raise AuthError("reset link expired, start again", code="reset_token_invalid")
        phone = await self._user_phone(user)
        check_password(
            new_password,
            await get_setting(self.s, "password_min_length"),
            nickname=user.nickname,
            phone_e164=phone,
        )
        user.password_hash = await hash_password_async(new_password)
        user.password_changed_at = datetime.now(UTC)
        await self.auth._revoke(
            select(Session).where(Session.user_id == user.id, Session.revoked_at.is_(None)),
            "password_reset",
        )
        await self.redis.delete(key)
        return await self.auth._sign_in_user(user, device_key, platform, user_agent, ip)

    async def _user_phone(self, user: User) -> str | None:
        ident = await self.s.get(Identifier, user.phone_identifier_id)
        if ident is None or not ident.value_encrypted:
            return None
        return self.crypto.decrypt(ident.value_encrypted, aad=ident.type_code)
