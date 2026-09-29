import json

import httpx

from app.services.messaging import Notifier, WhatsAppSender


class FakeSms:
    def __init__(self):
        self.sent = []

    async def send(self, phone, message):
        self.sent.append((phone, message))


def meta(status: int, payload: dict, seen: list):
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return httpx.Response(status, json=payload)

    return WhatsAppSender("token", "12345", "v23.0", transport=httpx.MockTransport(handler))


async def test_whatsapp_template_sent():
    seen, sms = [], FakeSms()
    wa = meta(200, {"messages": [{"id": "wamid.1"}]}, seen)
    d = await Notifier(sms, wa).claim_published("+21622123456", "votre numéro", "SMS text")
    assert (d.channel, d.ok, d.detail) == ("whatsapp", True, "wamid.1")
    body = seen[0]
    assert body["to"] == "21622123456" and body["type"] == "template"
    assert body["template"]["components"][0]["parameters"] == [
        {"type": "text", "text": "votre numéro"}
    ]
    assert sms.sent == []


async def test_not_on_whatsapp_falls_back_to_sms():
    sms = FakeSms()
    wa = meta(400, {"error": {"code": 131026, "message": "undeliverable"}}, [])
    d = await Notifier(sms, wa).claim_published("+21622123456", "votre numéro", "SMS text")
    assert (d.channel, d.ok) == ("sms", True)
    assert sms.sent == [("+21622123456", "SMS text")]


async def test_test_mode_recipient_error_is_named():
    wa = meta(400, {"error": {"code": 131030, "message": "not in allowed list"}}, [])
    d = await wa.send_template("+21622123456", "hello_world", "en_US")
    assert (d.ok, d.detail) == (False, "not_in_test_recipients")


async def test_without_whatsapp_config_sms_only():
    sms = FakeSms()
    d = await Notifier(sms, None).claim_published("+21622123456", "x", "SMS text")
    assert d.channel == "sms" and len(sms.sent) == 1
