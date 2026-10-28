import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.users import User
from app.services.audit import audit
from app.services.email import email_hmac, encrypt_email
from app.services.nicknames import (
    NicknameTakenError,
    is_taken,
    nickname_problem,
    normalize_nickname,
)
from app.services.passwords import check_password, hash_password_async
from app.services.permissions import STAFF_ROLES
from app.services.sanctions import revoke_all_sessions
from app.services.settings import get_setting
from app.services.signup import EmailTakenError, validate_email
from app.services.staff_accounts.codes import EmailCodeBox
from app.services.staff_accounts.common import enable_key, staff_by_id, staff_email

DISPLAY_NAME_MIN, DISPLAY_NAME_MAX = 2, 64
STATUSES = ("active", "suspended")


class LastAdminError(AppError):
    status_code = 400
    code = "last_admin"


class NotYourselfError(AppError):
    status_code = 400
    code = "not_yourself"


@dataclass
class StaffRow:
    user: User
    email: str


class StaffAccountService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto

    async def create(
        self,
        actor: User | None,
        *,
        email: str,
        nickname: str,
        display_name: str,
        role: str,
        password: str,
        language: str = "fr",
    ) -> StaffRow:
        if role not in STAFF_ROLES:
            raise ValidationFailedError("moderator or admin", code="invalid_role")
        address = validate_email(email)
        digest = email_hmac(self.crypto, address)
        if await self.s.scalar(select(User.id).where(User.email_hmac == digest)):
            raise EmailTakenError("this e-mail address is already used by another account")
        nick = await self._check_nickname(nickname)
        name = " ".join(display_name.split())
        if not DISPLAY_NAME_MIN <= len(name) <= DISPLAY_NAME_MAX:
            raise ValidationFailedError(
                f"{DISPLAY_NAME_MIN} to {DISPLAY_NAME_MAX} characters", code="display_name_invalid"
            )
        min_length = int(await get_setting(self.s, "password_min_length"))
        check_password(password, min_length, nickname=nick)
        user = User(
            id=uuid.uuid4(),
            phone_identifier_id=None,
            role_code=role,
            display_name=name,
            nickname=nick,
            language=language,
            email_hmac=digest,
            email_encrypted=encrypt_email(self.crypto, address),
            password_hash=await hash_password_async(password),
            password_changed_at=datetime.now(UTC),
        )
        self.s.add(user)
        audit(
            self.s,
            actor.id if actor else None,
            "staff.create",
            "user",
            user.id,
            {"role": role, "via": "console" if actor else "cli"},
        )
        await self.s.flush()
        await self.s.refresh(user)
        return StaffRow(user, address)

    async def _check_nickname(self, raw: str) -> str:
        nickname = normalize_nickname(raw)
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        problem = nickname_problem(nickname, [], words)
        if problem:
            raise ValidationFailedError(problem[1], code=problem[0])
        if await is_taken(self.s, nickname):
            raise NicknameTakenError("this nickname is taken")
        return nickname

    async def accounts(self) -> list[StaffRow]:
        users = await self.s.scalars(
            select(User)
            .where(User.role_code.in_(STAFF_ROLES), User.status != "deleted")
            .order_by(User.role_code, User.created_at)
        )
        return [StaffRow(u, staff_email(self.crypto, u)) for u in users]

    async def get(self, user_id: uuid.UUID) -> StaffRow:
        user = await staff_by_id(self.s, user_id)
        if user is None:
            raise NotFoundError("staff account not found")
        return StaffRow(user, staff_email(self.crypto, user))

    async def _lock(self, user_id: uuid.UUID) -> User:
        user = await self.s.get(User, user_id, with_for_update=True)
        if user is None or user.role_code not in STAFF_ROLES:
            raise NotFoundError("staff account not found")
        return user

    async def _other_active_admins(self, user: User) -> int:
        return int(
            await self.s.scalar(
                select(func.count())
                .select_from(User)
                .where(User.role_code == "admin", User.status == "active", User.id != user.id)
            )
            or 0
        )

    async def update(
        self,
        actor: User,
        user_id: uuid.UUID,
        *,
        role: str | None = None,
        status: str | None = None,
        email_code_off: bool = False,
    ) -> StaffRow:
        user = await self._lock(user_id)
        if role is not None and role not in STAFF_ROLES:
            raise ValidationFailedError("moderator or admin", code="invalid_role")
        if status is not None and status not in STATUSES:
            raise ValidationFailedError("active or suspended", code="invalid_status")
        role_change = role is not None and role != user.role_code
        status_change = status is not None and status != user.status
        leaves_admin = user.role_code == "admin" and (
            (role_change and role != "admin") or (status_change and status != "active")
        )
        if actor.id == user.id and (role_change or status_change or email_code_off):
            raise NotYourselfError("use your own access page for this")
        if leaves_admin and user.status == "active" and not await self._other_active_admins(user):
            raise LastAdminError("there must always be at least one active admin")

        changes: dict[str, object] = {}
        if role_change:
            changes["role"] = {"from": user.role_code, "to": role}
            user.role_code = role
        if status_change:
            changes["status"] = {"from": user.status, "to": status}
            user.status = status
        if role_change or (status_change and status == "suspended"):
            reason = "role_changed" if role_change else "account_suspended"
            changes["sessions_revoked"] = await revoke_all_sessions(
                self.s, self.redis, user.id, reason
            )
        if changes:
            audit(self.s, actor.id, "staff.update", "user", user.id, changes)
        if email_code_off and user.email_code_on_at is not None:
            user.email_code_on_at = None
            await EmailCodeBox.forget(self.redis, enable_key(user.id))
            audit(self.s, actor.id, "staff.email_code_off", "user", user.id, {"by": "admin"})
        await self.s.flush()
        return StaffRow(user, staff_email(self.crypto, user))

    async def set_password(self, actor: User | None, user_id: uuid.UUID, password: str) -> int:
        user = await self._lock(user_id)
        if actor is not None and actor.id == user.id:
            raise NotYourselfError("use your own access page to change your password")
        min_length = int(await get_setting(self.s, "password_min_length"))
        check_password(password, min_length, nickname=user.nickname)
        user.password_hash = await hash_password_async(password)
        user.password_changed_at = datetime.now(UTC)
        revoked = await revoke_all_sessions(self.s, self.redis, user.id, "password_reset")
        audit(
            self.s,
            actor.id if actor else None,
            "staff.password_reset",
            "user",
            user.id,
            {"sessions_revoked": revoked, "via": "console" if actor else "cli"},
        )
        await self.s.flush()
        return revoked
