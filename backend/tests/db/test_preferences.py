"""Notification choices (ACC-4): the settings page's mixing desk and quiet hours, and the proof that
they apply: `notify_user` honours them (the bell, WhatsApp and e-mail as outbox jobs), the dedicated
claim sender honours them, the dispatcher holds a job until its `run_after`, the sender asks again
when it runs.

Hard rules under test: a dispute is always shown in the app (that channel cannot be switched off,
whatever is stored); e-mail goes only to a confirmed address; quiet hours hold WhatsApp and e-mail,
never the bell; the groups are data (adding a kind to a group is one line of a file) and every kind
the bell documents is placed in a group, or deliberately outside."""

import inspect
import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.images import Notification
from app.models.system import OutboxJob, Setting
from app.models.users import User
from app.services import inbox, outbox
from app.services.inbox import notify_user
from app.services.messaging import Notifier, WhatsAppSender
from app.services.notifications import notify_claim_approved
from app.services.preferences import jobs as preference_jobs
from app.services.preferences.choices import (
    QuietHours,
    channel_on,
    in_quiet_hours,
    quiet_hours_end,
    quiet_hours_of,
    write_choices,
)
from app.services.preferences.delivery import audience_of, email_available, plan_for
from app.services.preferences.events import JOB_TYPE, OUTBOX
from app.services.preferences.groups import (
    CHANNELS,
    LANGUAGES,
    all_kinds,
    bell_only_kinds,
    catalog,
    group_by_code,
    groups_for_kind,
    groups_of,
    sentence,
)
from app.services.preferences.send import deliver, notice_texts
from tests.db.test_moderation import SELLER, approve, file, staff

URL = "/api/v1/me/notification-settings"
BUYER = "22510101"
OTHER = "23510102"
STORE_OWNER = "98100200"
MOD = "22000002"


# ---------- helpers ----------


async def account(session, signup, phone=BUYER, *, language="fr", confirmed=False):
    headers, uid = await signup(phone)
    user = await session.get_one(User, uuid.UUID(uid))
    user.language = language
    if confirmed:
        user.email_verified_at = datetime.now(UTC)
    await session.commit()
    return headers, user


async def jobs_of(session, user=None, kind=None) -> list[OutboxJob]:
    rows = list(
        await session.scalars(
            select(OutboxJob).where(OutboxJob.job_type == JOB_TYPE).order_by(OutboxJob.created_at)
        )
    )
    return [
        j
        for j in rows
        if (user is None or j.payload["user_id"] == str(user.id))
        and (kind is None or j.payload["kind"] == kind)
    ]


async def bell(session, user, kind=None) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == user.id)
    if kind:
        stmt = stmt.where(Notification.kind == kind)
    return list(await session.scalars(stmt))


async def tell(session, user, kind, payload=None):
    await notify_user(session, user.id, kind, payload or {"order_id": "x"})
    await session.commit()


async def put(api, headers, **body):
    return await api.put(URL, json=body, headers=headers)


def around_now() -> QuietHours:
    """Quiet hours that cover the current hour of Tunisian time (two hours around it)."""
    hour = datetime.now(TUNIS).hour
    return QuietHours((hour - 1) % 24, (hour + 1) % 24)


# ---------- the groups are data ----------

# The drawing (settings-desktop): [app, whatsapp, e-mail] per event, for a buyer and for a store.
DRAWN = {
    "buyer": {
        "orders": (1, 1, 0),
        "msgs": (1, 1, 0),
        "disputes": (1, 1, 1),
        "follow": (1, 0, 0),
        "stock": (1, 1, 0),
        "replies": (1, 0, 0),
    },
    "store": {
        "orders": (1, 1, 0),
        "msgs": (1, 1, 0),
        "questions": (1, 0, 0),
        "reviews": (1, 0, 1),
        "disputes": (1, 1, 1),
        "stock": (1, 0, 1),
        "returns": (1, 1, 0),
        "cash": (1, 0, 1),
    },
}


DRAWN_CHANNELS = (
    "app",
    "whatsapp",
    "email",
)  # the drawing's columns; push (the phone app) came later


def test_groups_and_defaults_are_the_drawn_ones():
    for audience, drawn in DRAWN.items():
        assert [g.code for g in groups_of(audience)] == list(drawn)
        for g in groups_of(audience):
            assert tuple(int(g.defaults[c]) for c in DRAWN_CHANNELS) == drawn[g.code], (
                audience,
                g.code,
            )
            assert g.defaults["push"] is True  # the phone asks first: on everywhere by default
    assert (*DRAWN_CHANNELS, "push") == CHANNELS


def test_every_group_is_complete():
    for audience in ("buyer", "store"):
        for g in groups_of(audience):
            assert set(g.defaults) == set(CHANNELS)
            assert set(g.locked) <= set(CHANNELS)
            assert set(g.text) == set(LANGUAGES) and all(g.text.values())
            assert len(set(g.kinds)) == len(g.kinds)
    assert group_by_code("buyer", "disputes").locked == ("app",)
    assert group_by_code("store", "disputes").locked == ("app",)
    assert group_by_code("buyer", "reviews") is None  # a store's group
    for f in catalog().fixed.values():
        assert set(f.text) == set(LANGUAGES)
    assert set(catalog().generic) == set(LANGUAGES)
    for language in LANGUAGES:
        assert {"sms", "subject", "body"} <= set(catalog().frame[language])


def test_sentence_falls_back_to_french():
    assert sentence({"fr": "Bonjour"}, "ar") == "Bonjour"
    assert sentence({"fr": "Bonjour", "en": "Hello"}, "en") == "Hello"


# Kinds the bell carries on purpose: named in `bell_only` of the groups file (the staff's own
# queue). Everything else is in a group or a fixed kind (F2: tickets, moderation words, a store's
# verification and her data copy now tell her outside the app too, by her choices).
OUTSIDE = bell_only_kinds()


def test_every_documented_kind_has_a_group_or_is_outside_on_purpose():
    """A new kind written in services/inbox.py must be placed: in a group of
    data/notification_groups.json, or in OUTSIDE here (and so in the bell only)."""
    source = Path(inbox.__file__).read_text(encoding="utf-8")
    pattern = r"^#   ([a-z]+\.[a-z_]+|photo_used_elsewhere)\s"
    documented = set(re.findall(pattern, source, flags=re.M))
    assert len(documented) > 40  # the parser found the list
    placed = all_kinds()
    missing = {k for k in documented if k not in placed and k not in OUTSIDE}
    assert not missing, f"place these kinds in a notification group (or OUTSIDE): {sorted(missing)}"
    assert not (OUTSIDE & placed), "a kind is both in a group and outside"
    assert not (placed - documented), f"kinds of the file nobody documents: {placed - documented}"


def test_a_parcel_not_picked_up_is_orders_for_a_buyer_and_returns_for_a_store():
    assert groups_for_kind("order.not_picked_up") == {"buyer": "orders", "store": "returns"}
    assert groups_for_kind("message.new") == {"buyer": "msgs", "store": "msgs"}
    assert groups_for_kind("ticket.answered") == {"buyer": "msgs"}
    assert groups_for_kind("claim.turn_overdue") == {}


def test_the_job_type_matches_the_worker_function():
    name, to_kwargs = OUTBOX[JOB_TYPE]
    assert outbox.HANDLERS[JOB_TYPE] == (name, to_kwargs)
    params = inspect.signature(preference_jobs.deliver_notification_job).parameters
    kwargs = to_kwargs(
        {"user_id": "u", "kind": "k", "group": "g", "audience": "buyer", "channel": "email"}
    )
    assert set(kwargs) <= set(params)
    assert preference_jobs.deliver_notification_job in preference_jobs.FUNCTIONS


# ---------- GET / PUT /me/notification-settings ----------


async def test_signed_out_gets_401(api):
    assert (await api.get(URL)).status_code == 401
    assert (await api.put(URL, json={})).status_code == 401


async def test_a_buyer_reads_the_drawn_defaults(api, signup):
    headers, _ = await signup(BUYER)
    r = await api.get(URL, headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["audience"] == "buyer"
    assert body["channels"] == [
        {"code": "app", "available": True},
        {"code": "whatsapp", "available": True},
        {"code": "email", "available": False},  # no confirmed address yet
        {"code": "push", "available": False},  # no phone of the app signed in
    ]
    assert [g["code"] for g in body["groups"]] == list(DRAWN["buyer"])
    by = {g["code"]: g for g in body["groups"]}
    assert by["orders"] == {
        "code": "orders",
        "app": True,
        "whatsapp": True,
        "email": False,
        "push": True,
        "locked": [],
    }
    assert (by["disputes"]["app"], by["disputes"]["locked"]) == (True, ["app"])
    assert (by["follow"]["whatsapp"], by["replies"]["email"]) == (False, False)
    assert body["quiet_hours"] is None


async def test_a_verified_store_reads_the_store_groups(api, signup, session, verified_stores):
    headers, uid = await signup(STORE_OWNER)
    await verified_stores.add(uuid.UUID(uid))
    body = (await api.get(URL, headers=headers)).json()
    assert body["audience"] == "store"
    assert [g["code"] for g in body["groups"]] == list(DRAWN["store"])
    by = {g["code"]: g for g in body["groups"]}
    for code, drawn in DRAWN["store"].items():
        assert (by[code]["app"], by[code]["whatsapp"], by[code]["email"]) == tuple(
            bool(x) for x in drawn
        ), code
    assert by["disputes"]["locked"] == ["app"]
    user = await session.get_one(User, uuid.UUID(uid))
    assert await audience_of(session, user) == "store"


async def test_a_store_account_not_verified_yet_is_a_buyer(api, signup, session):
    headers, uid = await signup(STORE_OWNER)
    user = await session.get_one(User, uuid.UUID(uid))
    user.account_type = "store"  # picked at sign-up; nothing verified yet: a buyer's rights only
    await session.commit()
    assert (await api.get(URL, headers=headers)).json()["audience"] == "buyer"
    assert await audience_of(session, user) == "buyer"


async def test_email_is_available_once_confirmed(api, signup, session):
    headers, uid = await signup(BUYER)
    user = await session.get_one(User, uuid.UUID(uid))
    assert email_available(user) is False
    user.email_verified_at = datetime.now(UTC)
    await session.commit()
    assert email_available(user) is True
    channels = (await api.get(URL, headers=headers)).json()["channels"]
    assert {c["code"]: c["available"] for c in channels} == {
        "app": True,
        "whatsapp": True,
        "email": True,
        "push": False,
    }


async def test_put_changes_only_what_is_sent_and_returns_the_whole_state(api, signup, session):
    headers, uid = await signup(BUYER)
    r = await put(api, headers, groups={"orders": {"whatsapp": False}, "follow": {"email": True}})
    assert r.status_code == 200, r.text
    by = {g["code"]: g for g in r.json()["groups"]}
    assert (by["orders"]["app"], by["orders"]["whatsapp"], by["orders"]["email"]) == (
        True,
        False,
        False,
    )
    assert by["follow"]["email"] is True and by["follow"]["whatsapp"] is False
    assert by["msgs"]["whatsapp"] is True  # untouched: the default
    assert (await api.get(URL, headers=headers)).json() == r.json()
    user = await session.get_one(User, uuid.UUID(uid))
    assert user.preferences["notifications"]["groups"] == {
        "orders": {"whatsapp": False},
        "follow": {"email": True},
    }
    # a second PUT merges with the first
    await put(api, headers, groups={"orders": {"email": True}})
    by = {g["code"]: g for g in (await api.get(URL, headers=headers)).json()["groups"]}
    assert (by["orders"]["whatsapp"], by["orders"]["email"]) == (False, True)


async def test_put_keeps_the_other_preferences(api, signup, session):
    headers, uid = await signup(BUYER)
    await api.patch("/api/v1/me", json={"preferences": {"personalization": False}}, headers=headers)
    await put(api, headers, groups={"stock": {"whatsapp": False}})
    user = await session.get_one(User, uuid.UUID(uid))
    assert user.preferences["personalization"] is False
    assert user.preferences["notifications"]["groups"]["stock"] == {"whatsapp": False}


async def test_a_dispute_is_always_shown_in_the_app(api, signup, session):
    headers, uid = await signup(BUYER)
    r = await put(api, headers, groups={"disputes": {"app": False}})
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "locked_channel"
    # all or nothing: the valid change of the same body is not applied either
    r = await put(api, headers, groups={"orders": {"whatsapp": False}, "disputes": {"app": False}})
    assert r.status_code == 422
    user = await session.get_one(User, uuid.UUID(uid))
    assert "notifications" not in user.preferences
    # switching it "on" is allowed (it already is); the other channels of disputes are free
    r = await put(api, headers, groups={"disputes": {"app": True, "email": False}})
    assert r.status_code == 200
    by = {g["code"]: g for g in r.json()["groups"]}
    assert (by["disputes"]["app"], by["disputes"]["email"]) == (True, False)


async def test_unknown_groups_and_channels_are_refused(api, signup):
    headers, _ = await signup(BUYER)
    r = await put(api, headers, groups={"reviews": {"app": False}})  # a store's group
    assert (r.status_code, r.json()["error"]["code"]) == (422, "unknown_group")
    r = await put(api, headers, groups={"nothing": {"app": True}})
    assert (r.status_code, r.json()["error"]["code"]) == (422, "unknown_group")
    r = await put(api, headers, groups={"orders": {"sms": True}})
    assert (r.status_code, r.json()["error"]["code"]) == (422, "unknown_channel")
    r = await put(api, headers, groups={"orders": {"app": "maybe"}})
    assert (r.status_code, r.json()["error"]["code"]) == (422, "invalid_input")


async def test_a_store_switches_its_own_groups(api, signup, verified_stores):
    headers, uid = await signup(STORE_OWNER)
    await verified_stores.add(uuid.UUID(uid))
    r = await put(api, headers, groups={"reviews": {"email": False}, "cash": {"whatsapp": True}})
    assert r.status_code == 200, r.text
    by = {g["code"]: g for g in r.json()["groups"]}
    assert (by["reviews"]["email"], by["cash"]["whatsapp"]) == (False, True)
    r = await put(api, headers, groups={"follow": {"app": False}})  # a buyer's group
    assert r.json()["error"]["code"] == "unknown_group"


async def test_quiet_hours_set_keep_and_clear(api, signup, session):
    headers, uid = await signup(BUYER)
    r = await put(api, headers, quiet_hours={"start": 22, "end": 7})
    assert r.status_code == 200 and r.json()["quiet_hours"] == {"start": 22, "end": 7}
    user = await session.get_one(User, uuid.UUID(uid))
    assert user.preferences["notifications"]["quiet_hours"] == {"start": 22, "end": 7}
    assert quiet_hours_of(user) == QuietHours(22, 7)
    # a PUT without the key keeps them
    r = await put(api, headers, groups={"orders": {"whatsapp": False}})
    assert r.json()["quiet_hours"] == {"start": 22, "end": 7}
    # null removes them
    r = await put(api, headers, quiet_hours=None)
    assert r.json()["quiet_hours"] is None
    assert quiet_hours_of(user) is None
    assert "quiet_hours" not in user.preferences["notifications"]


async def test_quiet_hours_are_checked(api, signup):
    headers, _ = await signup(BUYER)
    r = await put(api, headers, quiet_hours={"start": 7, "end": 7})
    assert (r.status_code, r.json()["error"]["code"]) == (422, "invalid_quiet_hours")
    for bad in ({"start": 24, "end": 7}, {"start": -1, "end": 7}, {"start": 22}):
        r = await put(api, headers, quiet_hours=bad)
        assert (r.status_code, r.json()["error"]["code"]) == (422, "invalid_input"), bad
    assert (await api.get(URL, headers=headers)).json()["quiet_hours"] is None


# ---------- the choices, as the code reads them ----------


async def test_choices_read_and_write(session, signup):
    _, user = await account(session, signup)
    orders = group_by_code("buyer", "orders")
    disputes = group_by_code("buyer", "disputes")
    assert channel_on(user, orders, "whatsapp") is True  # the drawn default
    write_choices(user, {"orders": {"whatsapp": False}})
    assert channel_on(user, orders, "whatsapp") is False
    assert channel_on(user, orders, "app") is True
    # a locked channel is on whatever is stored
    write_choices(user, {"disputes": {"app": False}})
    assert channel_on(user, disputes, "app") is True
    # quiet hours: set, then removed
    write_choices(user, quiet=QuietHours(22, 7), set_quiet=True)
    assert quiet_hours_of(user) == QuietHours(22, 7)
    write_choices(user, quiet=None, set_quiet=True)
    assert quiet_hours_of(user) is None


async def test_garbage_in_the_stored_choices_means_the_defaults(session, signup):
    _, user = await account(session, signup)
    orders = group_by_code("buyer", "orders")
    for junk in ("x", ["a"], {"groups": "x"}, {"groups": {"orders": "x"}, "quiet_hours": "x"}):
        user.preferences = {"notifications": junk}
        assert channel_on(user, orders, "whatsapp") is True
        assert quiet_hours_of(user) is None
    user.preferences = {"notifications": {"quiet_hours": {"start": 99, "end": 7}}}
    assert quiet_hours_of(user) is None
    user.preferences = {"notifications": {"quiet_hours": {"start": 5, "end": 5}}}
    assert quiet_hours_of(user) is None


def local(hour, minute=0, day=5):
    return datetime(2026, 10, day, hour, minute, tzinfo=TUNIS)


def test_quiet_hours_across_midnight():
    night = QuietHours(22, 7)
    for hour in (22, 23, 0, 3, 6):
        assert in_quiet_hours(night, local(hour, 30)), hour
    for hour in (7, 8, 12, 21):
        assert not in_quiet_hours(night, local(hour)), hour
    assert in_quiet_hours(night, local(22, 0)) and not in_quiet_hours(night, local(7, 0))
    # the end: the next 07:00 of Tunisian time, given in UTC
    assert quiet_hours_end(night, local(23, 30)) == local(7, 0, day=6)
    assert quiet_hours_end(night, local(2, 0)) == local(7, 0)
    assert quiet_hours_end(night, local(23, 30)).tzinfo is UTC
    assert quiet_hours_end(night, local(23, 30)).hour == 6  # UTC+1


def test_quiet_hours_inside_a_day():
    nap = QuietHours(13, 16)
    assert in_quiet_hours(nap, local(13)) and in_quiet_hours(nap, local(15, 59))
    assert not in_quiet_hours(nap, local(16)) and not in_quiet_hours(nap, local(12, 59))
    assert quiet_hours_end(nap, local(14)) == local(16)


# ---------- notify_user applies the choices ----------


async def test_a_default_buyer_gets_the_bell_and_a_whatsapp_job(session, signup):
    _, user = await account(session, signup)
    await tell(session, user, "order.confirmed")
    assert len(await bell(session, user, "order.confirmed")) == 1
    [job] = await jobs_of(session, user)
    assert job.payload == {
        "user_id": str(user.id),
        "kind": "order.confirmed",
        "group": "orders",
        "audience": "buyer",
        "channel": "whatsapp",
    }
    assert job.dispatched_at is None  # the dispatcher takes it


async def test_the_app_off_means_no_bell_row_but_the_other_channels_stay(session, signup):
    _, user = await account(session, signup)
    write_choices(user, {"orders": {"app": False}})
    await session.commit()
    await tell(session, user, "order.shipped")
    assert await bell(session, user) == []
    assert [j.payload["channel"] for j in await jobs_of(session, user)] == ["whatsapp"]
    # the other groups still ring the bell
    await tell(session, user, "message.new", {"conversation_id": "c"})
    assert len(await bell(session, user, "message.new")) == 1


async def test_a_dispute_always_rings_the_bell_even_with_hostile_stored_data(session, signup):
    _, user = await account(session, signup)
    user.preferences = {"notifications": {"groups": {"disputes": {"app": False}}}}
    await session.commit()
    for kind in ("claim.outcome", "claim.proposal", "appeal.decided", "sanction.imposed"):
        await tell(session, user, kind, {"claim_id": "c"})
    assert len(await bell(session, user)) == 4


async def test_whatsapp_off_sends_no_job(session, signup):
    _, user = await account(session, signup)
    write_choices(user, {"orders": {"whatsapp": False}})
    await session.commit()
    await tell(session, user, "order.delivered")
    assert len(await bell(session, user)) == 1
    assert await jobs_of(session, user) == []


async def test_everything_off_is_only_the_bell_for_a_dispute(session, signup):
    _, user = await account(session, signup, confirmed=True)
    write_choices(user, {"disputes": {"whatsapp": False, "email": False}})
    await session.commit()
    await tell(session, user, "claim.outcome", {"claim_id": "c"})
    assert len(await bell(session, user)) == 1
    assert await jobs_of(session, user) == []


async def test_email_goes_only_to_a_confirmed_address(session, signup):
    _, user = await account(session, signup)
    await tell(session, user, "claim.outcome", {"claim_id": "c"})  # disputes: e-mail on by default
    assert [j.payload["channel"] for j in await jobs_of(session, user)] == ["whatsapp"]
    user.email_verified_at = datetime.now(UTC)
    await session.commit()
    await tell(session, user, "claim.outcome", {"claim_id": "c"})
    channels = [j.payload["channel"] for j in await jobs_of(session, user)]
    assert channels == ["whatsapp", "whatsapp", "email"]


async def test_a_kind_outside_every_group_keeps_the_old_behaviour(session, signup):
    _, user = await account(session, signup, confirmed=True)
    await tell(session, user, "claim.turn_overdue", {"claim_id": "c"})
    assert len(await bell(session, user)) == 1
    assert await jobs_of(session, user) == []
    plan = await plan_for(session, user.id, "claim.turn_overdue")
    assert (plan.app, plan.external, plan.run_after, plan.group) == (True, (), None, None)
    # an unknown kind too, and nobody
    await tell(session, user, "something.new", {})
    assert len(await bell(session, user)) == 2
    await notify_user(session, None, "order.confirmed", {})
    await session.commit()
    assert await jobs_of(session) == []


async def test_a_kind_for_a_missing_account_stays_what_it_was(session):
    plan = await plan_for(session, uuid.uuid4(), "order.confirmed")
    assert (plan.app, plan.external) == (True, ())


async def test_a_closed_account_is_not_written_to_outside(session, signup):
    _, user = await account(session, signup, confirmed=True)
    user.status = "deleted"
    await session.commit()
    plan = await plan_for(session, user.id, "claim.outcome")
    assert plan.external == () and plan.app is True


async def test_the_group_comes_from_the_kind_and_the_audience(session, signup, verified_stores):
    _, buyer = await account(session, signup)
    _, owner = await account(session, signup, STORE_OWNER)
    await verified_stores.add(owner.id)
    assert (await plan_for(session, buyer.id, "order.not_picked_up")).group.code == "orders"
    assert (await plan_for(session, owner.id, "order.not_picked_up")).group.code == "returns"
    assert (await plan_for(session, owner.id, "order.placed")).group.code == "orders"
    assert (await plan_for(session, owner.id, "rating.new")).group.code == "reviews"
    assert (await plan_for(session, owner.id, "product.comment")).group.code == "questions"
    # a kind of the other audience (a store that also buys) still finds its group
    assert (await plan_for(session, owner.id, "order.confirmed")).group.code == "orders"
    assert (await plan_for(session, owner.id, "product.back_in_stock")).group.code == "stock"


async def test_a_store_switches_its_returns_off(session, signup, verified_stores):
    _, owner = await account(session, signup, STORE_OWNER)
    await verified_stores.add(owner.id)
    write_choices(owner, {"returns": {"app": False, "whatsapp": False}})
    await session.commit()
    await tell(session, owner, "order.contested")
    assert await bell(session, owner) == [] and await jobs_of(session, owner) == []
    await tell(session, owner, "order.placed")  # orders: untouched
    assert len(await bell(session, owner)) == 1
    assert [j.payload["audience"] for j in await jobs_of(session, owner)] == ["store"]


async def test_the_sign_in_alert_is_a_fixed_kind_without_a_group(session, signup):
    _, user = await account(session, signup, confirmed=True)
    await tell(session, user, "account.new_sign_in", {"device": {"browser": "Chrome"}})
    assert len(await bell(session, user)) == 1
    [job] = await jobs_of(session, user)
    assert (job.payload["channel"], job.payload["group"]) == ("whatsapp", None)  # no e-mail
    # no group to switch off: her choices do not touch it
    write_choices(user, {"orders": {"whatsapp": False}, "msgs": {"app": False}})
    plan = await plan_for(session, user.id, "account.new_sign_in")
    assert plan.group is None and plan.external == ("whatsapp",)


async def test_a_kind_with_its_own_sender_is_not_sent_twice(session, signup):
    """claim.approved is told outside the app by services/notifications.py (the WhatsApp template);
    the generic notices skip it, the bell stays."""
    _, user = await account(session, signup, confirmed=True)
    await tell(session, user, "claim.approved", {"claim_id": "c"})
    assert len(await bell(session, user)) == 1
    assert await jobs_of(session, user) == []
    plan = await plan_for(session, user.id, "claim.approved", own_sender=True)
    assert plan.external == ("whatsapp", "email")


# ---------- quiet hours hold WhatsApp and e-mail, never the bell ----------


async def test_inside_quiet_hours_the_outside_messages_wait(session, signup):
    _, user = await account(session, signup, confirmed=True)
    write_choices(user, quiet=QuietHours(22, 7), set_quiet=True)
    await session.commit()
    at = local(23, 30)
    plan = await plan_for(session, user.id, "claim.outcome", now=at)
    assert plan.app is True and plan.external == ("whatsapp", "email")
    assert plan.run_after == local(7, 0, day=6)
    plan = await plan_for(session, user.id, "claim.outcome", now=local(12))
    assert plan.run_after is None


async def test_notify_user_in_quiet_hours_rings_now_and_sends_later(session, signup):
    _, user = await account(session, signup, confirmed=True)
    quiet = around_now()
    write_choices(user, quiet=quiet, set_quiet=True)
    await session.commit()
    await tell(session, user, "claim.outcome", {"claim_id": "c"})
    assert len(await bell(session, user)) == 1  # the bell does not wait
    held = await jobs_of(session, user)
    assert sorted(j.payload["channel"] for j in held) == ["email", "whatsapp"]
    for job in held:
        wait = datetime.fromisoformat(job.payload["run_after"]) - datetime.now(UTC)
        assert timedelta(0) < wait <= timedelta(hours=2)  # the end of a two-hour window


async def test_outside_quiet_hours_nothing_waits(session, signup):
    _, user = await account(session, signup)
    hour = datetime.now(TUNIS).hour
    write_choices(user, quiet=QuietHours((hour + 2) % 24, (hour + 4) % 24), set_quiet=True)
    await session.commit()
    await tell(session, user, "order.confirmed")
    [job] = await jobs_of(session, user)
    assert "run_after" not in job.payload


async def test_the_dispatcher_holds_a_job_until_its_run_after(session):
    now = datetime.now(UTC)
    payload = {"user_id": str(uuid.uuid4()), "kind": "order.confirmed", "channel": "whatsapp"}
    held = OutboxJob(
        job_type=JOB_TYPE, payload={**payload, "run_after": (now + timedelta(hours=1)).isoformat()}
    )
    due = OutboxJob(
        job_type=JOB_TYPE,
        payload={**payload, "run_after": (now - timedelta(minutes=1)).isoformat()},
    )
    now_job = OutboxJob(job_type=JOB_TYPE, payload=payload)
    session.add_all([held, due, now_job])
    await session.commit()
    sent: list[tuple[str, dict]] = []

    async def enqueue(function, _job_id, **kwargs):
        sent.append((function, kwargs))

    assert await outbox.dispatch(session, enqueue) == 2
    assert {f for f, _ in sent} == {"deliver_notification_job"}
    assert all(k["channel"] == "whatsapp" and k["group"] is None for _, k in sent)
    await session.refresh(held)
    assert held.dispatched_at is None  # still waiting in the table
    held.payload = {**held.payload, "run_after": (now - timedelta(seconds=1)).isoformat()}
    await session.commit()
    assert await outbox.dispatch(session, enqueue) == 1
    await session.refresh(held)
    assert held.dispatched_at is not None


# ---------- the sender asks again when it runs ----------


class Fakes:
    def __init__(self, sms, mail):
        self.sms, self.mail = sms, mail
        self.notifier = Notifier(sms, None)


@pytest.fixture
def fakes(sms, mail):
    return Fakes(sms, mail)


async def run(session, fakes, user, kind, channel, now=None):
    return await deliver(
        session,
        fakes.notifier,
        fakes.mail,
        get_crypto(),
        get_settings(),
        user_id=user.id,
        kind=kind,
        channel=channel,
        now=now,
    )


async def test_whatsapp_goes_to_her_own_number_in_her_language(session, signup, fakes):
    _, user = await account(session, signup, language="fr")
    fakes.sms.sent.clear()  # the sign-up code
    result = await run(session, fakes, user, "order.shipped", "whatsapp")
    assert result == "sent:sms"  # no WhatsApp configured in tests: the SMS fallback
    [(phone, text)] = fakes.sms.sent
    assert phone == "+21622510101"
    assert text == "TrustLinkTN : Une de vos commandes a changé d'étape."
    # no names, no amounts, no payload, no label
    assert "arnaque" not in text.lower() and "order" not in text.lower()


async def test_the_sentence_follows_her_language(session, signup, fakes):
    _, ar = await account(session, signup, language="ar")
    _, en = await account(session, signup, OTHER, language="en")
    fakes.sms.sent.clear()  # the sign-up codes
    await run(session, fakes, ar, "message.new", "whatsapp")
    await run(session, fakes, en, "message.new", "whatsapp")
    (_, arabic), (_, english) = fakes.sms.sent
    assert arabic == "TrustLinkTN: لديك رسالة جديدة."
    assert english == "TrustLinkTN: You have a new message."


async def test_without_the_sms_fallback_a_refused_whatsapp_is_not_sent(session, signup, fakes):
    _, user = await account(session, signup)
    fakes.sms.sent.clear()  # the sign-up code
    session.add(Setting(key="notification_sms_fallback", value=False))
    await session.commit()
    assert await run(session, fakes, user, "order.shipped", "whatsapp") == "not_sent"
    assert fakes.sms.sent == []


async def test_whatsapp_uses_the_notification_template_when_it_is_configured(
    session, signup, sms, mail
):
    _, user = await account(session, signup, language="ar")
    sms.sent.clear()  # the sign-up code
    seen: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return httpx.Response(200, json={"messages": [{"id": "wamid.9"}]})

    wa = WhatsAppSender("token", "12345", "v23.0", transport=httpx.MockTransport(handler))
    fakes = Fakes(sms, mail)
    fakes.notifier = Notifier(sms, wa)
    assert await run(session, fakes, user, "message.new", "whatsapp") == "sent:whatsapp"
    [body] = seen
    assert body["to"] == "21622510101" and body["template"]["name"] == "notification"
    assert body["template"]["language"] == {"code": "ar"}
    assert body["template"]["components"][0]["parameters"] == [
        {"type": "text", "text": "لديك رسالة جديدة."}
    ]
    assert sms.sent == []  # WhatsApp worked: no SMS


async def test_email_goes_to_the_confirmed_address(session, signup, fakes):
    _, user = await account(session, signup, language="en", confirmed=True)
    fakes.sms.sent.clear()  # the sign-up code
    assert await run(session, fakes, user, "claim.outcome", "email") == "sent:email"
    [(to, subject, body)] = fakes.mail.sent
    assert to.endswith("@example.test")
    assert subject == "TrustLinkTN: A dispute that concerns you has moved."
    link = f"{get_settings().public_base_url.rstrip('/')}/en/notifications"
    assert "A dispute that concerns you has moved." in body and link in body
    assert "Settings > Notifications" in body


async def test_an_unconfirmed_address_gets_nothing(session, signup, fakes):
    _, user = await account(session, signup)
    fakes.sms.sent.clear()  # the sign-up code
    assert await run(session, fakes, user, "claim.outcome", "email") == "skipped"
    assert fakes.mail.sent == []


async def test_a_channel_switched_off_since_is_skipped(session, signup, fakes):
    _, user = await account(session, signup, confirmed=True)
    fakes.sms.sent.clear()  # the sign-up code
    write_choices(user, {"orders": {"whatsapp": False}, "disputes": {"email": False}})
    await session.commit()
    assert await run(session, fakes, user, "order.shipped", "whatsapp") == "skipped"
    assert await run(session, fakes, user, "claim.outcome", "email") == "skipped"
    assert fakes.sms.sent == [] and fakes.mail.sent == []


async def test_quiet_hours_that_began_since_hold_the_message_again(session, signup, fakes):
    _, user = await account(session, signup)
    fakes.sms.sent.clear()  # the sign-up code
    write_choices(user, quiet=QuietHours(22, 7), set_quiet=True)
    await session.commit()
    at = local(23, 0)
    assert await run(session, fakes, user, "order.shipped", "whatsapp", now=at) == "held"
    assert fakes.sms.sent == []
    [job] = await jobs_of(session, user)
    assert datetime.fromisoformat(job.payload["run_after"]) == local(7, 0, day=6)
    assert job.payload["channel"] == "whatsapp"
    # at the end of the quiet hours it goes
    assert (
        await run(session, fakes, user, "order.shipped", "whatsapp", now=local(7, 0, day=6))
        == "sent:sms"
    )
    assert len(fakes.sms.sent) == 1


async def test_a_closed_or_missing_account_is_skipped(session, signup, fakes):
    _, user = await account(session, signup)
    fakes.sms.sent.clear()  # the sign-up code
    user.status = "deleted"
    await session.commit()
    assert await run(session, fakes, user, "order.shipped", "whatsapp") == "skipped"
    ghost = User(id=uuid.uuid4())
    assert await run(session, fakes, ghost, "order.shipped", "whatsapp") == "skipped"


async def test_the_fixed_kind_has_its_own_sentence(session, signup, fakes):
    _, user = await account(session, signup, language="fr")
    fakes.sms.sent.clear()  # the sign-up code
    assert await run(session, fakes, user, "account.new_sign_in", "whatsapp") == "sent:sms"
    assert "Nouvelle connexion" in fakes.sms.sent[0][1]


def test_notice_texts_use_the_group_the_fixed_kind_or_the_generic_sentence():
    from app.services.preferences.delivery import Plan

    group = group_by_code("store", "returns")
    text, sms_text, subject, body = notice_texts(
        "order.contested", Plan(group=group), "fr", "http://app.test/"
    )
    assert text == "Un colis est revenu, ou n'a pas été récupéré."
    assert sms_text == f"TrustLinkTN : {text}" and subject == f"TrustLinkTN : {text}"
    assert body.startswith(text) and "http://app.test/notifications" in body
    ar = notice_texts("order.contested", Plan(group=group), "ar", "http://app.test")
    assert "http://app.test/ar/notifications" in ar[3]
    generic = notice_texts("some.kind", Plan(), "en", "http://app.test")[0]
    assert generic == "You have a new notification."
    unknown_language = notice_texts("some.kind", Plan(), "xx", "http://app.test")[0]
    assert unknown_language == "Vous avez une nouvelle notification."


# ---------- the claim notice (services/notifications.py) honours the choices ----------


@pytest.fixture
async def dispute(api, signup, session, sms):
    """A claim against the number of SELLER's account, approved."""
    mod, _ = await staff(signup, session, MOD)
    buyer_headers, buyer_id = await signup(BUYER)
    seller_headers, seller_id = await signup(SELLER)
    claim_id = await file(api, buyer_headers)
    await approve(api, mod, session, claim_id)
    seller = await session.get_one(User, uuid.UUID(seller_id))
    buyer = await session.get_one(User, uuid.UUID(buyer_id))
    sms.sent.clear()
    return type(
        "Dispute",
        (),
        {
            "claim_id": uuid.UUID(claim_id),
            "seller": seller,
            "seller_headers": seller_headers,
            "buyer": buyer,
        },
    )


async def claim_notice(session, sms, dispute) -> str:
    return await notify_claim_approved(session, Notifier(sms, None), get_crypto(), dispute.claim_id)


async def test_the_reported_account_gets_the_template_as_before(session, sms, dispute):
    assert await claim_notice(session, sms, dispute) == "sms"
    [(phone, text)] = sms.sent
    assert phone == "+21698765432" and "réclamation" in text


async def test_whatsapp_off_for_disputes_means_nothing_is_sent(api, session, sms, dispute):
    r = await put(api, dispute.seller_headers, groups={"disputes": {"whatsapp": False}})
    assert r.status_code == 200
    assert await claim_notice(session, sms, dispute) == "skipped"
    assert sms.sent == []
    # she still sees it in the app, which is always on
    assert len(await bell(session, dispute.seller, "claim.approved")) == 1


async def test_quiet_hours_hold_the_claim_notice_for_the_reported_account(
    api, session, sms, dispute
):
    quiet = around_now()
    r = await put(
        api,
        dispute.seller_headers,
        quiet_hours={"start": quiet.start, "end": quiet.end},
    )
    assert r.status_code == 200
    assert await claim_notice(session, sms, dispute) == "held"
    assert sms.sent == []
    held = [j for j in await jobs_of(session, dispute.seller, "claim.approved")]
    assert [j.payload["channel"] for j in held] == ["whatsapp"]  # the e-mail is not confirmed
    assert datetime.fromisoformat(held[0].payload["run_after"]) > datetime.now(UTC)


async def test_a_confirmed_email_gets_the_neutral_notice_too(session, sms, dispute):
    dispute.seller.email_verified_at = datetime.now(UTC)
    await session.commit()
    assert await claim_notice(session, sms, dispute) == "sms"
    channels = [j.payload["channel"] for j in await jobs_of(session, dispute.seller)]
    assert channels == ["email"]  # the template went by WhatsApp / SMS, the e-mail is a job


async def test_the_claimant_is_told_on_the_channels_she_left_on(session, sms, dispute):
    await claim_notice(session, sms, dispute)
    [job] = await jobs_of(session, dispute.buyer, "claim.approved")
    assert (job.payload["channel"], job.payload["group"]) == ("whatsapp", "disputes")


async def test_a_number_with_no_account_is_told_as_before(api, signup, session, sms):
    mod, _ = await staff(signup, session, MOD)
    buyer_headers, _ = await signup(BUYER)
    claim_id = await file(api, buyer_headers)  # SELLER has no account here
    await approve(api, mod, session, claim_id)
    sms.sent.clear()
    channel = await notify_claim_approved(
        session, Notifier(sms, None), get_crypto(), uuid.UUID(claim_id)
    )
    assert channel == "sms" and sms.sent[0][0] == "+21698765432"


# ---------- the OpenAPI contract of the new routes ----------

WHO = re.compile(r"^(Public|Signed-in|Admin only|Moderator or admin|The author|The uploader)")


def test_the_routes_are_documented():
    from fastapi.routing import APIRoute

    from app.api.v1 import preferences
    from app.main import app

    spec = app.openapi()
    routes = [r for r in preferences.router.routes if isinstance(r, APIRoute)]
    assert len(routes) == 8
    ids = set()
    for route in routes:
        method = next(iter(route.methods)).lower()
        op = spec["paths"][route.path][method]
        ids.add(op["operationId"])
        assert route.summary and route.summary != route.name.replace("_", " ").title()
        assert WHO.match(route.description or ""), f"{route.name}: who can call it"
        if route.status_code != 204:
            assert route.response_model is not None, route.name
    assert len(ids) == len(routes)
    schemas = spec["components"]["schemas"]
    assert not [n for n in schemas if n.startswith("app__")]
    assert {"NotificationSettingsOut", "NotificationSettingsIn", "SavedAddressOut"} <= set(schemas)
