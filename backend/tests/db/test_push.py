"""Push notifications of the phone app (Expo): the phones register their token for one sign-in,
the token stops with the sign-in, a notification goes to the phones by her choices like every other
channel (per group, quiet hours, the global switch), and what is pushed is the neutral sentence and
the page to open, never a phone number, a label word or evidence.

The Expo Push API is an `httpx.MockTransport` in every test: nothing here reaches the network.
"""

import json
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

import httpx
import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.system import OutboxJob, Setting
from app.models.users import PushDevice, Session, User
from app.services import outbox
from app.services.community.filters import find_label_words, find_phone_numbers
from app.services.inbox import notify_user
from app.services.messaging import Notifier
from app.services.notifications import notify_claim_approved
from app.services.preferences import jobs as preference_jobs
from app.services.preferences.choices import QuietHours, write_choices
from app.services.preferences.delivery import Plan, plan_for
from app.services.preferences.events import JOB_TYPE
from app.services.preferences.groups import (
    AUDIENCES,
    LANGUAGES,
    catalog,
    groups_of,
    sentence,
)
from app.services.preferences.send import deliver, notice_texts
from app.services.push import expo as push_expo
from app.services.push.devices import reachable, valid_token
from app.services.push.expo import ExpoPushClient, PushSendError
from app.services.push.links import notification_path
from app.services.push.send import message
from app.services.sanctions import revoke_all_sessions
from app.services.settings import DEFAULTS
from tests.db.test_moderation import SELLER, approve, file, staff
from tests.signup_flow import SIGNUP_PASSWORD, nickname_for

URL = "/api/v1/me/push-devices"
SETTINGS_URL = "/api/v1/me/notification-settings"
BUYER = "22510101"
OTHER = "23510102"
MOD = "22000002"
TOKEN_A = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]"
TOKEN_B = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]"
TOKEN_C = "ExpoPushToken[cccccccccccccccccccccc]"


# ---------- the Expo Push API, mocked ----------


class Expo:
    """Answers like Expo: one ticket per message, `DeviceNotRegistered` for the tokens in
    `dead`; `fail` = "network" or an HTTP status makes the whole request fail."""

    def __init__(self):
        self.requests: list[list[dict]] = []
        self.headers: list[httpx.Headers] = []
        self.dead: set[str] = set()
        self.fail: str | int | None = None

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.fail == "network":
            raise httpx.ConnectError("expo is down", request=request)
        if isinstance(self.fail, int):
            return httpx.Response(self.fail, json={"errors": [{"code": "TOO_MANY"}]})
        body = json.loads(request.content)
        self.requests.append(body)
        self.headers.append(request.headers)
        data = [
            {
                "status": "error",
                "message": f'"{m["to"]}" is not a registered push notification recipient',
                "details": {"error": "DeviceNotRegistered", "expoPushToken": m["to"]},
            }
            if m["to"] in self.dead
            else {"status": "ok", "id": str(uuid.uuid4())}
            for m in body
        ]
        return httpx.Response(200, json={"data": data})

    def client(self, access_token: str = "") -> ExpoPushClient:
        return ExpoPushClient(access_token, transport=httpx.MockTransport(self.handler))

    @property
    def messages(self) -> list[dict]:
        return [m for batch in self.requests for m in batch]


@pytest.fixture(autouse=True)
def expo():
    """Every Expo client of the app goes through the mock (never the network)."""
    mock = Expo()
    push_expo.use_transport(httpx.MockTransport(mock.handler))
    yield mock
    push_expo.use_transport(None)


# ---------- helpers ----------


async def register(api, headers, token=TOKEN_A, platform="android"):
    return await api.post(URL, json={"token": token, "platform": platform}, headers=headers)


async def account(session, signup, phone=BUYER, *, language="fr"):
    headers, uid = await signup(phone)
    user = await session.get_one(User, uuid.UUID(uid))
    user.language = language
    await session.commit()
    return headers, user


async def phones(session, user_id) -> list[PushDevice]:
    return list(
        await session.scalars(
            select(PushDevice)
            .where(PushDevice.user_id == uuid.UUID(str(user_id)))
            .order_by(PushDevice.created_at)
            .execution_options(populate_existing=True)
        )
    )


async def live(session, user_id) -> list[str]:
    return [d.token for d in await phones(session, user_id) if d.revoked_at is None]


async def push_jobs(session, user=None, kind=None) -> list[OutboxJob]:
    rows = await session.scalars(
        select(OutboxJob)
        .where(OutboxJob.job_type == JOB_TYPE)
        .order_by(OutboxJob.created_at)
        .execution_options(populate_existing=True)
    )
    return [
        j
        for j in rows
        if j.payload["channel"] == "push"
        and (user is None or j.payload["user_id"] == str(user.id))
        and (kind is None or j.payload["kind"] == kind)
    ]


async def push(session, sms, mail, user, client, kind="order.shipped", url="/orders/x"):
    return await deliver(
        session,
        Notifier(sms, None),
        mail,
        get_crypto(),
        get_settings(),
        user_id=user.id,
        kind=kind,
        channel="push",
        push_sender=client,
        url=url,
    )


def around_now() -> QuietHours:
    hour = datetime.now(TUNIS).hour
    return QuietHours((hour - 1) % 24, (hour + 1) % 24)


# ---------- the token, the page, the sentence (no database) ----------


def test_only_expo_tokens_are_accepted():
    assert valid_token(TOKEN_A) and valid_token(TOKEN_C)
    for bad in (
        "ExponentPushToken[]",
        "ExponentPushToken[short]",
        "ExponentPushToken[aaaaaaaaaaaa] ",
        "FcmToken[aaaaaaaaaaaaaaaaaaaaaa]",
        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "ExponentPushToken[aaaa aaaaaaaaaaaaaaaaa]",
        "ExponentPushToken[+21622510101]",
    ):
        assert not valid_token(bad), bad


def test_the_page_follows_the_website_rules():
    claim, order, conv = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    assert notification_path({"claim_id": str(claim)}) == f"/disputes/{claim}"
    assert notification_path({"order_id": str(order)}) == f"/orders/{order}"
    assert notification_path({"conversation_id": str(conv)}) == f"/messages?c={conv}"
    assert notification_path({"case_number": "TL-2026-0042", "move": "outcome"}) == (
        "/disputes/TL-2026-0042"
    )
    assert notification_path({"post_id": str(claim), "comment_id": "x"}) == f"/posts/{claim}"
    assert notification_path({"profile_id": str(order)}) == "/setup"
    assert notification_path({"search_id": str(order), "new_results": 3}) == "/saved"
    # the order of the website: a claim id wins over a product id
    both = {"product_id": str(order), "claim_id": str(claim)}
    assert notification_path(both) == f"/disputes/{claim}"
    # only ids go into a path: a text, a number or nothing opens the notifications page
    assert notification_path({"order_id": "+216 22 510 101"}) == "/notifications"
    assert notification_path({"case_number": "../x?y"}) == "/notifications"
    assert notification_path({"device": {"platform": "ios"}}) == "/notifications"
    assert notification_path(None) == "/notifications"


def test_no_push_sentence_holds_a_number_or_a_label_word():
    """What a push says is the neutral sentence of a group, a fixed kind or a kind's own sentence:
    every one of them, in every language, is free of phone numbers and label words."""
    words = [str(w) for w in DEFAULTS["label_words"]]
    cat = catalog()
    texts = [sentence(cat.generic, lang) for lang in LANGUAGES]
    for audience in AUDIENCES:
        for group in groups_of(audience):
            for kind in group.kinds or ("-",):
                numbers = {name: 3 for name in group.numbers_of(kind)}
                for lang in LANGUAGES:
                    texts.append(notice_texts(kind, Plan(group=group), lang, "", numbers)[0])
    for kind in cat.fixed:
        texts += [notice_texts(kind, Plan(), lang, "")[0] for lang in LANGUAGES]
    assert len(texts) > 100
    for text in texts:
        assert not find_phone_numbers(text), text
        assert not find_label_words(text, words), text


def test_a_message_carries_the_title_the_sentence_and_the_page():
    m = message(TOKEN_A, "Une de vos commandes a changé d'étape.", "/orders/1", "order.shipped", 60)
    assert m == {
        "to": TOKEN_A,
        "title": "TrustLinkTN",
        "body": "Une de vos commandes a changé d'étape.",
        "data": {"url": "/orders/1", "kind": "order.shipped"},
        "ttl": 60,
        "sound": "default",
        "priority": "high",
    }


async def test_the_client_sends_by_batches_of_100(expo):
    messages = [message(f"ExponentPushToken[{i:022d}]", "x", "/", "k", 60) for i in range(250)]
    expo.dead = {messages[120]["to"]}
    tickets = await expo.client("secret-token").send(messages)
    assert [len(batch) for batch in expo.requests] == [100, 100, 50]
    assert len(tickets) == 250 and sum(t.ok for t in tickets) == 249
    assert tickets[120].error == "DeviceNotRegistered"
    assert expo.headers[0]["authorization"] == "Bearer secret-token"
    # no access token: no header
    await expo.client().send(messages[:1])
    assert "authorization" not in expo.headers[-1]


async def test_the_client_says_what_is_worth_trying_again(expo):
    one = [message(TOKEN_A, "x", "/", "k", 60)]
    for failure in ("network", 429, 500, 503):
        expo.fail = failure
        with pytest.raises(PushSendError):
            await expo.client().send(one)
    expo.fail = 400  # refused as a whole: sending it again would be refused again
    [ticket] = await expo.client().send(one)
    assert not ticket.ok and ticket.error == "TOO_MANY"


# ---------- registering a phone ----------


async def test_registering_is_idempotent(api, signup, session):
    headers, uid = await signup(BUYER)
    first = await register(api, headers)
    assert first.status_code == 201, first.text
    assert first.json()["created"] is True and first.json()["platform"] == "android"
    assert "token" not in first.json()
    again = await register(api, headers, platform="ios")
    assert again.status_code == 200, again.text
    assert again.json()["id"] == first.json()["id"] and again.json()["created"] is False
    [row] = await phones(session, uid)
    assert (row.token, row.platform, row.revoked_at) == (TOKEN_A, "ios", None)
    assert row.last_seen_at >= row.created_at
    sign_in = await session.scalar(select(Session).where(Session.user_id == row.user_id))
    assert row.session_family_id == sign_in.family_id


async def test_registering_needs_a_sign_in_and_an_expo_token(api, signup):
    assert (await api.post(URL, json={"token": TOKEN_A, "platform": "ios"})).status_code == 401
    headers, _ = await signup(BUYER)
    r = await register(api, headers, token="FcmToken[aaaaaaaaaaaaaaaaaaaaaa]")
    assert (r.status_code, r.json()["error"]["code"]) == (422, "invalid_push_token")
    r = await register(api, headers, platform="web")
    assert r.status_code == 422
    assert (await register(api, headers, token=TOKEN_C)).status_code == 201


async def test_a_token_moves_to_the_account_signed_in_on_the_phone(api, signup, session):
    a_headers, a_id = await signup(BUYER)
    b_headers, b_id = await signup(OTHER)
    await register(api, a_headers)
    assert (await register(api, b_headers)).status_code == 201
    [old] = await phones(session, a_id)
    assert (old.revoked_at is not None, old.revoked_reason) == (True, "replaced")
    assert await live(session, b_id) == [TOKEN_A]


async def test_a_new_token_of_the_same_sign_in_replaces_the_old_one(api, signup, session):
    headers, uid = await signup(BUYER)
    await register(api, headers, TOKEN_A)
    await register(api, headers, TOKEN_B)
    assert await live(session, uid) == [TOKEN_B]
    assert [d.revoked_reason for d in await phones(session, uid)] == ["replaced", None]


async def test_two_sign_ins_keep_their_own_phone(api, signup, session):
    first, uid = await signup(BUYER)
    second, _ = await signup(BUYER)  # signs in again: another sign-in (another phone)
    await register(api, first, TOKEN_A)
    await register(api, second, TOKEN_B)
    assert sorted(await live(session, uid)) == [TOKEN_A, TOKEN_B]


async def test_at_most_the_set_number_of_phones(api, signup, session):
    session.add(Setting(key="push_devices_per_user_max", value=2))
    await session.commit()
    for token in (TOKEN_A, TOKEN_B, TOKEN_C):  # three sign-ins, three phones
        headers, uid = await signup(BUYER)
        await register(api, headers, token)
    assert sorted(await live(session, uid)) == sorted([TOKEN_B, TOKEN_C])
    assert (await phones(session, uid))[0].revoked_reason == "too_many"


async def test_the_phone_stops_by_its_token_or_its_id(api, signup, session):
    headers, uid = await signup(BUYER)
    other, _ = await signup(OTHER)
    await register(api, headers, TOKEN_A)
    device_id = (await register(api, headers, TOKEN_B)).json()["id"]  # replaces A
    r = await api.delete(f"{URL}/{quote(TOKEN_B, safe='')}", headers=headers)
    assert r.status_code == 204, r.text
    assert await live(session, uid) == []
    assert [d.revoked_reason for d in await phones(session, uid)] == ["replaced", "unregistered"]
    # saying it again is fine; by its id too
    assert (
        await api.delete(f"{URL}/{quote(TOKEN_B, safe='')}", headers=headers)
    ).status_code == 204
    assert (await api.delete(f"{URL}/{device_id}", headers=headers)).status_code == 204
    # not hers / unknown / not a token
    r = await api.delete(f"{URL}/{device_id}", headers=other)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "push_device_not_found")
    r = await api.delete(f"{URL}/{quote(TOKEN_C, safe='')}", headers=headers)
    assert r.status_code == 404
    r = await api.delete(f"{URL}/not-a-token-at-all", headers=headers)
    assert (r.status_code, r.json()["error"]["code"]) == (422, "invalid_push_token")
    assert (await api.delete(f"{URL}/{device_id}")).status_code == 401


# ---------- the token stops with the sign-in ----------


async def test_signing_out_stops_the_phone(api, signup, session):
    headers, uid = await signup(BUYER)
    await register(api, headers)
    assert (await api.post("/api/v1/auth/logout", headers=headers)).status_code == 204
    [row] = await phones(session, uid)
    assert (row.revoked_at is not None, row.revoked_reason) == (True, "logout")


async def test_signing_the_other_devices_out_stops_their_phones_only(api, signup, session):
    first, uid = await signup(BUYER)
    second, _ = await signup(BUYER)
    third, _ = await signup(BUYER)
    await register(api, first, TOKEN_A)
    await register(api, second, TOKEN_B)
    await register(api, third, TOKEN_C)
    # one device signed out from the settings
    sessions = (await api.get("/api/v1/me/sessions", headers=third)).json()["items"]
    family_of_first = (
        await session.execute(
            select(PushDevice.session_family_id).where(PushDevice.token == TOKEN_A)
        )
    ).scalar_one()
    assert str(family_of_first) in {s["id"] for s in sessions}
    r = await api.delete(f"/api/v1/me/sessions/{family_of_first}", headers=third)
    assert r.status_code == 204, r.text
    assert sorted(await live(session, uid)) == sorted([TOKEN_B, TOKEN_C])
    # "sign my other devices out": this one keeps its phone
    r = await api.post("/api/v1/me/sessions/revoke-others", headers=third)
    assert r.status_code == 200, r.text
    assert await live(session, uid) == [TOKEN_C]
    reasons = {d.token: d.revoked_reason for d in await phones(session, uid)}
    assert reasons == {TOKEN_A: "revoked_by_user", TOKEN_B: "revoked_others", TOKEN_C: None}


async def test_asking_to_delete_the_account_stops_every_phone(api, signup, session):
    first, uid = await signup(BUYER)
    second, _ = await signup(BUYER)
    await register(api, first, TOKEN_A)
    await register(api, second, TOKEN_B)
    r = await api.post(
        "/api/v1/me/deletion",
        json={"nickname": nickname_for(BUYER), "password": SIGNUP_PASSWORD},
        headers=first,
    )
    assert r.status_code == 200, r.text
    assert await live(session, uid) == []
    assert {d.revoked_reason for d in await phones(session, uid)} == {"account_deletion"}


async def test_a_suspension_that_signs_her_out_stops_every_phone(api, signup, session, redis):
    headers, uid = await signup(BUYER)
    await register(api, headers)
    await revoke_all_sessions(session, redis, uuid.UUID(uid), "suspended")
    await session.commit()
    [row] = await phones(session, uid)
    assert row.revoked_reason == "suspended"


async def test_an_expired_sign_in_gets_no_push(api, signup, session, sms, mail, expo):
    headers, user = await account(session, signup)
    second, _ = await signup(BUYER)
    await register(api, headers, TOKEN_A)
    await register(api, second, TOKEN_B)
    assert await reachable(session, user.id)
    family_a = await session.scalar(
        select(PushDevice.session_family_id).where(PushDevice.token == TOKEN_A)
    )
    past = datetime.now(UTC) - timedelta(minutes=1)
    await session.execute(
        update(Session).where(Session.family_id == family_a).values(expires_at=past)
    )
    await session.commit()
    # the phone of the expired sign-in gets nothing, and stops on the way
    assert await push(session, sms, mail, user, expo.client()) == "sent:push"
    await session.commit()
    assert [m["to"] for m in expo.messages] == [TOKEN_B]
    assert {d.token: d.revoked_reason for d in await phones(session, user.id)} == {
        TOKEN_A: "session_ended",
        TOKEN_B: None,
    }
    # every sign-in expired: no push job is even written
    await session.execute(update(Session).where(Session.user_id == user.id).values(expires_at=past))
    await session.commit()
    assert not await reachable(session, user.id)
    await notify_user(session, user.id, "order.shipped", {"order_id": str(uuid.uuid4())})
    await session.commit()
    assert await push_jobs(session, user) == []
    assert await push(session, sms, mail, user, expo.client()) == "skipped"
    assert len(expo.messages) == 1


# ---------- her choices decide, like every other channel ----------


async def test_the_settings_show_the_push_channel(api, signup):
    headers, _ = await signup(BUYER)
    body = (await api.get(SETTINGS_URL, headers=headers)).json()
    assert {"code": "push", "available": False} in body["channels"]  # no phone yet
    assert all(g["push"] is True for g in body["groups"])  # on by default
    await register(api, headers)
    body = (await api.get(SETTINGS_URL, headers=headers)).json()
    assert {"code": "push", "available": True} in body["channels"]
    r = await api.put(SETTINGS_URL, json={"groups": {"orders": {"push": False}}}, headers=headers)
    assert r.status_code == 200, r.text
    by = {g["code"]: g for g in r.json()["groups"]}
    assert (by["orders"]["push"], by["orders"]["whatsapp"], by["msgs"]["push"]) == (
        False,
        True,
        True,
    )


async def test_a_push_job_goes_with_the_bell_only_to_a_phone(api, signup, session):
    headers, user = await account(session, signup)
    order = str(uuid.uuid4())
    await notify_user(session, user.id, "order.shipped", {"order_id": order})
    await session.commit()
    assert await push_jobs(session, user) == []  # no phone signed in: no push job at all
    await register(api, headers)
    await notify_user(session, user.id, "order.shipped", {"order_id": order})
    await session.commit()
    [job] = await push_jobs(session, user)
    assert job.payload["url"] == f"/orders/{order}"
    assert (job.payload["group"], job.payload["kind"]) == ("orders", "order.shipped")
    assert "run_after" not in job.payload
    # the payload of the job: the page, never the notification's other fields
    assert set(job.payload) == {"user_id", "kind", "group", "audience", "channel", "url"}


async def test_push_switched_off_for_a_group(api, signup, session):
    headers, user = await account(session, signup)
    await register(api, headers)
    await api.put(SETTINGS_URL, json={"groups": {"orders": {"push": False}}}, headers=headers)
    await notify_user(session, user.id, "order.shipped", {"order_id": str(uuid.uuid4())})
    await notify_user(session, user.id, "message.new", {"conversation_id": str(uuid.uuid4())})
    await session.commit()
    assert [j.payload["kind"] for j in await push_jobs(session, user)] == ["message.new"]


async def test_quiet_hours_hold_the_push(api, signup, session, sms, mail, expo):
    headers, user = await account(session, signup)
    await register(api, headers)
    write_choices(user, quiet=around_now(), set_quiet=True)
    await session.commit()
    await notify_user(session, user.id, "order.shipped", {"order_id": str(uuid.uuid4())})
    await session.commit()
    [job] = await push_jobs(session, user)
    wait = datetime.fromisoformat(job.payload["run_after"]) - datetime.now(UTC)
    assert timedelta(0) < wait <= timedelta(hours=2)
    # a push job that runs inside her quiet hours waits again, with its page
    assert await push(session, sms, mail, user, expo.client(), url="/orders/1") == "held"
    await session.commit()
    assert expo.requests == []
    held = (await push_jobs(session, user))[-1]
    assert held.payload["url"] == "/orders/1" and "run_after" in held.payload


async def test_the_sign_in_alert_is_pushed_at_once_even_in_quiet_hours(api, signup, session):
    headers, user = await account(session, signup)
    await register(api, headers)
    write_choices(user, quiet=around_now(), set_quiet=True)
    await session.commit()
    plan = await plan_for(session, user.id, "account.new_sign_in")
    assert "push" in plan.external and plan.run_after is None


async def test_push_switched_off_by_the_setting(api, signup, session, sms, mail, expo):
    headers, user = await account(session, signup)
    await register(api, headers)
    session.add(Setting(key="push_enabled", value=False))
    await session.commit()
    await notify_user(session, user.id, "order.shipped", {"order_id": str(uuid.uuid4())})
    await session.commit()
    assert await push_jobs(session, user) == []
    assert await push(session, sms, mail, user, expo.client()) == "skipped"
    assert expo.requests == []


async def test_a_push_switched_off_since_is_skipped_when_it_runs(api, signup, session, sms, mail):
    headers, user = await account(session, signup)
    await register(api, headers)
    await api.put(SETTINGS_URL, json={"groups": {"orders": {"push": False}}}, headers=headers)
    client = Expo()
    assert await push(session, sms, mail, user, client.client()) == "skipped"
    assert client.requests == []


# ---------- what is pushed ----------


async def test_the_push_says_the_neutral_sentence_and_the_page(
    api, signup, session, sms, mail, expo
):
    headers, user = await account(session, signup, language="ar")
    await register(api, headers, TOKEN_A, "ios")
    second, _ = await signup(BUYER)
    await register(api, second, TOKEN_B)
    order = str(uuid.uuid4())
    result = await push(session, sms, mail, user, expo.client(), url=f"/orders/{order}")
    await session.commit()
    assert result == "sent:push"
    [batch] = expo.requests
    assert [m["to"] for m in batch] == [TOKEN_A, TOKEN_B]
    m = batch[0]
    assert (m["title"], m["body"]) == ("TrustLinkTN", "إحدى طلباتك انتقلت إلى مرحلة جديدة.")
    assert m["data"] == {"url": f"/orders/{order}", "kind": "order.shipped"}
    assert m["ttl"] == DEFAULTS["push_ttl_seconds"]
    # never her phone number, never a label word
    raw = json.dumps(batch, ensure_ascii=False)
    assert "22510101" not in raw and "+216" not in raw
    words = [str(w) for w in DEFAULTS["label_words"]]
    for text in (m["title"], m["body"]):
        assert not find_phone_numbers(text) and not find_label_words(text, words)
    assert all(d.last_sent_at is not None for d in await phones(session, user.id))


async def test_a_sentence_with_a_number_or_a_label_goes_out_as_the_generic_one(
    api, signup, session, expo
):
    from app.services.push import send as push_send

    headers, user = await account(session, signup, language="en")
    await register(api, headers)
    words = [str(w) for w in DEFAULTS["label_words"]]
    for unsafe in ("Call 22 510 101 now.", f"This store is a {words[0]}."):
        expo.requests.clear()
        result = await push_send.send_push(
            session,
            expo.client(),
            user,
            kind="order.shipped",
            text=unsafe,
            fallback="You have a new notification.",
            url="/notifications",
        )
        assert result == "sent:push"
        assert expo.requests[0][0]["body"] == "You have a new notification.", unsafe


async def test_device_not_registered_stops_that_phone(api, signup, session, sms, mail, expo):
    headers, user = await account(session, signup)
    second, _ = await signup(BUYER)
    await register(api, headers, TOKEN_A)
    await register(api, second, TOKEN_B)
    expo.dead = {TOKEN_A}
    assert await push(session, sms, mail, user, expo.client()) == "sent:push"
    await session.commit()
    assert await live(session, user.id) == [TOKEN_B]
    assert {d.token: d.revoked_reason for d in await phones(session, user.id)} == {
        TOKEN_A: "device_not_registered",
        TOKEN_B: None,
    }
    # the last phone gone: nothing was taken, and nothing is pushed any more
    expo.dead = {TOKEN_B}
    assert await push(session, sms, mail, user, expo.client()) == "not_sent"
    await session.commit()
    assert await live(session, user.id) == []
    assert not await reachable(session, user.id)


async def test_a_network_error_is_tried_again_by_the_job_system(api, signup, session, engine, expo):
    headers, user = await account(session, signup)
    await register(api, headers)
    await session.execute(update(OutboxJob).values(dispatched_at=datetime.now(UTC)))  # sign-up's
    await session.commit()
    await notify_user(session, user.id, "order.shipped", {"order_id": str(uuid.uuid4())})
    await session.commit()
    sent: list[tuple[str, dict]] = []

    async def enqueue(function, _job_id, **kwargs):
        sent.append((_job_id, kwargs))

    await outbox.dispatch(session, enqueue)
    await session.commit()
    [(job_id, kwargs)] = [(j, k) for j, k in sent if k.get("channel") == "push"]
    assert kwargs["url"].startswith("/orders/")
    ctx = {"session_factory": async_sessionmaker(engine, expire_on_commit=False)}
    expo.fail = "network"
    with pytest.raises(PushSendError):
        await preference_jobs.deliver_notification_job({**ctx, "job_id": job_id}, **kwargs)
    [row] = await push_jobs(session, user)
    assert row.dispatched_at is None and "PushSendError" in (row.last_error or "")
    assert row.attempts == 1
    # the next round dispatches it again, and this time Expo takes it
    expo.fail = None
    sent.clear()
    await outbox.dispatch(session, enqueue)
    await session.commit()
    [(job_id, kwargs)] = [(j, k) for j, k in sent if k.get("channel") == "push"]
    assert job_id.endswith(":2")
    result = await preference_jobs.deliver_notification_job({**ctx, "job_id": job_id}, **kwargs)
    assert result == "sent:push" and len(expo.messages) == 1


async def test_a_claim_approved_is_pushed_once_with_the_bell(api, signup, session, sms):
    mod, _ = await staff(signup, session, MOD)
    buyer_headers, buyer_id = await signup(BUYER)
    seller_headers, seller_id = await signup(SELLER)
    await register(api, buyer_headers, TOKEN_A)
    await register(api, seller_headers, TOKEN_B)
    claim_id = await file(api, buyer_headers)
    await approve(api, mod, session, claim_id)

    async def pushes():
        return [
            (j.payload["user_id"], j.payload["url"])
            for j in await push_jobs(session, kind="claim.approved")
        ]

    expected = sorted([(buyer_id, f"/disputes/{claim_id}"), (seller_id, f"/disputes/{claim_id}")])
    assert sorted(await pushes()) == expected
    # the dedicated sender (WhatsApp template, e-mail) never pushes it a second time
    await notify_claim_approved(session, Notifier(sms, None), get_crypto(), uuid.UUID(claim_id))
    assert sorted(await pushes()) == expected
