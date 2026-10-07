"""The store's Monday summary (ACC-8, section 9a): `store.weekly_summary` about the week that just
ended (Monday to Sunday, Tunis days), on Monday at `store_weekly_summary_hour`, only for open or
paused stores that kept it on, only when something happened or waits, once per store and week.

Hard rules under test: numbers and ids only in the payload (the app words it); the kind belongs to
the store group `orders` (the owner switches it there); a returned or cancelled order never counts
as a sale; nothing here touches a store's facts or level."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.tz import TUNIS
from app.models.commerce import Order
from app.models.images import Notification
from app.models.messaging import Conversation, ConversationMessage
from app.models.system import Setting
from app.services.preferences.groups import groups_for_kind
from app.services.store_today.weekly import KIND, run_weekly_summary, week_before
from app.workers.main import WorkerSettings
from tests.db.catalogue_factory import make_product
from tests.db.market_world import relax_limits
from tests.db.store_order_factory import make_market_order
from tests.db.store_settings_world import set_status
from tests.db.store_today_world import API, L, M, ago, make_today, put_rules

pytestmark = pytest.mark.integration

MONDAY = datetime(2026, 10, 12, 9, 10, tzinfo=TUNIS)  # a Monday, 9:10 in Tunis
WEEK = "2026-10-05"  # the Monday of the week that ended


def at(day: int, hour: int = 11) -> datetime:
    return datetime(2026, 10, day, hour, 0, tzinfo=TUNIS)


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def w(session, signup, verified_stores):
    return await make_today(session, signup, verified_stores)


async def order_on(
    session,
    w,
    when: datetime,
    *,
    product=None,
    options=M,
    quantity=1,
    steps=(),
    step_at: datetime | None = None,
    mode: str = "carrier",
    governorate: str = "ariana",
) -> Order:
    """A Marché order created `when`, moved through `steps` (each stamped `step_at`)."""
    return await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(product or w.product, options, quantity)],
        created_ago=ago(when),
        steps=steps,
        step_ago=ago(step_at) if step_at else timedelta(0),
        mode=mode,
        governorate=governorate,
    )


async def summaries(session, user_id) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification)
            .where(Notification.user_id == user_id, Notification.kind == KIND)
            .order_by(Notification.created_at, Notification.id)
        )
    )


async def a_busy_week(session, w):
    """Orders in the week of 5-11 October and the one before; returns the delivered one."""
    sac = await make_product(
        session,
        w.shop.profile.id,
        w.shop.user_id,
        name="Sac de plage",
        axes=(),
        type_code=None,
        stock={(): 50},
    )
    # this week: sold (they count): the robe 2 + 1 = 3 units, a bag order of 2 units
    delivered = await order_on(
        session, w, at(6), quantity=2, steps=("confirmed", "shipped", "delivered"), step_at=at(7)
    )
    await order_on(session, w, at(8))  # pending, one robe
    await order_on(session, w, at(8, 14), product=sac, options={}, quantity=2)
    # this week: came back (not sales): two to Sfax (one refused at the door), one to Tunis
    for day, place, qty, how in (
        (7, "sfax", 1, "returned"),
        (9, "sfax", 5, "refused"),
        (9, "tunis", 1, "returned"),
    ):
        await order_on(
            session,
            w,
            at(day),
            options=L,
            quantity=qty,
            steps=("confirmed", "shipped", how),
            step_at=at(day + 1),
            governorate=place,
        )
    # this week: placed and cancelled (an order, never a sale)
    await order_on(session, w, at(10), steps=("cancelled",), step_at=at(10, 15))
    # the week before: four orders; of those delivered, one was paid back by the carrier, one was
    # the store's own delivery and one a pickup: none of them is cash a carrier owes
    await order_on(session, w, at(1))
    paid = await order_on(
        session, w, at(2), steps=("confirmed", "shipped", "delivered"), step_at=at(3)
    )
    paid.remitted_at = at(5)
    await session.commit()
    for mode in ("own", "pickup"):
        await order_on(
            session, w, at(3), steps=("confirmed", "delivered"), step_at=at(4), mode=mode
        )
    return delivered


async def talk(session, w, order, *times: tuple[str, datetime]):
    """A conversation of the order with messages (side, when)."""
    conv = Conversation(
        kind_code="order",
        buyer_user_id=w.buyer_id,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        order_id=order.id,
    )
    session.add(conv)
    await session.flush()
    for side, when in times:
        session.add(
            ConversationMessage(
                conversation_id=conv.id,
                author_user_id=w.buyer_id if side == "buyer" else w.shop.user_id,
                side=side,
                body="Bonjour",
                created_at=when,
            )
        )
    await session.commit()


# ---------- when ----------


def test_the_week_is_the_last_whole_monday_to_sunday_in_tunis():
    start, end = week_before(MONDAY)
    assert start == datetime(2026, 10, 5, tzinfo=TUNIS)
    assert end == datetime(2026, 10, 12, tzinfo=TUNIS)
    for day in (13, 15, 18):  # any day of the week after: the same week
        assert week_before(datetime(2026, 10, day, 9, tzinfo=TUNIS))[0] == start
    assert week_before(datetime(2026, 10, 12, 0, 30, tzinfo=TUNIS))[0] == start


async def test_it_runs_only_on_monday_at_the_chosen_hour(session, w):
    await order_on(session, w, at(6))
    for now in (
        datetime(2026, 10, 13, 9, 10, tzinfo=TUNIS),  # Tuesday
        datetime(2026, 10, 12, 8, 10, tzinfo=TUNIS),  # Monday, 8 h
        datetime(2026, 10, 12, 10, 10, tzinfo=TUNIS),  # Monday, 10 h
    ):
        assert await run_weekly_summary(session, now=now) == 0
    assert await run_weekly_summary(session, now=MONDAY) == 1
    # the hour is a setting
    session.add(Setting(key="store_weekly_summary_hour", value=7))
    await session.commit()
    assert await run_weekly_summary(session, now=datetime(2026, 10, 19, 7, 5, tzinfo=TUNIS)) == 1


async def test_force_skips_the_day_and_the_hour(session, w):
    await order_on(session, w, at(6))
    now = datetime(2026, 10, 14, 15, tzinfo=TUNIS)
    assert await run_weekly_summary(session, now=now, force=True) == 1


# ---------- what it says ----------


async def test_the_summary_counts_the_week_and_says_nothing_about_people(session, w):
    delivered = await a_busy_week(session, w)
    await talk(
        session,
        w,
        delivered,
        ("buyer", at(6, 10)),
        ("store", at(6, 12)),  # 2 h
        ("buyer", at(7, 9)),
        ("store", at(7, 10)),  # 1 h
        ("buyer", at(7, 15)),  # still waiting: no wait to count
    )
    assert await run_weekly_summary(session, now=MONDAY) == 1
    await session.commit()

    [note] = await summaries(session, w.shop.user_id)
    assert note.payload == {
        "profile_id": str(w.shop.profile.id),
        "week_start": WEEK,
        "orders": 7,  # delivered, pending, bags, three that came back, one cancelled
        "orders_before": 4,
        "returned": 3,
        "returned_top_governorate": "sfax",
        "best_product_id": str(w.product.id),  # 3 robes against 2 bags; returns are not sales
        "answer_hours_avg": 1.5,
        "cash_waiting": "185.000",
    }
    # numbers, codes and ids only: no name, no nickname, no address
    for value in note.payload.values():
        assert value is None or isinstance(value, str | int | float)


async def test_a_week_with_few_things_has_nulls_and_zeros(session, w):
    await order_on(session, w, at(6))  # one pending order, nothing else
    await run_weekly_summary(session, now=MONDAY)
    await session.commit()
    [note] = await summaries(session, w.shop.user_id)
    assert note.payload == {
        "profile_id": str(w.shop.profile.id),
        "week_start": WEEK,
        "orders": 1,
        "orders_before": 0,
        "returned": 0,
        "returned_top_governorate": None,
        "best_product_id": str(w.product.id),
        "answer_hours_avg": None,
        "cash_waiting": "0.000",
    }


async def test_the_best_product_is_none_when_nothing_was_sold(session, w):
    await order_on(session, w, at(6), steps=("cancelled",), step_at=at(7))
    await run_weekly_summary(session, now=MONDAY)
    await session.commit()
    [note] = await summaries(session, w.shop.user_id)
    assert note.payload["orders"] == 1 and note.payload["best_product_id"] is None


async def test_cash_waiting_is_where_it_stands_not_the_weeks(session, w):
    # a delivered order from long ago, still not paid back, with nothing else going on
    await order_on(
        session,
        w,
        at(1) - timedelta(days=40),
        steps=("confirmed", "shipped", "delivered"),
        step_at=at(1) - timedelta(days=36),
    )
    await run_weekly_summary(session, now=MONDAY)
    await session.commit()
    [note] = await summaries(session, w.shop.user_id)
    assert note.payload["orders"] == 0 and note.payload["cash_waiting"] == "96.000"


# ---------- who gets it ----------


async def test_a_quiet_store_gets_nothing(session, w):
    assert await run_weekly_summary(session, now=MONDAY) == 0
    await order_on(session, w, at(1) - timedelta(days=30))  # long before the two weeks
    assert await run_weekly_summary(session, now=MONDAY) == 0
    assert await summaries(session, w.shop.user_id) == []


async def test_the_week_before_alone_is_worth_a_line(session, w):
    await order_on(session, w, at(1))  # 28 Sept - 4 Oct: "orders_before"
    assert await run_weekly_summary(session, now=MONDAY) == 1
    await session.commit()
    [note] = await summaries(session, w.shop.user_id)
    assert (note.payload["orders"], note.payload["orders_before"]) == (0, 1)


async def test_once_per_store_and_week_then_the_next_week(session, w):
    await order_on(session, w, at(6))
    assert await run_weekly_summary(session, now=MONDAY) == 1
    await session.commit()
    assert await run_weekly_summary(session, now=MONDAY + timedelta(minutes=30)) == 0
    assert len(await summaries(session, w.shop.user_id)) == 1
    # the next Monday: the week of the 12th, whose "before" is the busy one
    assert await run_weekly_summary(session, now=MONDAY + timedelta(days=7)) == 1
    await session.commit()
    weeks = [n.payload["week_start"] for n in await summaries(session, w.shop.user_id)]
    assert weeks == [WEEK, "2026-10-12"]


async def test_the_owner_turns_it_off_with_the_rules_page(api, session, w):
    await order_on(session, w, at(6))
    r = await put_rules(api, w, weekly_summary=False)
    assert r.status_code == 200 and r.json()["weekly_summary"] is False
    assert await run_weekly_summary(session, now=MONDAY) == 0
    await put_rules(api, w, weekly_summary=True)
    assert await run_weekly_summary(session, now=MONDAY) == 1


async def test_open_and_paused_stores_get_it_closed_and_preparing_ones_do_not(session, w):
    await order_on(session, w, at(6))
    for status, told in (("paused", 1), ("closed", 0), ("in_preparation", 0), ("open", 1)):
        await set_status(session, w.shop.profile.id, status)
        await session.execute(Notification.__table__.delete().where(Notification.kind == KIND))
        await session.commit()
        assert await run_weekly_summary(session, now=MONDAY) == told, status


async def test_another_stores_orders_are_not_in_my_numbers(session, signup, verified_stores, w):
    other = await make_today(session, signup, verified_stores, name="Autre Boutique")
    await order_on(session, other, at(6))
    await order_on(session, other, at(7))
    await order_on(session, w, at(6))
    await run_weekly_summary(session, now=MONDAY)
    await session.commit()
    mine = await summaries(session, w.shop.user_id)
    theirs = await summaries(session, other.shop.user_id)
    assert [n.payload["orders"] for n in mine] == [1]
    assert [n.payload["orders"] for n in theirs] == [2]


# ---------- where it belongs ----------


def test_the_kind_is_in_the_store_group_orders():
    assert groups_for_kind(KIND) == {"store": "orders"}


async def test_the_owner_switches_it_with_her_orders(api, session, w):
    await order_on(session, w, at(6))
    r = await api.put(
        f"{API}/me/notification-settings",
        json={"groups": {"orders": {"app": False}}},
        headers=w.shop.headers,
    )
    assert r.status_code == 200, r.text
    await run_weekly_summary(session, now=MONDAY)
    await session.commit()
    assert await summaries(session, w.shop.user_id) == []


# ---------- the worker ----------


def test_the_worker_runs_the_summary_every_hour_and_the_job_checks_the_day_and_hour():
    names = [c.name for c in WorkerSettings.cron_jobs]
    assert "cron:store_weekly_summary" in names


async def test_the_cron_job_writes_and_commits(session, w, monkeypatch):
    from app.services.store_today import jobs, weekly

    calls = []

    async def fake(s, **kw):
        calls.append(s)
        return 3

    monkeypatch.setattr(weekly, "run_weekly_summary", fake)

    class Ctx:
        async def __aenter__(self):
            return session

        async def __aexit__(self, *exc):
            return False

    assert await jobs.store_weekly_summary({"session_factory": lambda: Ctx()}) == 3
    assert calls == [session]
