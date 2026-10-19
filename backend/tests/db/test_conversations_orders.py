import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.commerce import Order, OrderContactView
from app.models.messaging import Conversation
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services import order_jobs
from app.services.conversations.closing import close_conversations
from app.services.conversations.reply_time import reply_hours, waits
from app.services.conversations.service import ConversationService
from app.services.identity.service import IdentityService
from app.workers.main import order_timers
from tests.db.conversations_world import (
    API,
    code,
    make_talk,
    open_conversation,
    order_of,
    read_conversation,
    say,
    set_settings,
)
from tests.db.market_world import buyer, open_store
from tests.db.orders_world import unlock

pytestmark = pytest.mark.integration
DAY = timedelta(days=1)


@pytest.fixture
async def talk(session, signup, verified_stores):
    return await make_talk(session, signup, verified_stores)


async def user(session, user_id) -> User:
    return await session.get_one(User, user_id)


async def received(session, order: Order, ago: timedelta) -> None:
    await session.execute(
        update(Order).where(Order.id == order.id).values(buyer_received_at=datetime.now(UTC) - ago)
    )
    await session.commit()
    await session.refresh(order)


async def test_the_buyer_and_the_store_open_the_same_order_conversation(
    api, session, signup, talk, verified_stores
):
    order = await order_of(session, talk, "confirmed")
    mine = await open_conversation(api, talk.headers, order_id=str(order.id))
    assert mine["kind"] == "order" and mine["side"] == "buyer"
    assert mine["other"]["kind"] == "store" and mine["other"]["name"] == "Chic Store"
    assert mine["order"]["reference"] == order.reference and mine["product"] is None
    assert mine["can_write"] is True and mine["closed"] is False and mine["closes_at"] is None
    assert mine["store_facts"] is not None and mine["buyer_record"] is None

    theirs = await open_conversation(api, talk.shop.headers, expect=200, order_id=str(order.id))
    assert theirs["id"] == mine["id"] and theirs["side"] == "store"
    amira = await user(session, talk.user_id)
    assert theirs["other"] == {
        "kind": "buyer",
        "name": amira.nickname,
        "profile_id": None,
        "slug": None,
        "verification_kind": None,
    }
    assert theirs["store_facts"] is None and theirs["ready_replies"] is not None
    assert await session.scalar(select(func.count()).select_from(Conversation)) == 1

    other_order = await order_of(session, talk)
    first = await open_conversation(api, talk.shop.headers, order_id=str(other_order.id))
    again = await open_conversation(api, talk.headers, expect=200, order_id=str(other_order.id))
    assert first["id"] == again["id"] and first["side"] == "store" and again["side"] == "buyer"
    third = await order_of(session, talk)
    started = await open_conversation(
        api, talk.headers, order_id=str(third.id), body="Je serai absente mardi."
    )
    stream = await read_conversation(api, talk.shop.headers, started["id"])
    assert [i["body"] for i in stream["items"] if i["type"] == "message"] == [
        "Je serai absente mardi."
    ]


async def test_only_the_buyer_and_the_store_of_the_order_can_open_it(
    api, session, signup, talk, verified_stores
):
    order = await order_of(session, talk)
    stranger, _ = await buyer(session, signup)
    mode = await open_store(session, signup, verified_stores, name="Mode Sfax")
    for headers in (stranger, mode.headers):
        r = await api.post(
            f"{API}/me/conversations", json={"order_id": str(order.id)}, headers=headers
        )
        assert r.status_code == 404 and code(r) == "not_found"
    r = await api.post(
        f"{API}/me/conversations", json={"order_id": str(uuid.uuid4())}, headers=talk.headers
    )
    assert r.status_code == 404
    assert await session.scalar(select(func.count()).select_from(Conversation)) == 0


async def test_the_store_side_needs_its_verified_store(api, session, talk):
    order = await order_of(session, talk)
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == talk.shop.profile.id)
        .values(ended_at=func.now())
    )
    await session.commit()
    r = await api.post(
        f"{API}/me/conversations", json={"order_id": str(order.id)}, headers=talk.shop.headers
    )
    assert r.status_code == 403 and code(r) == "store_not_verified"
    await open_conversation(api, talk.headers, order_id=str(order.id))


async def test_an_order_book_order_has_a_conversation_when_its_buyer_has_an_account(
    api, session, talk
):
    amira = await user(session, talk.user_id)
    book = Order(
        reference="ORD-BOOK01",
        store_profile_id=talk.shop.profile.id,
        seller_user_id=talk.shop.user_id,
        buyer_identifier_id=amira.phone_identifier_id,
        items=[
            {"name": "Sac cuir", "size": None, "color": "noir", "qty": 2, "unit_price": "45.000"}
        ],
        total=90,
        confirm_token="tok-book-conv",
        source="book",
    )
    session.add(book)
    await session.commit()
    c = await open_conversation(api, talk.shop.headers, order_id=str(book.id))
    row = await session.get(Conversation, uuid.UUID(c["id"]))
    assert row.buyer_user_id == talk.user_id and c["order"]["lines"][0]["name"] == "Sac cuir"
    assert c["order"]["lines"][0]["quantity"] == 2 and c["order"]["subtotal"] is None
    assert c["about"]["order"]["lines_summary"] == {
        "first_name": "Sac cuir",
        "count": 1,
        "photo": None,
    }
    assert c["buyer_record"] is None
    again = await open_conversation(api, talk.headers, expect=200, order_id=str(book.id))
    assert again["id"] == c["id"]
    ident, _ = await IdentityService(session, get_crypto()).add("phone", "+21620999999")
    nobody = Order(
        reference="ORD-BOOK02",
        store_profile_id=talk.shop.profile.id,
        seller_user_id=talk.shop.user_id,
        buyer_identifier_id=ident.id,
        items=[{"name": "Sac", "qty": 1, "unit_price": "45.000"}],
        total=45,
        confirm_token="tok-book-conv-2",
        source="book",
    )
    session.add(nobody)
    await session.commit()
    r = await api.post(
        f"{API}/me/conversations", json={"order_id": str(nobody.id)}, headers=talk.shop.headers
    )
    assert r.status_code == 409 and code(r) == "buyer_without_account"


async def test_a_conversation_closes_after_the_order_is_finished_and_stays_readable(
    api, session, talk
):
    order = await order_of(session, talk, "confirmed", "shipped", "delivered")
    c = await open_conversation(api, talk.headers, order_id=str(order.id), body="Bien reçu")
    assert c["closes_at"] is None and c["can_write"] is True
    await received(session, order, 3 * DAY)
    c = await read_conversation(api, talk.headers, c["id"])
    head = c["conversation"]
    closes = datetime.fromisoformat(head["closes_at"])
    assert abs(closes - (datetime.now(UTC) - 3 * DAY + 7 * DAY)) < timedelta(minutes=1)
    assert head["closed"] is False and head["can_write"] is True
    await say(api, talk.shop.headers, head["id"], "Merci à vous")

    await received(session, order, 8 * DAY)
    stream = await read_conversation(api, talk.headers, head["id"])
    assert stream["conversation"]["closed"] is True and stream["conversation"]["can_write"] is False
    assert len(stream["items"]) >= 3
    assert (await read_conversation(api, talk.shop.headers, head["id"]))["conversation"]["closed"]
    for headers in (talk.headers, talk.shop.headers):
        r = await say(api, headers, head["id"], "Encore un mot", expect=409)
        assert code(r) == "conversation_closed"
    row = (await api.get(f"{API}/me/conversations", headers=talk.headers)).json()["items"][0]
    assert row["closed"] is True and row["closes_at"] is not None
    gone = await order_of(session, talk, "confirmed", "shipped", "delivered")
    await received(session, gone, 9 * DAY)
    r = await api.post(
        f"{API}/me/conversations",
        json={"order_id": str(gone.id), "body": "Bonjour"},
        headers=talk.headers,
    )
    assert r.status_code == 409 and code(r) == "conversation_closed"
    assert (
        await session.scalar(
            select(func.count()).select_from(Conversation).where(Conversation.order_id == gone.id)
        )
        == 0
    )


async def test_the_closing_days_are_a_setting_and_a_question_never_closes(api, session, talk):
    order = await order_of(session, talk, "confirmed", "shipped", "delivered")
    await received(session, order, 8 * DAY)
    await set_settings(session, conversation_close_days=30)
    c = await open_conversation(api, talk.headers, order_id=str(order.id), body="Un mot")
    assert c["closed"] is False and c["can_write"] is True
    q = await open_conversation(api, talk.headers, product_id=str(talk.product.id), body="Salut")
    assert q["closes_at"] is None
    await session.execute(update(Conversation).values(created_at=datetime.now(UTC) - 400 * DAY))
    await session.commit()
    assert await close_conversations(session, datetime.now(UTC) + 3000 * DAY) == 1
    q_row = await session.get(Conversation, uuid.UUID(q["id"]))
    assert q_row.closes_at is None and q_row.closed_at is None
    await say(api, talk.headers, q["id"], "Toujours là ?")


async def test_the_timer_stamps_and_closes_and_runs_twice_without_harm(session, talk):
    order = await order_of(session, talk, "confirmed", "shipped", "delivered")
    book = Order(
        reference="ORD-BOOK03",
        store_profile_id=talk.shop.profile.id,
        seller_user_id=talk.shop.user_id,
        buyer_identifier_id=(await user(session, talk.user_id)).phone_identifier_id,
        buyer_user_id=talk.user_id,
        items=[],
        total=10,
        confirm_token="tok-book-conv-3",
        source="book",
        status="delivered",
        delivered_at=datetime.now(UTC) - 20 * DAY,
        buyer_received_at=datetime.now(UTC) - 10 * DAY,
    )
    session.add(book)
    await session.commit()
    amira, chic = await user(session, talk.user_id), await user(session, talk.shop.user_id)
    svc = ConversationService(session, None)
    going, _ = await svc.open(amira, order_id=order.id)
    old, _ = await svc.open(chic, order_id=book.id)
    to_cancel = await order_of(session, talk)
    cancelled, _ = await svc.open(amira, order_id=to_cancel.id)
    await session.execute(
        update(Order)
        .where(Order.id == to_cancel.id)
        .values(status="cancelled", closed_at=datetime.now(UTC) - 2 * DAY)
    )
    await session.commit()
    assert going.closes_at is None
    assert old.closes_at is not None and old.closed_at is None
    assert cancelled.closes_at is None

    assert await close_conversations(session) == 2
    await session.refresh(old), await session.refresh(cancelled)
    assert old.closed_at is not None and cancelled.closed_at is None
    assert abs(cancelled.closes_at - (datetime.now(UTC) + 5 * DAY)) < timedelta(minutes=1)
    assert await close_conversations(session) == 0
    await received(session, order, 1 * DAY)
    assert await close_conversations(session) == 1
    await session.refresh(going)
    assert going.closes_at is not None and going.closed_at is None
    assert await close_conversations(session, datetime.now(UTC) + 7 * DAY) == 2
    await session.refresh(going), await session.refresh(cancelled)
    assert going.closed_at is not None and cancelled.closed_at is not None


async def test_the_order_timers_include_the_closing_step(session, talk):
    order = await order_of(session, talk, "confirmed", "shipped", "delivered")
    amira = await user(session, talk.user_id)
    await ConversationService(session, None).open(amira, order_id=order.id)
    await received(session, order, 9 * DAY)
    done = await order_jobs.run_order_timers(session)
    await session.commit()
    assert done["conversations"] == 1 and set(done) >= {"cancelled", "received", "conversations"}
    assert await order_timers({"session_factory": lambda: _same(session)}) == 0


class _same:
    def __init__(self, session):
        self.session = session

    async def __aenter__(self):
        return self.session

    async def __aexit__(self, *exc):
        return False


async def views(session, order: Order) -> list[tuple[str, uuid.UUID]]:
    rows = await session.scalars(
        select(OrderContactView)
        .where(OrderContactView.order_id == order.id)
        .order_by(OrderContactView.id)
    )
    return [(v.field, v.viewer_user_id) for v in rows]


async def test_the_store_reads_the_buyers_record_only_inside_a_confirmed_order_and_it_is_logged(
    api, session, talk
):
    await unlock(session, talk.user_id, talk.shop)
    placed = await order_of(session, talk)
    c = await open_conversation(api, talk.headers, order_id=str(placed.id))
    for headers in (talk.shop.headers, talk.headers):
        head = (await read_conversation(api, headers, c["id"]))["conversation"]
        assert head["buyer_record"] is None
    assert await views(session, placed) == []

    confirmed = await order_of(session, talk, "confirmed")
    c = await open_conversation(api, talk.shop.headers, order_id=str(confirmed.id))
    record = c["buyer_record"]
    assert record == {
        "orders_received": 1,
        "orders_returned": 0,
        "not_picked_up": 0,
        "went_well": 0,
        "contested": 0,
    }
    assert await views(session, confirmed) == [("record", talk.shop.user_id)]
    again = await read_conversation(api, talk.shop.headers, c["id"])
    assert again["conversation"]["buyer_record"] == record
    assert len(await views(session, confirmed)) == 1
    seen = await api.get(f"{API}/me/orders/{confirmed.id}", headers=talk.headers)
    assert [v["field"] for v in seen.json()["contact_views"]] == ["record"]
    assert (await read_conversation(api, talk.headers, c["id"]))["conversation"][
        "buyer_record"
    ] is None
    await set_settings(session, conversation_record_log_minutes=0)
    await read_conversation(api, talk.shop.headers, c["id"])
    await read_conversation(api, talk.shop.headers, c["id"])
    assert len(await views(session, confirmed)) == 3


async def test_the_record_closes_with_the_orders_data(api, session, talk):
    order = await order_of(session, talk, "confirmed", "shipped", "delivered")
    c = await open_conversation(api, talk.shop.headers, order_id=str(order.id))
    assert c["buyer_record"] is not None
    await session.execute(
        update(Order).where(Order.id == order.id).values(access_until=datetime.now(UTC) - DAY)
    )
    await session.commit()
    head = (await read_conversation(api, talk.shop.headers, c["id"]))["conversation"]
    assert head["buyer_record"] is None
    declined = await order_of(session, talk, "declined")
    c = await open_conversation(api, talk.shop.headers, order_id=str(declined.id))
    assert c["buyer_record"] is None
    q = await open_conversation(api, talk.headers, product_id=str(talk.product.id), body="Salut")
    assert (await read_conversation(api, talk.shop.headers, q["id"]))["conversation"][
        "buyer_record"
    ] is None


def at(hours_ago: float) -> datetime:
    return datetime.now(UTC) - timedelta(hours=hours_ago)


def test_a_wait_runs_from_the_first_unanswered_buyer_message_to_the_stores_next_one():
    a, b = uuid.uuid4(), uuid.uuid4()
    t0 = datetime(2026, 10, 1, 8, 0, tzinfo=UTC)
    rows = [
        (a, "buyer", t0),
        (a, "buyer", t0 + timedelta(minutes=30)),
        (a, "store", t0 + timedelta(hours=2)),
        (a, "store", t0 + timedelta(hours=3)),
        (a, "buyer", t0 + timedelta(hours=5)),
        (a, "store", t0 + timedelta(hours=6)),
        (b, "store", t0),
        (b, "buyer", t0 + timedelta(hours=1)),
    ]
    assert waits(rows) == [timedelta(hours=2), timedelta(hours=1)]


async def test_the_reply_time_is_the_median_over_ninety_days_with_at_least_three_samples(
    session, signup, talk
):
    chic = await user(session, talk.shop.user_id)
    svc = ConversationService(session, None)
    pid = talk.shop.profile.id
    assert await reply_hours(session, pid) is None

    async def pair(buyer_id, wait_hours: float, ago: float = 10):
        who = await user(session, buyer_id)
        conv, _ = await svc.open(who, product_id=talk.product.id)
        await svc.send(who, conv.id, "Bonjour", at=at(ago))
        await svc.send(chic, conv.id, "Bonjour", at=at(ago - wait_hours))

    buyers = [talk.user_id] + [(await buyer(session, signup))[1] for _ in range(4)]
    await pair(buyers[0], 1)
    await pair(buyers[1], 6)
    await session.commit()
    assert await reply_hours(session, pid) is None
    await pair(buyers[2], 2)
    await session.commit()
    assert await reply_hours(session, pid) == 2.0
    await pair(buyers[3], 3)
    await session.commit()
    assert await reply_hours(session, pid) == 2.5
    await pair(buyers[4], 40, ago=100 * 24)
    await session.commit()
    assert await reply_hours(session, pid) == 2.5
    tomorrow = datetime.now(UTC) + timedelta(days=90)
    assert await reply_hours(session, pid, now=tomorrow) is None
    await set_settings(session, reply_time_min_samples=5)
    assert await reply_hours(session, pid) is None
    await set_settings(session, reply_time_min_samples=4, reply_time_days=200)
    assert await reply_hours(session, pid) == 3.0
    assert await reply_hours(session, uuid.uuid4()) is None


async def test_the_buyer_reads_three_facts_about_the_store(api, session, signup, talk):
    chic = await user(session, talk.shop.user_id)
    svc = ConversationService(session, None)
    await unlock(session, talk.user_id, talk.shop)
    amira = await user(session, talk.user_id)
    for k, wait in enumerate((1, 2, 6)):
        who = amira if k == 0 else await user(session, (await buyer(session, signup))[1])
        conv, _ = await svc.open(who, product_id=talk.product.id)
        await svc.send(who, conv.id, "Bonjour", at=at(20))
        await svc.send(chic, conv.id, "Bonjour", at=at(20 - wait))
    await session.commit()
    c = await open_conversation(api, talk.headers, expect=200, product_id=str(talk.product.id))
    assert c["store_facts"] == {
        "verification_kind": "social",
        "reply_hours": 2.0,
        "orders_finished": 1,
    }
    assert (await read_conversation(api, talk.shop.headers, c["id"]))["conversation"][
        "store_facts"
    ] is None
    bad = await order_of(session, talk, "confirmed", "shipped", "delivered")
    await session.execute(
        update(Order)
        .where(Order.id == bad.id)
        .values(buyer_received_at=datetime.now(UTC), buyer_not_received_at=datetime.now(UTC))
    )
    await session.commit()
    again = await read_conversation(api, talk.headers, c["id"])
    assert again["conversation"]["store_facts"]["orders_finished"] == 1
