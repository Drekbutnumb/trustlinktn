import secrets
import uuid

from sqlalchemy import select

from app.models.users import User
from app.services.audit import audit
from app.services.auth import AuthService, ForbiddenError, TokenPair
from app.services.email import EmailSender, email_hmac, mask_email, normalize_email
from app.services.login import InvalidCredentialsError, LoginService
from app.services.passwords import hash_password_async, needs_rehash
from app.services.permissions import STAFF_ROLES
from app.services.staff_accounts.codes import EmailCodeBox
from app.services.staff_accounts.common import (
    AUDIT_SIGN_IN,
    CodeInvalidError,
    StaffCodeRequiredError,
    StaffTokenInvalidError,
    staff_by_id,
)


class StaffSignInService:
    def __init__(self, auth: AuthService, sender: EmailSender):
        self.auth = auth
        self.s = auth.s
        self.redis = auth.redis
        self.crypto = auth.crypto
        self.login = LoginService(auth)
        self.codes = EmailCodeBox(auth.s, auth.redis, auth.crypto, sender)

    async def sign_in(
        self,
        email: str,
        password: str,
        *,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> TokenPair:
        await self.login.hit_ip(ip)
        digest = email_hmac(self.crypto, normalize_email(email))
        key = "e:" + digest.hex()[:32]
        await self.login.refuse_if_locked(key)

        user = await self.s.scalar(select(User).where(User.email_hmac == digest))
        gone = user is None or user.status == "deleted" or user.role_code not in STAFF_ROLES
        stored = None if gone else user.password_hash
        ok = await self.login.password_is_right(stored, password)
        if not ok or gone or stored is None:
            await self.login.fail(key)
            raise InvalidCredentialsError("wrong e-mail or password")
        await self.login.clear_failures(key)
        if user.status != "active":
            raise ForbiddenError("account not active", code="account_inactive")
        if needs_rehash(stored):
            user.password_hash = await hash_password_async(password)
        if user.email_code_on_at is not None:
            await self._ask_for_code(user)
        audit(self.s, user.id, AUDIT_SIGN_IN, "user", user.id, {"second_factor": "none"})
        return await self.auth._sign_in_user(user, device_key, platform, user_agent, ip)

    async def _ask_for_code(self, user: User) -> None:
        await self.codes.rate_limit(user)
        token = secrets.token_urlsafe(32)
        code, ttl = await self.codes.issue(token, str(user.id))
        address = await self.codes.send(user, code, ttl)
        await self.s.commit()
        err = StaffCodeRequiredError("staff account: enter the code sent by e-mail")
        err.extra = {"staff_token": token, "expires_in": ttl, "sent_to": mask_email(address)}
        raise err

    async def verify(
        self,
        token: str,
        code: str,
        *,
        device_key: str | None,
        platform: str,
        user_agent: str | None,
        ip: str | None,
    ) -> TokenPair:
        gone = StaffTokenInvalidError("the code expired: sign in again")
        owner = await self.codes.owner_of(token)
        if owner is None:
            raise gone
        user = await staff_by_id(self.s, uuid.UUID(owner))
        if user is None or user.status != "active":
            raise gone
        result = await self.codes.check(token, code)
        if result.state == "gone":
            raise gone
        if result.state == "wrong":
            raise CodeInvalidError(result.attempts_left)
        audit(self.s, user.id, AUDIT_SIGN_IN, "user", user.id, {"second_factor": "email"})
        return await self.auth._sign_in_user(user, device_key, platform, user_agent, ip)
