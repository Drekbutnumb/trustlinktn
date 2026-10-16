"""'Quand elle répond' on the store page (Infos tab): the store's reply time day by day of the week,
from the same waits as the facts record's reply time (MSG-6). Hard rules: a fact of the store's
answers, never a mark; under the minimum of answers nothing is shown (as for the reply time); a
message a moderator removed counts for nothing."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.core.tz import TUNIS
from app.models.messaging import Conversation, ConversationMessage
from app.services.store_page.reply_week import dated_waits, reply_week, week_of
from tests.db.catalogue_factory import make_product
from tests.db.market_world import relax_limits
from tests.db.store_page_world import API, buyer, open_store

PAGE = f"{API}/public/stores"


# ---------- the rules, without a database ----------


def test_a_run_of_buyer_messages_waits_from_its_first_message():
    c1, c2 = uuid.uuid4(), uuid.uuid4()
    t0 = datetime(2026, 10, 5, 9, 0, tzinfo=UTC)  # a Monday
    rows = [
        (c1, "buyer", t0),
        (c1, "buyer", t0 + timedelta(minutes=30)),  # the same wait
        (c1, "store", t0 + timedelta(hours=2)),
        (c1, "store", t0 + timedelta(hours=3)),  # nobody was waiting
        (c2, "buyer", t0 + timedelta(days=1)),  # never answered: no wait
    ]
    assert dated_waits(rows) == [(t0, timedelta(hours=2))]


def test_each_wait_belongs_to_the_day_the_buyer_wrote_in_tunis():
    monday = datetime(2026, 10, 5, 10, 0, tzinfo=TUNIS)
    # Sunday 23:30 UTC is already Monday 00:30 in Tunis
    late = datetime(2026, 10, 4, 23, 30, tzinfo=UTC)
    week = week_of(
        [
            (monday, timedelta(hours=1)),
            (monday + timedelta(hours=2), timedelta(hours=3)),
            (late, timedelta(hours=5)),
            (monday + timedelta(days=4), timedelta(minutes=30)),  # Friday
        ]
    )
    assert [d.day for d in week] == ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
    by_day = {d.day: d for d in week}
    assert by_day["mon"].hours == 3.0 and by_day["mon"].answers == 3
    assert by_day["fri"].hours == 0.5 and by_day["fri"].answers == 1
    assert by_day["sun"].hours is None and by_day["sun"].answers == 0


# ---------- on the page ----------


@pytest.fixture
async def chic(session, signup, verified_stores):
    await relax_limits(session)
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def ask(session, signup, chic, product, asked: datetime, wait: timedelta, removed=False):
    """A buyer's question about the product and the store's answer `wait` later."""
    _, buyer_id = await buyer(session, signup)
    conversation = Conversation(
        kind_code="question",
        buyer_user_id=buyer_id,
        store_profile_id=chic.profile.id,
        store_user_id=chic.user_id,
        product_id=product.id,
        last_message_at=asked + wait,
    )
    session.add(conversation)
    await session.flush()
    session.add_all(
        [
            ConversationMessage(
                conversation_id=conversation.id,
                author_user_id=buyer_id,
                side="buyer",
                body="Bonjour, la robe existe en L ?",
                created_at=asked,
            ),
            ConversationMessage(
                conversation_id=conversation.id,
                author_user_id=chic.user_id,
                side="store",
                body="Oui, en stock.",
                created_at=asked + wait,
                removed_at=asked + wait if removed else None,
            ),
        ]
    )
    await session.commit()


def last_weekday(weekday: int) -> datetime:
    """10:00 Tunis time on the latest such day of the week, at least a day ago."""
    day = datetime.now(TUNIS).replace(hour=10, minute=0, second=0, microsecond=0)
    day -= timedelta(days=1)
    while day.weekday() != weekday:
        day -= timedelta(days=1)
    return day


@pytest.mark.integration
async def test_under_the_minimum_of_answers_there_is_no_week(api, session, signup, chic):
    product = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    await ask(session, signup, chic, product, last_weekday(0), timedelta(hours=1))
    await ask(session, signup, chic, product, last_weekday(1), timedelta(hours=2))
    # an answer a moderator removed counts for nothing
    await ask(session, signup, chic, product, last_weekday(2), timedelta(hours=1), removed=True)
    r = await api.get(f"{PAGE}/chic-store")
    assert r.status_code == 200, r.text
    page = r.json()
    assert page["facts"]["reply_hours"] is None and page["reply_week"] is None
    assert await reply_week(session, chic.profile.id) is None


@pytest.mark.integration
async def test_the_page_carries_the_reply_time_day_by_day(api, session, signup, chic):
    product = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    monday, friday = last_weekday(0), last_weekday(4)
    await ask(session, signup, chic, product, monday, timedelta(hours=1))
    await ask(session, signup, chic, product, monday + timedelta(hours=1), timedelta(hours=3))
    await ask(session, signup, chic, product, friday, timedelta(hours=6))
    r = await api.get(f"{PAGE}/chic-store")
    assert r.status_code == 200, r.text
    page = r.json()
    assert page["facts"]["reply_hours"] == 3.0
    week = {d["day"]: d for d in page["reply_week"]}
    assert list(week) == ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
    assert week["mon"] == {"day": "mon", "hours": 2.0, "answers": 2}
    assert week["fri"] == {"day": "fri", "hours": 6.0, "answers": 1}
    assert week["sun"] == {"day": "sun", "hours": None, "answers": 0}
    # a fact of the answers, nothing else: no score, no label
    assert set(week["mon"]) == {"day", "hours", "answers"}
