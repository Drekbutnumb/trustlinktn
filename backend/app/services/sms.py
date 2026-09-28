"""SMS sending behind one interface. Provider picked by SMS_PROVIDER."""

import logging
from functools import lru_cache
from typing import Protocol

from app.core.config import get_settings
from app.services.identity.normalize import mask_phone

logger = logging.getLogger(__name__)


class SmsSender(Protocol):
    async def send(self, phone_e164: str, message: str) -> None: ...


class ConsoleSmsSender:
    """Dev only: writes the message to the server log."""

    async def send(self, phone_e164: str, message: str) -> None:
        logger.warning("[DEV SMS] to %s: %s", mask_phone(phone_e164), message)


@lru_cache
def get_sms_sender() -> SmsSender:
    settings = get_settings()
    if settings.sms_provider == "console":
        if settings.is_prod:
            raise RuntimeError("console SMS provider is not allowed in prod")
        return ConsoleSmsSender()
    raise RuntimeError(f"unknown SMS provider: {settings.sms_provider}")
