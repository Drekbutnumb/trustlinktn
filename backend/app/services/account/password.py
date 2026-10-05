"""Changing the password while signed in (ACC-3).

The current password must be right (`400 wrong_password`; tries are limited per account, so a
stolen session cannot guess it); the new one follows the sign-up's strength rules and is stored
argon2id. Every other device is signed out, this one stays. An account that has no password yet
(made before the sign-up form) sets its first one without a current one.
"""

import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.users import User
from app.services.account.profile import own_phone
from app.services.account.sessions import SessionService
from app.services.audit import audit
from app.services.passwords import check_password, hash_password_async, verify_password_async
from app.services.settings import get_setting

REVOKED_BY_PASSWORD = "password_changed"


class WrongPasswordError(AppError):
    status_code = 400
    code = "wrong_password"


class PasswordUnchangedError(ValidationFailedError):
    code = "password_unchanged"


class PasswordChangeService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis,
        crypto: IdentifierCrypto,
        settings: Settings,
    ):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.settings = settings

    async def change(
        self, user: User, current: str | None, new: str, current_session_id: uuid.UUID
    ) -> int:
        """Sets the new password and signs the other devices out. Returns how many devices were
        signed out. Errors: `400 wrong_password`, `422 password_too_short | password_too_long |
        password_too_common | password_contains_personal | password_unchanged`, `429
        rate_limited` (`password_change_tries_per_hour`)."""
        tries = int(await get_setting(self.s, "password_change_tries_per_hour"))
        await hit(self.redis, f"password_change:user:{user.id}", tries, 3600)
        if user.password_hash is not None and not (
            current and await verify_password_async(user.password_hash, current)
        ):
            raise WrongPasswordError("the current password is not right")
        check_password(
            new,
            int(await get_setting(self.s, "password_min_length")),
            nickname=user.nickname,
            phone_e164=await own_phone(self.s, self.crypto, user),
        )
        if user.password_hash is not None and await verify_password_async(user.password_hash, new):
            raise PasswordUnchangedError("pick a password you do not use now")

        user.password_hash = await hash_password_async(new)
        user.password_changed_at = datetime.now(UTC)
        revoked = await SessionService(self.s, self.redis, self.settings).revoke_others(
            user, current_session_id, REVOKED_BY_PASSWORD
        )
        audit(self.s, user.id, "account.password_changed", "user", user.id, {"signed_out": revoked})
        await self.s.flush()
        return revoked
