"""Reaching people outside the app: WhatsApp first (official Cloud API), SMS fallback.

WhatsApp business-initiated messages must use a template approved by Meta. We don't
"check" whether a number has WhatsApp: we send, and if Meta says it's undeliverable
(or WhatsApp isn't configured) the same message goes by SMS.

Demo setup (free test mode): see README "WhatsApp".
"""

import logging
from dataclasses import dataclass
from functools import lru_cache

import httpx

from app.core.config import get_settings
from app.services.identity.normalize import mask_phone
from app.services.sms import SmsSender, get_sms_sender, record_dev_message

logger = logging.getLogger(__name__)

# Meta error codes worth recognizing (anything else: logged, fall back to SMS).
UNDELIVERABLE = {131026: "not_on_whatsapp", 131030: "not_in_test_recipients"}


@dataclass
class Delivery:
    channel: str  # whatsapp | sms
    ok: bool
    detail: str | None = None


class WhatsAppSender:
    def __init__(
        self,
        token: str,
        phone_number_id: str,
        api_version: str,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.url = f"https://graph.facebook.com/{api_version}/{phone_number_id}/messages"
        self.headers = {"Authorization": f"Bearer {token}"}
        self.transport = transport

    async def send_template(
        self,
        to_e164: str,
        template: str,
        lang: str,
        params: list[str] | None = None,
        button_param: str | None = None,
    ) -> Delivery:
        """button_param: the value of an authentication template's copy-code (URL) button."""
        body: dict = {
            "messaging_product": "whatsapp",
            "to": to_e164.lstrip("+"),
            "type": "template",
            "template": {"name": template, "language": {"code": lang}},
        }
        components: list[dict] = []
        if params:
            components.append(
                {"type": "body", "parameters": [{"type": "text", "text": p} for p in params]}
            )
        if button_param is not None:
            components.append(
                {
                    "type": "button",
                    "sub_type": "url",
                    "index": "0",
                    "parameters": [{"type": "text", "text": button_param}],
                }
            )
        if components:
            body["template"]["components"] = components
        try:
            async with httpx.AsyncClient(timeout=20, transport=self.transport) as client:
                r = await client.post(self.url, json=body, headers=self.headers)
        except httpx.HTTPError as exc:
            return Delivery("whatsapp", False, f"network: {type(exc).__name__}")
        if r.status_code == 200:
            return Delivery("whatsapp", True, (r.json().get("messages") or [{}])[0].get("id"))
        error = (
            (r.json().get("error") or {})
            if r.headers.get("content-type", "").startswith("application/json")
            else {}
        )
        code = error.get("code")
        detail = UNDELIVERABLE.get(code) or f"error {code}: {error.get('message', r.status_code)}"
        logger.warning("WhatsApp to %s failed: %s", mask_phone(to_e164), detail)
        return Delivery("whatsapp", False, detail)


@lru_cache
def get_whatsapp_sender() -> WhatsAppSender | None:
    s = get_settings()
    token = s.whatsapp_token.get_secret_value()
    if not token or not s.whatsapp_phone_number_id:
        return None
    return WhatsAppSender(token, s.whatsapp_phone_number_id, s.whatsapp_api_version)


class Notifier:
    def __init__(self, sms: SmsSender, whatsapp: WhatsAppSender | None, record: bool = False):
        self.sms = sms
        self.whatsapp = whatsapp
        self.record = record  # copy WhatsApp messages to the demo inbox (dev only)

    async def claim_published(self, phone_e164: str, what: str, text: str) -> Delivery:
        """`what` fills the WhatsApp template's {{1}}; `text` is the full SMS."""
        if self.whatsapp is not None:
            s = get_settings()
            sent = await self.whatsapp.send_template(
                phone_e164, s.whatsapp_template_claim, s.whatsapp_template_lang, [what]
            )
            if sent.ok:
                if self.record:
                    await record_dev_message("whatsapp", phone_e164, text)
                return sent
        await self.sms.send(phone_e164, text)
        return Delivery("sms", True)

    async def notice(
        self,
        phone_e164: str,
        sentence: str,
        sms_text: str,
        *,
        lang: str | None = None,
        sms_fallback: bool = True,
    ) -> Delivery:
        """A short neutral notice (ACC-4): `sentence` fills the WhatsApp template's {{1}} (in the
        account's language), `sms_text` is the full SMS. WhatsApp first; SMS when WhatsApp is off or
        refuses, unless `sms_fallback` is off (then nothing is sent: `ok` False)."""
        detail = "whatsapp_off"
        if self.whatsapp is not None:
            s = get_settings()
            sent = await self.whatsapp.send_template(
                phone_e164, s.whatsapp_template_notice, lang or s.whatsapp_template_lang, [sentence]
            )
            if sent.ok:
                if self.record:
                    await record_dev_message("whatsapp", phone_e164, sms_text)
                return sent
            detail = sent.detail or "whatsapp_failed"
        if not sms_fallback:
            return Delivery("whatsapp", False, detail)
        await self.sms.send(phone_e164, sms_text)
        return Delivery("sms", True)


def get_notifier() -> Notifier:
    return Notifier(get_sms_sender(), get_whatsapp_sender(), record=True)
