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
    if not get_settings().demo_tools_enabled:
        return
    from app.redis_client import create_redis

    redis = create_redis()
    try:
        await push_dev_message(redis, channel, to_e164, text)
    except Exception as exc:
        logger.warning("dev inbox: could not record message: %r", exc)
    finally:
        await redis.aclose()


class SmsSender(Protocol):
    async def send(self, phone_e164: str, message: str) -> None: ...


class ConsoleSmsSender:
    def __init__(self, record: bool = False):
        self.record = record

    async def send(self, phone_e164: str, message: str) -> None:
        logger.warning("[DEV SMS] to %s: %s", mask_phone(phone_e164), message)
        if self.record:
            await record_dev_message("sms", phone_e164, message)


class SmsUnavailableError(AppError):
    status_code = 503
    code = "sms_unavailable"


_CODE_RE = re.compile(r"\b(\d{4,8})\b")


def code_in(message: str) -> str | None:
    found = _CODE_RE.search(message)
    return found.group(1) if found else None


class WhatsAppSmsSender:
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
        sent = None
        if code is not None and self.code_template:
            sent = await self.whatsapp.send_template(
                phone_e164, self.code_template, self.lang, [code], button_param=code
            )
        elif code is None and self.notice_template:
            sent = await self.whatsapp.send_template(
                phone_e164, self.notice_template, self.lang, [message[:1000]]
            )
        if sent is None or not sent.ok:
            sent = await self.whatsapp.send_text(phone_e164, message)
        if not sent.ok:
            raise SmsUnavailableError(f"WhatsApp could not deliver: {sent.detail}")


class AndroidGatewaySmsSender:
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


class TextbeltSmsSender:
    def __init__(
        self,
        url: str,
        key: str,
        record: bool,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.url = url
        self.key = key
        self.record = record
        self.transport = transport

    async def send(self, phone_e164: str, message: str) -> None:
        if self.record:
            await record_dev_message("sms", phone_e164, message)
        body = {"phone": phone_e164, "message": message, "key": self.key}
        try:
            async with httpx.AsyncClient(timeout=20, transport=self.transport) as client:
                r = await client.post(self.url, data=body)
            answer = r.json()
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Textbelt unreachable for %s: %r", mask_phone(phone_e164), exc)
            raise SmsUnavailableError("the SMS service does not answer") from exc
        if not answer.get("success"):
            reason = answer.get("error") or f"HTTP {r.status_code}"
            logger.warning("Textbelt refused %s: %s", mask_phone(phone_e164), reason)
            raise SmsUnavailableError(f"the SMS service refused the message: {reason}")
        left = answer.get("quotaRemaining")
        logger.info("Textbelt sent to %s, %s texts left", mask_phone(phone_e164), left)


class GatewayApiSmsSender:
    def __init__(
        self,
        url: str,
        token: str,
        sender: str,
        record: bool,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.url = url
        self.headers = {"Authorization": f"Token {token}", "Accept": "application/json"}
        self.sender = sender
        self.record = record
        self.transport = transport

    async def send(self, phone_e164: str, message: str) -> None:
        if self.record:
            await record_dev_message("sms", phone_e164, message)
        body = {
            "sender": self.sender,
            "message": message,
            "recipient": int(phone_e164.lstrip("+")),
        }
        try:
            async with httpx.AsyncClient(timeout=20, transport=self.transport) as client:
                r = await client.post(self.url, json=body, headers=self.headers)
        except httpx.HTTPError as exc:
            logger.warning("GatewayAPI unreachable for %s: %r", mask_phone(phone_e164), exc)
            raise SmsUnavailableError("the SMS service does not answer") from exc
        if r.status_code >= 300:
            try:
                error = r.json()
                reason = error.get("message") or error.get("detail") or f"HTTP {r.status_code}"
            except ValueError:
                reason = f"HTTP {r.status_code}"
            logger.warning("GatewayAPI refused %s: %s", mask_phone(phone_e164), reason)
            raise SmsUnavailableError(f"the SMS service refused the message: {reason}")
        try:
            msg_id = r.json().get("msg_id")
        except ValueError:
            msg_id = None
        logger.info("GatewayAPI accepted SMS to %s: msg_id %s", mask_phone(phone_e164), msg_id)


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
    if settings.sms_provider == "gatewayapi":
        token = settings.gatewayapi_token.get_secret_value()
        if not token:
            raise RuntimeError("SMS_PROVIDER=gatewayapi needs GATEWAYAPI_TOKEN")
        return GatewayApiSmsSender(
            settings.gatewayapi_url, token, settings.gatewayapi_sender, record
        )
    if settings.sms_provider == "textbelt":
        return TextbeltSmsSender(
            settings.textbelt_url, settings.textbelt_key.get_secret_value(), record
        )
    raise RuntimeError(f"unknown SMS provider: {settings.sms_provider}")
