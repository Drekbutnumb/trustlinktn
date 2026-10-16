"""SMS sending behind one interface. Provider picked by SMS_PROVIDER:

- `console` (dev): the server log and the demo inbox (`GET /api/v1/dev/inbox`), no phone reached;
- `whatsapp`: the WhatsApp Cloud API (the keys of the WhatsApp notifications): a code goes through
  the approved authentication template `WHATSAPP_TEMPLATE_CODE` (the code + its copy button), any
  other text through the notice template;
- `android_gateway`: a real SMS from an Android phone running an SMS gateway app (for example "SMS
  Gateway for Android", local server mode) on the same network: `SMS_GATEWAY_URL` (its
  `.../message` endpoint), `SMS_GATEWAY_USER` / `SMS_GATEWAY_PASSWORD`.

A real provider that cannot deliver raises `SmsUnavailableError` (`503 sms_unavailable`); with the
demo tools on, every message is also written to the demo inbox, so a code is never lost on stage.
"""

import json
import logging
import re
from datetime import UTC, datetime
from functools import lru_cache
from typing import Protocol

import httpx
from redis.asyncio import Redis

from app.core.config import get_settings
from app.core.errors import AppError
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


class SmsUnavailableError(AppError):
    status_code = 503
    code = "sms_unavailable"


# The one-time code in a text ("TrustLinkTN: 123456"): what an authentication template carries.
_CODE_RE = re.compile(r"\b(\d{4,8})\b")


def code_in(message: str) -> str | None:
    found = _CODE_RE.search(message)
    return found.group(1) if found else None


class WhatsAppSmsSender:
    """Codes and short texts through the WhatsApp Cloud API (services/messaging.WhatsAppSender)."""

    def __init__(self, whatsapp, code_template: str, notice_template: str, lang: str, record: bool):
        self.whatsapp = whatsapp
        self.code_template = code_template
        self.notice_template = notice_template
        self.lang = lang
        self.record = record

    async def send(self, phone_e164: str, message: str) -> None:
        if self.record:
            await record_dev_message("whatsapp", phone_e164, message)
        code = code_in(message)
        if code is not None:
            sent = await self.whatsapp.send_template(
                phone_e164, self.code_template, self.lang, [code], button_param=code
            )
        else:
            sent = await self.whatsapp.send_template(
                phone_e164, self.notice_template, self.lang, [message[:1000]]
            )
        if not sent.ok:
            raise SmsUnavailableError(f"WhatsApp could not deliver: {sent.detail}")


class AndroidGatewaySmsSender:
    """A real SMS through an Android phone's SMS gateway app (local server mode): POST
    {"message", "phoneNumbers"} with basic auth to its `/message` endpoint."""

    def __init__(
        self,
        url: str,
        user: str,
        password: str,
        record: bool,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.url = url
        self.auth = (user, password)
        self.record = record
        self.transport = transport

    async def send(self, phone_e164: str, message: str) -> None:
        if self.record:
            await record_dev_message("sms", phone_e164, message)
        body = {"message": message, "phoneNumbers": [phone_e164]}
        try:
            async with httpx.AsyncClient(timeout=15, transport=self.transport) as client:
                r = await client.post(self.url, json=body, auth=self.auth)
        except httpx.HTTPError as exc:
            logger.warning("SMS gateway unreachable for %s: %r", mask_phone(phone_e164), exc)
            raise SmsUnavailableError("the SMS gateway does not answer") from exc
        if r.status_code >= 300:
            logger.warning("SMS gateway refused %s: %s", mask_phone(phone_e164), r.status_code)
            raise SmsUnavailableError(f"the SMS gateway refused the message ({r.status_code})")


@lru_cache
def get_sms_sender() -> SmsSender:
    settings = get_settings()
    record = settings.demo_tools_enabled
    if settings.sms_provider == "console":
        if settings.is_prod:
            raise RuntimeError("console SMS provider is not allowed in prod")
        return ConsoleSmsSender(record=True)
    if settings.sms_provider == "whatsapp":
        from app.services.messaging import get_whatsapp_sender

        whatsapp = get_whatsapp_sender()
        if whatsapp is None:
            raise RuntimeError(
                "SMS_PROVIDER=whatsapp needs WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID"
            )
        return WhatsAppSmsSender(
            whatsapp,
            settings.whatsapp_template_code,
            settings.whatsapp_template_notice,
            settings.whatsapp_template_lang,
            record,
        )
    if settings.sms_provider == "android_gateway":
        if not settings.sms_gateway_url:
            raise RuntimeError("SMS_PROVIDER=android_gateway needs SMS_GATEWAY_URL")
        return AndroidGatewaySmsSender(
            settings.sms_gateway_url,
            settings.sms_gateway_user,
            settings.sms_gateway_password.get_secret_value(),
            record,
        )
    raise RuntimeError(f"unknown SMS provider: {settings.sms_provider}")
