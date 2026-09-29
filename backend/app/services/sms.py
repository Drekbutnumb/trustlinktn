"""SMS sending behind one interface. Provider picked by SMS_PROVIDER."""

import json
import logging
from datetime import UTC, datetime
from functools import lru_cache
from typing import Protocol

from redis.asyncio import Redis

from app.core.config import get_settings
from app.services.identity.normalize import mask_phone

logger = logging.getLogger(__name__)

# Demo tools: the last messages the app sent (SMS + WhatsApp), read by GET /api/v1/dev/inbox
# so the presenter sees OTP codes and notices without opening the server log.
DEV_INBOX_KEY = "dev:inbox"
DEV_INBOX_SIZE = 100


async def push_dev_message(redis: Redis, channel: str, to_e164: str, text: str) -> None:
    item = {"at": datetime.now(UTC).isoformat(), "channel": channel, "to": to_e164, "text": text}
    async with redis.pipeline(transaction=True) as pipe:
        pipe.lpush(DEV_INBOX_KEY, json.dumps(item, ensure_ascii=False))
        pipe.ltrim(DEV_INBOX_KEY, 0, DEV_INBOX_SIZE - 1)
        await pipe.execute()


async def read_dev_messages(redis: Redis, limit: int = DEV_INBOX_SIZE) -> list[dict]:
    return [json.loads(x) for x in await redis.lrange(DEV_INBOX_KEY, 0, limit - 1)]


async def record_dev_message(channel: str, to_e164: str, text: str) -> None:
    """Best effort, dev + demo tools only: never breaks sending."""
    if not get_settings().demo_tools_enabled:
        return
    from app.redis_client import create_redis

    redis = create_redis()  # short-lived: works from the API and the worker alike
    try:
        await push_dev_message(redis, channel, to_e164, text)
    except Exception as exc:
        logger.warning("dev inbox: could not record message: %r", exc)
    finally:
        await redis.aclose()


class SmsSender(Protocol):
    async def send(self, phone_e164: str, message: str) -> None: ...


class ConsoleSmsSender:
    """Dev only: writes the message to the server log (and the demo inbox)."""

    def __init__(self, record: bool = False):
        self.record = record

    async def send(self, phone_e164: str, message: str) -> None:
        logger.warning("[DEV SMS] to %s: %s", mask_phone(phone_e164), message)
        if self.record:
            await record_dev_message("sms", phone_e164, message)


@lru_cache
def get_sms_sender() -> SmsSender:
    settings = get_settings()
    if settings.sms_provider == "console":
        if settings.is_prod:
            raise RuntimeError("console SMS provider is not allowed in prod")
        return ConsoleSmsSender(record=True)
    raise RuntimeError(f"unknown SMS provider: {settings.sms_provider}")
