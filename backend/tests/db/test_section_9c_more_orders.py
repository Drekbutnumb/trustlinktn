"""Section 9c, D4 to D6: the buyer's "Je ne serai pas là" (another day), the store cancelling a
confirmed order with a reason, and the store saying the buyer refused the parcel."""

import json
from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.core.tz import tunis_today
from app.models.commerce import Order, OrderEvent
from app.models.messaging import Conversation, ConversationMessage
from app.models.system import Setting
from tests.db.market_world import API, code
from tests.db.store_order_world import (
    STORE,
    M,
    World,
    act,
    fresh,
    listing,
    make_world,
    place,
    stock,
    told,
)

pytestmark = pytest.mark.integration

MINE = f"{API}/me/orders"


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    await session.merge(Setting(key="messages_per_minute", value=1000))  # its own test elsewhere
    await session.commit()
    return await make_world(session, signup, verified_stores)


async def events_of(session, order: Order) -> list[OrderEvent]:
    return list(
        await session.scalars(
            select(OrderEvent)
            .where(OrderEvent.order_id == order.id)
            .order_by(OrderEvent.created_at, OrderEvent.id)
            .execution_options(populate_existing=True)
        )
    )


async def messages_of(session, order: Order) -> list[ConversationMessage]:
    return list(
        await session.scalars(
            select(ConversationMessage)
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .where(Conversation.order_id == order.id)
            .order_by(ConversationMessage.created_at, ConversationMessage.id)
        )
    )


def another_day_url(order: Order) -> str:
    return f"{MINE}/{order.id}/another-day"


async def ask(api, w: World, order: Order, day, note=None, headers=None):
    body = {"day": day.isoformat(), **({"note": note} if note is not None else {})}
    return await api.post(another_day_url(order), json=body, headers=headers or w.buyer_headers)


# ---------- D4: "Je ne serai pas là" ----------


async def test_another_day_is_written_said_to_the_store_and_told(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    expected = order.expected_on
    day = tunis_today() + timedelta(days=3)
    r = await ask(api, w, order, day, "Après 18h, s'il vous plaît")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["day"] == day.isoformat() and body["conversation_id"]
    assert body["order"]["id"] == str(order.id) and body["order"]["status"] == "confirmed"

    # an event with the day and her words, the state untouched, the expected day not moved
    event = (await events_of(session, order))[-1]
    assert event.status == "confirmed" and event.actor_user_id == w.buyer_id
    kind, _, payload = event.note.partition(": ")
    assert kind == "another_day"
    assert json.loads(payload) == {"day": day.isoformat(), "note": "Après 18h, s'il vous plaît"}
    order = await fresh(session, order)
    assert order.status == "confirmed" and order.expected_on == expected

    # a message from her in the order's conversation, opened for it
    [message] = await messages_of(session, order)
    assert message.side == "buyer" and message.author_user_id == w.buyer_id
    assert "Je ne serai pas là" in message.body and f"{day:%d/%m/%Y}" in message.body
    assert "Après 18h, s'il vous plaît" in message.body
    assert str(message.conversation_id) == body["conversation_id"]

    # the store is told (a code and ids, no words), and the new message too
    assert await told(session, w.shop.user_id, "order.another_day") == [
        {"order_id": str(order.id), "day": day.isoformat()}
    ]
    assert len(await told(session, w.shop.user_id, "message.new")) == 1
    # the store reads it on the order's steps, not the buyer (her history carries no notes)
    detail = (await api.get(f"{STORE}/{order.id}", headers=w.shop.headers)).json()
    assert any((s["note"] or "").startswith("another_day") for s in detail["steps"])
    mine = (await api.get(f"{MINE}/{order.id}", headers=w.buyer_headers)).json()
    assert all(h["note"] is None for h in mine["history"])


async def test_another_day_without_a_note_and_again_in_the_same_conversation(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))  # a shipped order works too
    day = tunis_today() + timedelta(days=1)
    first = await ask(api, w, order, day)
    assert first.status_code == 200, first.text
    [event] = [e for e in await events_of(session, order) if e.note and "another_day" in e.note]
    assert json.loads(event.note.partition(": ")[2]) == {"day": day.isoformat(), "note": None}
    second = await ask(api, w, order, tunis_today() + timedelta(days=2), "Plutôt samedi")
    assert second.status_code == 200, second.text
    assert second.json()["conversation_id"] == first.json()["conversation_id"]
    assert len(await messages_of(session, order)) == 2
    count = await session.scalar(
        select(func.count()).select_from(Conversation).where(Conversation.order_id == order.id)
    )
    assert count == 1
    # the store hears of each (only the first message.new: nothing was read in between)
    assert len(await told(session, w.shop.user_id, "order.another_day")) == 2


async def test_only_a_confirmed_or_shipped_order_can_ask_for_another_day(api, session, world):
    w = world
    day = tunis_today() + timedelta(days=1)
    for steps in (
        (),
        ("confirmed", "cancelled"),
        ("confirmed", "shipped", "delivered"),
        ("confirmed", "shipped", "returned"),
    ):
        order = await place(session, w, steps=steps)
        r = await ask(api, w, order, day)
        assert r.status_code == 409, steps
        assert code(r) == "order_state_invalid"
        assert r.json()["error"]["status"] == (steps[-1] if steps else "pending_confirmation")
        assert await messages_of(session, order) == []
        assert not [e for e in await events_of(session, order) if "another_day" in (e.note or "")]


async def test_the_day_is_today_at_the_earliest_and_a_setting_at_the_latest(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    today = tunis_today()
    bad = await ask(api, w, order, today - timedelta(days=1))
    assert bad.status_code == 422 and code(bad) == "day_invalid"
    assert (await ask(api, w, order, today)).status_code == 200  # today is allowed
    assert (await ask(api, w, order, today + timedelta(days=7))).status_code == 200
    far = await ask(api, w, order, today + timedelta(days=8))
    assert far.status_code == 422 and code(far) == "day_too_far"
    await session.merge(Setting(key="order_another_day_max_days", value=2))
    await session.commit()
    assert (await ask(api, w, order, today + timedelta(days=2))).status_code == 200
    far = await ask(api, w, order, today + timedelta(days=3))
    assert far.status_code == 422 and code(far) == "day_too_far"
    garbage = await api.post(
        another_day_url(order), json={"day": "tomorrow-ish"}, headers=w.buyer_headers
    )
    assert garbage.status_code == 422


async def test_the_note_follows_the_message_rules(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    day = tunis_today() + timedelta(days=1)
    # a label word is refused: nothing is written
    bad = await ask(api, w, order, day, "Ce vendeur est un arnaqueur")
    assert bad.status_code == 422 and code(bad) == "accusation_not_allowed"
    assert await messages_of(session, order) == []
    assert len(await events_of(session, order)) == 2  # placed, confirmed
    # a phone number is masked in the message and on the order, never kept in clear
    masked = await ask(api, w, order, day, "Appelez le 55 123 456 avant de passer")
    assert masked.status_code == 200, masked.text
    [message] = await messages_of(session, order)
    assert "55 123 456" not in message.body and message.masked is True
    event = (await events_of(session, order))[-1]
    assert "55 123 456" not in event.note and "55123456" not in event.note
    # too long
    await session.merge(Setting(key="order_another_day_note_max_chars", value=20))
    await session.commit()
    long = await ask(api, w, order, day, "x" * 21)
    assert long.status_code == 422 and code(long) == "note_too_long"
    assert (await ask(api, w, order, day, "y" * 20)).status_code == 200


async def test_only_the_buyer_of_the_order_asks_for_another_day(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    day = tunis_today() + timedelta(days=1)
    assert (
        await api.post(another_day_url(order), json={"day": day.isoformat()})
    ).status_code == 401
    for headers in (w.shop.headers,):  # the store is not the buyer of its own order
        r = await ask(api, w, order, day, headers=headers)
        assert r.status_code == 404 and code(r) == "not_found"
    assert await messages_of(session, order) == []


async def test_a_conversation_that_is_closed_refuses_the_message_and_the_event(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    day = tunis_today() + timedelta(days=1)
    assert (await ask(api, w, order, day)).status_code == 200
    conversation = await session.scalar(
        select(Conversation).where(Conversation.order_id == order.id)
    )
    conversation.closed_at = conversation.created_at
    await session.commit()
    before = len(await events_of(session, order))
    r = await ask(api, w, order, day)
    assert r.status_code == 409 and code(r) == "conversation_closed"
    assert len(await events_of(session, order)) == before  # nothing half done


# ---------- D5: the store cancels a confirmed order ----------


async def test_the_store_cancels_a_confirmed_order_with_a_reason(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    assert await stock(session, w.product, M) == 29  # taken at ordering
    r = await act(api, w, order, "cancel", {"reason": "out_of_stock"})
    item = r.json()
    assert item["status"] == "cancelled" and item["actions"] == []
    assert await stock(session, w.product, M) == 30  # back on sale
    order = await fresh(session, order)
    assert order.cancelled_at is not None and order.closed_at is not None
    event = (await events_of(session, order))[-1]
    assert event.status == "cancelled" and event.actor_user_id == w.shop.user_id
    assert event.note == "cancelled by the store: out_of_stock"
    assert await told(session, w.buyer_id, "order.cancelled_by_store") == [
        {"order_id": str(order.id), "reason": "out_of_stock"}
    ]
    assert await told(session, w.shop.user_id, "order.cancelled") == []  # that is the buyer's own
    mine = (await api.get(f"{MINE}/{order.id}", headers=w.buyer_headers)).json()
    assert mine["status"] == "cancelled"
    assert [h["status"] for h in mine["history"]][-1] == "cancelled"
    # twice is a state error: the order is closed
    again = await act(api, w, order, "cancel", {"reason": "other"}, ok=False)
    assert again.status_code == 409 and code(again) == "order_state_invalid"


async def test_the_reason_is_a_code_of_a_setting(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    for bad in ("", "x"):  # too short for a code: the form is refused
        r = await act(api, w, order, "cancel", {"reason": bad}, ok=False)
        assert r.status_code == 422, bad
    r = await act(api, w, order, "cancel", {"reason": "not_a_reason"}, ok=False)
    assert r.status_code == 422 and code(r) == "reason_invalid"
    assert (await fresh(session, order)).status == "confirmed"
    await session.merge(Setting(key="order_store_cancel_reasons", value=["price_error"]))
    await session.commit()
    r = await act(api, w, order, "cancel", {"reason": "out_of_stock"}, ok=False)
    assert code(r) == "reason_invalid"
    done = await act(api, w, order, "cancel", {"reason": "PRICE_ERROR"})  # case does not matter
    assert done.json()["status"] == "cancelled"


async def test_only_a_confirmed_order_can_be_cancelled_by_the_store(api, session, world):
    w = world
    for steps in (
        (),
        ("confirmed", "shipped"),
        ("confirmed", "shipped", "delivered"),
        ("confirmed", "cancelled"),
    ):
        order = await place(session, w, steps=steps)
        r = await act(api, w, order, "cancel", {"reason": "other"}, ok=False)
        assert r.status_code == 409, steps
        assert code(r) == "order_state_invalid"
        assert r.json()["error"]["status"] == (steps[-1] if steps else "pending_confirmation")
    pickup = await place(session, w, mode="pickup", steps=("confirmed",))  # a pickup too
    assert (await act(api, w, pickup, "cancel", {"reason": "buyer_asked"})).json()["status"] == (
        "cancelled"
    )


async def test_an_order_of_another_store_or_a_buyer_cannot_be_cancelled(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed",))
    r = await api.post(
        f"{STORE}/{order.id}/cancel", json={"reason": "other"}, headers=w.buyer_headers
    )
    assert r.status_code in (403, 404)
    assert (
        await api.post(f"{STORE}/{order.id}/cancel", json={"reason": "other"})
    ).status_code == 401
    assert (await fresh(session, order)).status == "confirmed"


async def test_the_actions_of_the_list_say_cancel_then_refused(api, session, world):
    w = world
    confirmed = await place(session, w, steps=("confirmed",))
    rows = {i["id"]: i for i in (await listing(api, w))["items"]}
    assert rows[str(confirmed.id)]["actions"] == ["ship", "cancel"]
    await act(api, w, confirmed, "ship")
    rows = {i["id"]: i for i in (await listing(api, w))["items"]}
    assert rows[str(confirmed.id)]["actions"] == ["delivered", "returned", "refused"]


# ---------- D6: "Refusé par l'acheteur" ----------


async def test_a_shipped_order_the_buyer_refused_is_refused(api, session, world):
    w = world
    order = await place(session, w, steps=("confirmed", "shipped"))
    assert await stock(session, w.product, M) == 29
    r = await act(api, w, order, "refused", {"note": "reason: wrong_address"})
    item = r.json()
    assert item["status"] == "refused" and item["actions"] == []
    assert await stock(session, w.product, M) == 30  # back on sale, as for a return
    order = await fresh(session, order)
    assert order.closed_at is not None and order.access_until is not None
    event = (await events_of(session, order))[-1]
    assert event.status == "refused" and event.note == "reason: wrong_address"
    assert await told(session, w.buyer_id, "order.refused") == [{"order_id": str(order.id)}]
    # the buyer may contest it, as any miss
    mine = (await api.get(f"{MINE}/{order.id}", headers=w.buyer_headers)).json()
    assert mine["status"] == "refused" and mine["can_contest"] is True
    contest = await api.post(
        f"{MINE}/{order.id}/contest",
        json={"reason": "Je n'étais pas au courant d'une livraison ce jour-là"},
        headers=w.buyer_headers,
    )
    assert contest.status_code == 200, contest.text


async def test_refused_counts_with_the_returns_in_the_analysis(api, session, world):
    w = world
    sent = await place(session, w, steps=("confirmed", "shipped"))
    back = await place(session, w, steps=("confirmed", "shipped"))
    await place(session, w, steps=("confirmed", "shipped", "delivered"))
    await act(api, w, sent, "refused")  # no note: "refused at the door"
    await act(api, w, back, "returned", {"note": "reason: unreachable"})
    r = await api.get(f"{API}/me/store/analysis", headers=w.shop.headers)
    assert r.status_code == 200, r.text
    losses = r.json()["losses"]
    assert losses["sent"] == 3 and losses["returned"] == 2
    assert {x["code"]: x["n"] for x in losses["reasons"]} == {
        "refused_at_door": 1,
        "unreachable": 1,
    }


async def test_only_a_shipped_order_can_be_refused(api, session, world):
    w = world
    for steps in (
        (),
        ("confirmed",),
        ("confirmed", "shipped", "delivered"),
        ("confirmed", "shipped", "returned"),
    ):
        order = await place(session, w, steps=steps)
        r = await act(api, w, order, "refused", ok=False)
        assert r.status_code == 409, steps
        assert code(r) == "order_state_invalid"
        assert r.json()["error"]["status"] == (steps[-1] if steps else "pending_confirmation")
    other = await place(session, w, steps=("confirmed", "shipped"))
    r = await api.post(f"{STORE}/{other.id}/refused", json={}, headers=w.buyer_headers)
    assert r.status_code in (403, 404)
    assert (await fresh(session, other)).status == "shipped"
