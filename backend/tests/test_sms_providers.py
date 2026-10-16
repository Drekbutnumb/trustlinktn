"""Real SMS providers behind SMS_PROVIDER (services/sms.py): WhatsApp codes through the
authentication template, other texts through the notice template; an Android SMS gateway app on
the network; a provider that cannot deliver says so (503 sms_unavailable), never silently."""

import base64
import json

import httpx
import pytest

from app.services.messaging import WhatsAppSender
from app.services.sms import (
    AndroidGatewaySmsSender,
    SmsUnavailableError,
    WhatsAppSmsSender,
    code_in,
)

PHONE = "+21622111111"


def recorder(status: int = 200, payload: dict | None = None):
    seen: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, json=payload if payload is not None else {})

    return seen, httpx.MockTransport(handle)


def whatsapp_sms(transport) -> WhatsAppSmsSender:
    sender = WhatsAppSender("token", "12345", "v23.0", transport=transport)
    return WhatsAppSmsSender(sender, "code", "notification", "fr", record=False)


def test_the_code_is_read_from_the_text():
    assert code_in("TrustLinkTN: 482913") == "482913"
    assert code_in("Votre numéro a changé.") is None


async def test_a_code_goes_through_the_authentication_template():
    seen, transport = recorder(payload={"messages": [{"id": "wamid.1"}]})
    await whatsapp_sms(transport).send(PHONE, "TrustLinkTN: 482913")
    body = json.loads(seen[0].content)
    assert seen[0].url.path == "/v23.0/12345/messages"
    assert body["to"] == "21622111111" and body["template"]["name"] == "code"
    components = body["template"]["components"]
    assert components[0] == {"type": "body", "parameters": [{"type": "text", "text": "482913"}]}
    assert components[1]["type"] == "button" and components[1]["parameters"][0]["text"] == "482913"


async def test_another_text_goes_through_the_notice_template():
    seen, transport = recorder(payload={"messages": [{"id": "wamid.2"}]})
    await whatsapp_sms(transport).send(PHONE, "Votre numéro a changé sur TrustLinkTN.")
    body = json.loads(seen[0].content)
    assert body["template"]["name"] == "notification"
    assert [c["type"] for c in body["template"]["components"]] == ["body"]


async def test_whatsapp_that_cannot_deliver_says_so():
    _, transport = recorder(400, {"error": {"code": 131026, "message": "undeliverable"}})
    with pytest.raises(SmsUnavailableError) as raised:
        await whatsapp_sms(transport).send(PHONE, "TrustLinkTN: 482913")
    assert raised.value.status_code == 503 and raised.value.code == "sms_unavailable"


async def test_the_android_gateway_sends_a_real_sms():
    seen, transport = recorder(202, {"id": "m1"})
    gateway = AndroidGatewaySmsSender(
        "http://192.168.137.50:8080/message", "sms", "secret", record=False, transport=transport
    )
    await gateway.send(PHONE, "TrustLinkTN: 482913")
    request = seen[0]
    assert str(request.url) == "http://192.168.137.50:8080/message"
    assert json.loads(request.content) == {
        "message": "TrustLinkTN: 482913",
        "phoneNumbers": [PHONE],
    }
    assert request.headers["authorization"] == "Basic " + base64.b64encode(b"sms:secret").decode()


async def test_a_gateway_that_refuses_or_does_not_answer_says_so():
    _, refusing = recorder(401)
    with pytest.raises(SmsUnavailableError):
        await AndroidGatewaySmsSender("http://gw/message", "u", "p", False, refusing).send(
            PHONE, "TrustLinkTN: 1"
        )

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route", request=request)

    with pytest.raises(SmsUnavailableError):
        await AndroidGatewaySmsSender(
            "http://gw/message", "u", "p", False, httpx.MockTransport(down)
        ).send(PHONE, "TrustLinkTN: 1")
