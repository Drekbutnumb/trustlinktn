import hashlib
import hmac
import secrets
from dataclasses import dataclass
from typing import Literal

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.rate_limit import hit
from app.models.users import User
from app.services.email import EmailSender, decrypt_email
from app.services.settings import get_setting
from app.services.staff_accounts.messages import code_message


@dataclass
class CodeResult:
    state: Literal["ok", "gone", "wrong"]
    attempts_left: int = 0


def _text(value: bytes | str | None) -> str | None:
    if value is None:
        return None
    return value.decode() if isinstance(value, bytes) else value


class EmailCodeBox:
    def __init__(
        self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto, sender: EmailSender
    ):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.sender = sender

    @staticmethod
    def _name(key: str) -> str:
        return "staff_code:" + hashlib.sha256(key.encode()).hexdigest()

    def _digest(self, key: str, code: str) -> str:
        return self.crypto.hmac("staff_code", f"{key}:{code}").hex()

    async def issue(self, key: str, owner: str) -> tuple[str, int]:
        ttl = int(await get_setting(self.s, "staff_email_code_ttl_seconds"))
        code = f"{secrets.randbelow(1_000_000):06d}"
        name = self._name(key)
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.delete(name)
            pipe.hset(
                name, mapping={"hash": self._digest(key, code), "owner": owner, "attempts": 0}
            )
            pipe.expire(name, ttl)
            await pipe.execute()
        return code, ttl

    async def owner_of(self, key: str) -> str | None:
        return _text(await self.redis.hget(self._name(key), "owner"))

    async def check(self, key: str, code: str) -> CodeResult:
        name = self._name(key)
        stored = _text(await self.redis.hget(name, "hash"))
        if stored is None:
            return CodeResult("gone")
        limit = int(await get_setting(self.s, "staff_email_code_max_attempts"))
        attempts = int(await self.redis.hincrby(name, "attempts", 1))
        if attempts > limit:
            await self.redis.delete(name)
            return CodeResult("gone")
        if hmac.compare_digest(stored, self._digest(key, code)):
            await self.redis.delete(name)
            return CodeResult("ok")
        left = max(0, limit - attempts)
        if left == 0:
            await self.redis.delete(name)
        return CodeResult("wrong", left)

    @classmethod
    async def forget(cls, redis: Redis, key: str) -> None:
        await redis.delete(cls._name(key))

    async def send(self, user: User, code: str, ttl: int) -> str:
        if user.email_encrypted is None:
            raise ValueError("a staff account always has an e-mail")
        address = decrypt_email(self.crypto, user.email_encrypted)
        subject, body = code_message(user.language, code, ttl // 60)
        await self.sender.send(address, subject, body)
        return address

    async def rate_limit(self, user: User) -> None:
        per_hour = int(await get_setting(self.s, "staff_email_codes_per_hour"))
        await hit(self.redis, f"staff_code:send:{user.id}", per_hour, 3600)
