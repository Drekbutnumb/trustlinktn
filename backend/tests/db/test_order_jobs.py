"""The timers of a Marché order (ORD-3, REV-2): unconfirmed orders cancel, silent buyers count as
received, unclaimed pickups close, unanswered "how it went" shows. Each rule moves what it should,
leaves the rest, and can run twice."""

from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.commerce import Order, OrderEvent
from app.models.system import Setting
from app.services import order_jobs
from app.services.identity.service import IdentityService
from app.workers.main import WorkerSettings, order_timers
from tests.db.store_order_world import (
    M,
    World,
    fresh,
    listing,
    make_world,
    place,
    stock,
    told,
)

DAY = timedelta(days=1)


@pytest.fixture
async def world(session, signup, verified_stores) -> World:
    return await make_world(session, signup, verified_stores)


async def last_event(session, order: Order) -> OrderEvent:
    return await session.scalar(
        select(OrderEvent).where(OrderEvent.order_id == order.id).order_by(OrderEvent.id.desc())
    )


async def delivered(session, w: World, ago: timedelta, **fields) -> Order:
    """A delivered order (every step `ago` before now) with columns set the way the buyer left
    them (`buyer_received_at=...`)."""
    order = await place(session, w, steps=("confirmed", "shipped", "delivered"), step_ago=ago)
    if fields:
        await session.execute(update(Order).where(Order.id == order.id).values(**fields))
        await session.commit()
    return order


# ---------- not confirmed in time ----------


async def test_an_unconfirmed_order_cancels_itself_and_gives_its_stock_back(session, world):
    w = world
    late = await place(session, w, (w.product, M, 2), created_ago=timedelta(hours=25))
    fresh_order = await place(session, w, created_ago=timedelta(hours=23))
    confirmed = await place(session, w, created_ago=timedelta(hours=40), steps=("confirmed",))
    assert await stock(session, w.product, M) == 26
    assert await order_jobs.cancel_unconfirmed(session) == 1
    await session.commit()
    late = await fresh(session, late)
    assert late.status == "cancelled" and late.cancelled_at is not None
    assert (await last_event(session, late)).note == "not confirmed in time"
    assert (await last_event(session, late)).actor_user_id is None
    assert await stock(session, w.product, M) == 28  # the two robes are back on sale
    assert (await fresh(session, fresh_order)).status == "pending_confirmation"
    assert (await fresh(session, confirmed)).status == "confirmed"
    expected = [{"order_id": str(late.id), "reason": "not_confirmed_in_time"}]
    assert await told(session, w.buyer_id, "order.expired") == expected
    assert await told(session, w.shop.user_id, "order.expired") == expected
    assert await order_jobs.cancel_unconfirmed(session) == 0  # twice: nothing moves again
    assert await stock(session, w.product, M) == 28


async def test_the_confirm_window_is_a_setting(session, world):
    w = world
    order = await place(session, w, created_ago=timedelta(hours=25))
    session.add(Setting(key="order_confirm_hours", value=48))
    await session.commit()
    assert await order_jobs.cancel_unconfirmed(session) == 0
    assert (await fresh(session, order)).status == "pending_confirmation"


async def test_the_order_book_has_no_timers(api, session, world):
    w = world
    r = await api.post(
        "/api/v1/orders",
        json={"buyer_phone": "22 111 111", "items": [{"name": "A", "qty": 1, "unit_price": "10"}]},
        headers=w.shop.headers,
    )
    assert r.status_code == 201, r.text
    await session.execute(update(Order).values(created_at=datetime.now(UTC) - 10 * DAY))
    await session.commit()
    assert await order_jobs.run_order_timers(session) == {
        "cancelled": 0,
        "received": 0,
        "not_picked_up": 0,
        "outcomes": 0,
        "conversations": 0,
    }


# ---------- received by itself ----------


async def test_a_silent_buyer_counts_as_received_after_the_days(session, world):
    w = world
    silent = await delivered(session, w, 4 * DAY)
    recent = await delivered(session, w, 2 * DAY)
    said_no = await delivered(session, w, 5 * DAY, buyer_not_received_at=datetime.now(UTC) - DAY)
    said_yes = await delivered(session, w, 5 * DAY, buyer_received_at=datetime.now(UTC) - 4 * DAY)
    assert await order_jobs.receive_unanswered(session) == 1
    await session.commit()
    silent = await fresh(session, silent)
    assert silent.buyer_received_at is not None and silent.status == "delivered"
    event = await last_event(session, silent)
    assert event.status == "delivered" and event.actor_user_id is None
    assert "received by itself" in event.note and "3 days" in event.note
    assert (await fresh(session, recent)).buyer_received_at is None
    assert (await fresh(session, said_no)).buyer_received_at is None  # a "not received" stays
    assert (await fresh(session, said_yes)).buyer_received_at is not None
    payload = [{"order_id": str(silent.id)}]
    assert await told(session, w.buyer_id, "order.auto_received") == payload
    assert await told(session, w.shop.user_id, "order.auto_received") == payload
    assert await order_jobs.receive_unanswered(session) == 0


async def test_received_by_itself_asks_the_store_how_it_went(api, session, world):
    w = world
    order = await delivered(session, w, 4 * DAY)
    assert (await listing(api, w, tab="to_do"))["items"] == []
    await order_jobs.receive_unanswered(session)
    await session.commit()
    todo = await listing(api, w, tab="to_do")
    assert [i["id"] for i in todo["items"]] == [str(order.id)]
    assert todo["items"][0]["next_action"] == "answer_how_it_went"


# ---------- pickups ----------


async def test_a_pickup_nobody_came_for_closes_and_the_stock_goes_back(session, world):
    w = world
    old = await place(
        session, w, (w.product, M, 2), mode="pickup", steps=("confirmed",), step_ago=4 * DAY
    )
    young = await place(session, w, mode="pickup", steps=("confirmed",), step_ago=2 * DAY)
    carrier = await place(session, w, steps=("confirmed",), step_ago=10 * DAY)
    assert await stock(session, w.product, M) == 26
    assert await order_jobs.release_pickups(session) == 1
    await session.commit()
    old = await fresh(session, old)
    assert old.status == "not_picked_up" and old.closed_at is not None
    assert old.access_until is not None and old.access_until > datetime.now(UTC) + 13 * DAY
    event = await last_event(session, old)
    assert event.actor_user_id is None and "3 days" in event.note
    assert await stock(session, w.product, M) == 28
    assert (await fresh(session, young)).status == "confirmed"
    assert (await fresh(session, carrier)).status == "confirmed"  # only pickups wait at the store
    expected = [{"order_id": str(old.id), "auto": True}]
    assert await told(session, w.buyer_id, "order.not_picked_up") == expected
    assert await told(session, w.shop.user_id, "order.not_picked_up") == expected
    assert await order_jobs.release_pickups(session) == 0
    assert await stock(session, w.product, M) == 28  # given back once


# ---------- how it went ----------


async def claim_on(session, w: World, order: Order) -> None:
    ident_id = w.shop.profile.identifier_id
    cluster = await IdentityService(session, get_crypto()).cluster_id_of(ident_id)
    session.add(
        Claim(
            title="Commande non conforme",
            direction="buyer_to_seller",
            claimant_user_id=w.buyer_id,
            target_identifier_id=ident_id,
            target_cluster_id=cluster,
            incident_date=date.today(),
            order_id=order.id,
        )
    )
    await session.commit()


async def test_an_unanswered_side_becomes_went_well_and_both_show(session, world):
    w = world
    ago = datetime.now(UTC) - 8 * DAY
    silent = await delivered(session, w, 9 * DAY, buyer_received_at=ago)
    answered = await delivered(
        session,
        w,
        9 * DAY,
        buyer_received_at=ago,
        store_went_well=False,
        store_answered_at=ago,
    )
    both = await delivered(
        session,
        w,
        9 * DAY,
        buyer_received_at=ago,
        store_went_well=True,
        as_pictured=False,
        outcome_shown_at=ago,
    )
    recent = await delivered(session, w, 9 * DAY, buyer_received_at=datetime.now(UTC) - 6 * DAY)
    problem = await delivered(session, w, 9 * DAY, buyer_received_at=ago)
    await claim_on(session, w, problem)
    assert await order_jobs.show_outcomes(session) == 2
    await session.commit()
    silent = await fresh(session, silent)
    assert silent.as_pictured is True and silent.store_went_well is True
    assert silent.went_well_auto is True and silent.outcome_shown_at is not None
    answered = await fresh(session, answered)
    assert answered.store_went_well is False  # the store's own answer stays
    assert answered.as_pictured is True and answered.outcome_shown_at is not None
    both = await fresh(session, both)
    assert both.as_pictured is False and both.went_well_auto is False  # already shown: untouched
    assert (await fresh(session, recent)).outcome_shown_at is None
    problem = await fresh(session, problem)
    assert problem.outcome_shown_at is None and problem.as_pictured is None  # a claim: left alone
    shown = sorted(
        [{"order_id": str(o.id), "auto": True} for o in (silent, answered)],
        key=lambda p: p["order_id"],
    )
    for user_id in (w.buyer_id, w.shop.user_id):  # both sides are told, once per order
        got = await told(session, user_id, "order.outcome_shown")
        assert sorted(got, key=lambda p: p["order_id"]) == shown
    assert await order_jobs.show_outcomes(session) == 0


async def test_the_outcome_days_are_a_setting(session, world):
    w = world
    order = await delivered(session, w, 9 * DAY, buyer_received_at=datetime.now(UTC) - 8 * DAY)
    session.add(Setting(key="order_outcome_days", value=10))
    await session.commit()
    assert await order_jobs.show_outcomes(session) == 0
    assert (await fresh(session, order)).outcome_shown_at is None


# ---------- the worker ----------


async def test_the_worker_runs_the_four_rules(session, world):
    w = world
    late = await place(session, w, created_ago=timedelta(hours=30))
    silent = await delivered(session, w, 4 * DAY)

    @asynccontextmanager
    async def factory():
        yield session

    moved = await order_timers({"session_factory": factory})
    assert moved == 2
    assert (await fresh(session, late)).status == "cancelled"
    assert (await fresh(session, silent)).buyer_received_at is not None
    assert any(job.coroutine is order_timers for job in WorkerSettings.cron_jobs)
