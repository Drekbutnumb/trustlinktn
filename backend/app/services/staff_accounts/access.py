import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError
from app.core.rate_limit import hit
from app.models.system import AuditLog
from app.models.users import Session, User
from app.services.account.password import PasswordChangeService, WrongPasswordError
from app.services.audit import audit
from app.services.email import EmailSender, mask_email
from app.services.passwords import verify_password_async
from app.services.settings import get_setting
from app.services.staff_accounts.codes import EmailCodeBox
from app.services.staff_accounts.common import (
    AUDIT_SIGN_IN,
    CodeExpiredError,
    CodeInvalidForSessionError,
    enable_key,
    staff_email,
)


class CodeAlreadyOnError(AppError):
    status_code = 409
    code = "email_code_already_on"


@dataclass
class AccessView:
    email: str
    nickname: str
    display_name: str
    role: str
    email_code_on: bool
    email_code_on_at: datetime | None
    password_changed_at: datetime | None
    first_sign_in: bool


class StaffAccessService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis,
        crypto: IdentifierCrypto,
        sender: EmailSender,
        settings: Settings,
    ):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.settings = settings
        self.codes = EmailCodeBox(session, redis, crypto, sender)

    async def _first_sign_in(self, user: User, session_id: uuid.UUID) -> bool:
        current = await self.s.get(Session, session_id)
        started = (
            select(func.min(Session.created_at))
            .where(Session.family_id == current.family_id)
            .scalar_subquery()
            if current is not None
            else datetime.now(UTC)
        )
        earlier = await self.s.scalar(
            select(AuditLog.id)
            .where(
                AuditLog.action == AUDIT_SIGN_IN,
                AuditLog.actor_id == user.id,
                AuditLog.created_at < started,
            )
            .limit(1)
        )
        return earlier is None

    async def view(self, user: User, session_id: uuid.UUID) -> AccessView:
        return AccessView(
            email=staff_email(self.crypto, user),
            nickname=user.nickname or "",
            display_name=user.display_name or user.nickname or "",
            role=user.role_code,
            email_code_on=user.email_code_on_at is not None,
            email_code_on_at=user.email_code_on_at,
            password_changed_at=user.password_changed_at,
            first_sign_in=await self._first_sign_in(user, session_id),
        )

    async def start_code(self, user: User) -> tuple[int, str]:
        if user.email_code_on_at is not None:
            raise CodeAlreadyOnError("the e-mail code is already on")
        await self.codes.rate_limit(user)
        code, ttl = await self.codes.issue(enable_key(user.id), str(user.id))
        address = await self.codes.send(user, code, ttl)
        return ttl, mask_email(address)

    async def confirm_code(self, user: User, code: str, session_id: uuid.UUID) -> AccessView:
        result = await self.codes.check(enable_key(user.id), code)
        if result.state == "gone":
            raise CodeExpiredError("the code expired or was not asked for: ask for a new one")
        if result.state == "wrong":
            raise CodeInvalidForSessionError(result.attempts_left)
        now = datetime.now(UTC)
        user.email_code_on_at = now
        if user.email_verified_at is None:
            user.email_verified_at = now
        audit(self.s, user.id, "staff.email_code_on", "user", user.id)
        await self.s.flush()
        return await self.view(user, session_id)

    async def turn_off_code(self, user: User, password: str, session_id: uuid.UUID) -> AccessView:
        tries = int(await get_setting(self.s, "password_change_tries_per_hour"))
        await hit(self.redis, f"staff_code_off:user:{user.id}", tries, 3600)
        if not await verify_password_async(user.password_hash, password):
            raise WrongPasswordError("the password is not right")
        if user.email_code_on_at is not None:
            user.email_code_on_at = None
            await EmailCodeBox.forget(self.redis, enable_key(user.id))
            audit(self.s, user.id, "staff.email_code_off", "user", user.id, {"by": "self"})
        await self.s.flush()
        return await self.view(user, session_id)

    async def change_password(
        self, user: User, current: str, new: str, session_id: uuid.UUID
    ) -> AccessView:
        await PasswordChangeService(self.s, self.redis, self.crypto, self.settings).change(
            user, current, new, session_id
        )
        return await self.view(user, session_id)
