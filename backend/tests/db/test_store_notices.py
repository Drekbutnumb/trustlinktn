"""A store's own notices (holes 2026-10-16): "Stock bas" (`product.low_stock`), "Le reversement du
livreur" (`store.cash_waiting`) and the end of a verification by a page elsewhere
(`store.verification_ending`, `store.verification_lapsed`), all through the outbox; the page each
notification opens (services/push/links.py); the thresholds the landing page explains in
`GET /reference`.

Hard rules under test: ids and numbers only in the payloads (facts, never labels); only the owner
of a store still verified is told about its stock and cash; once per crossing / parcel / end date.
People and stores are invented."""

import inspect
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.catalogue import ProductVariant
from app.models.images import Notification
from app.models.ownership import OwnershipPeriod
from app.models.system import OutboxJob, Setting
from app.services import outbox
from app.services.catalogue.common import log_stock_crossing
from app.services.preferences.delivery import Plan
from app.services.preferences.groups import catalog, group_by_code, groups_for_kind
from app.services.preferences.send import notice_texts
from app.services.store_notices import jobs as notice_jobs
from app.services.store_notices.cash import notify_cash_waiting, queue_cash_waiting
from app.services.store_notices.events import OUTBOX
from app.services.store_notices.low_stock import CHECK_JOB, crossed, notify_low_stock
from app.services.store_notices.verification import (
    days_left,
    notify_verification,
    queue_verification_notices,
)
from app.workers.main import WorkerSettings
from tests.db.catalogue_factory import make_product
from tests.db.store_board_world import API, buyer, carrier_order, open_store, relax_limits

pytestmark = pytest.mark.integration

DAY = timedelta(days=1)
M = {"colour": "beige", "size_clothes": "m"}
LABELS = ("arnaque", "escroc", "fraude", "voleur", "coupable", "scam", "fraud", "guilty")


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def told(session, user_id, kind) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification)
            .where(Notification.user_id == user_id, Notification.kind == kind)
            .order_by(Notification.created_at, Notification.id)
        )
    )


async def rows(session, job_type) -> list[OutboxJob]:
    return list(
        await session.scalars(
            select(OutboxJob).where(OutboxJob.job_type == job_type).order_by(OutboxJob.created_at)
        )
    )


def assert_facts_only(payload: dict) -> None:
    text = repr(payload).lower()
    assert not [w for w in LABELS if w in text], payload
    assert "+216" not in text


# ---------- wiring ----------


def test_every_job_type_has_its_worker_function():
    for job_type, (name, to_kwargs) in OUTBOX.items():
        assert outbox.HANDLERS[job_type] == (name, to_kwargs)
        function = next(f for f in WorkerSettings.functions if getattr(f, "__name__", "") == name)
        assert function in notice_jobs.FUNCTIONS
        params = inspect.signature(function).parameters
        sample = {
            "product_id": "p",
            "options": {},
            "old": 3,
            "new": 2,
            "user_id": "u",
            "profile_id": "s",
            "order_ids": [],
            "day": "2026-10-16",
            "period_id": "x",
            "valid_until": "2026-10-16T00:00:00+00:00",
            "stage": "ending",
        }
        assert set(to_kwargs(sample)) <= set(params), job_type
    assert any(c.coroutine is notice_jobs.store_notices_check for c in WorkerSettings.cron_jobs)


def test_the_kinds_are_placed_with_their_sentences():
    assert groups_for_kind("product.low_stock") == {"store": "stock"}
    assert groups_for_kind("store.cash_waiting") == {"store": "cash"}
    fixed = catalog().fixed
    assert {"store.verification_ending", "store.verification_lapsed"} <= set(fixed)
    stock = Plan(group=group_by_code("store", "stock"))
    text = notice_texts("product.low_stock", stock, "fr", "", {"left": 2})[0]
    assert "il en reste 2" in text
    cash = Plan(group=group_by_code("store", "cash"))
    text = notice_texts("store.cash_waiting", cash, "en", "", {"parcels": 3, "days": 7})[0]
    assert "3 delivered parcel(s)" in text and "7 days" in text
    # a missing number: the group's plain sentence, never a "{left}" left in the message
    assert "{" not in notice_texts("product.low_stock", stock, "ar", "", {})[0]


# ---------- "Stock bas" ----------


def test_a_crossing_is_from_above_the_band_into_it_keeping_some():
    assert crossed(5, 2, 2) and crossed(3, 1, 2)
    assert not crossed(2, 1, 2)  # already in the band
    assert not crossed(5, 0, 2)  # sold out: another event
    assert not crossed(5, 3, 2)  # still above
    assert not crossed(2, 5, 2)  # a refill


async def test_a_drop_that_keeps_stock_writes_the_check_and_the_owner_is_told_once(session, shop):
    robe = await make_product(session, shop.profile.id, shop.user_id, stock={("beige", "m"): 5})
    log_stock_crossing(session, robe, M, 5, 2, 2)
    log_stock_crossing(session, robe, M, 2, 0, 0)  # sold out: no check row
    log_stock_crossing(session, robe, M, 0, 4, 4)  # a refill: no check row
    await session.commit()
    checks = await rows(session, CHECK_JOB)
    assert [c.payload for c in checks] == [
        {"product_id": str(robe.id), "options": M, "old": 5, "new": 2}
    ]
    await session.execute(
        update(ProductVariant).where(ProductVariant.product_id == robe.id).values(stock=2)
    )
    assert await notify_low_stock(session, robe.id, M, 5, 2)
    await session.commit()
    [note] = await told(session, shop.user_id, "product.low_stock")
    assert note.payload == {"product_id": str(robe.id), "options": M, "left": 2}
    assert_facts_only(note.payload)
    # one more sold inside the band: no new crossing
    assert not await notify_low_stock(session, robe.id, M, 2, 1)


async def test_the_band_is_the_setting_of_the_moment(session, shop):
    robe = await make_product(session, shop.profile.id, shop.user_id, stock={("beige", "m"): 4})
    session.add(Setting(key="product_low_stock", value=5))
    await session.commit()
    assert await notify_low_stock(session, robe.id, M, 8, 4)
    await session.commit()
    assert len(await told(session, shop.user_id, "product.low_stock")) == 1


async def test_a_cell_refilled_or_a_store_not_verified_any_more_tells_nobody(session, shop):
    robe = await make_product(session, shop.profile.id, shop.user_id, stock={("beige", "m"): 6})
    # refilled since the drop: the cell is above the band again
    assert not await notify_low_stock(session, robe.id, M, 5, 2)
    await session.execute(
        update(ProductVariant).where(ProductVariant.product_id == robe.id).values(stock=1)
    )
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == shop.profile.id)
        .values(valid_until=datetime.now(UTC) - DAY)
    )
    await session.commit()
    assert not await notify_low_stock(session, robe.id, M, 5, 1)
    # a draft is not on sale: nobody is told about its grid
    draft = await make_product(
        session, shop.profile.id, shop.user_id, status="draft", stock={("beige", "m"): 1}
    )
    log_stock_crossing(session, draft, M, 5, 1, 1)
    await session.commit()
    assert await rows(session, CHECK_JOB) == []
    assert await told(session, shop.user_id, "product.low_stock") == []


# ---------- "Le reversement du livreur" ----------


async def test_cash_waiting_too_long_is_told_once_per_parcel_and_store_day(session, signup, shop):
    _, buyer_id = await buyer(session, signup)
    late = await carrier_order(session, shop, buyer_id, ago=10 * DAY, total="96.000")
    await carrier_order(session, shop, buyer_id, ago=2 * DAY)  # not late yet
    await carrier_order(  # paid back already
        session, shop, buyer_id, ago=12 * DAY, remitted_at=datetime.now(UTC) - DAY
    )
    await carrier_order(session, shop, buyer_id, ago=12 * DAY, payment="transfer")  # no cash
    now = datetime.now(UTC)
    assert await queue_cash_waiting(session, now=now) == 1
    await session.commit()
    [row] = await rows(session, "store.cash_waiting")
    assert row.payload["order_ids"] == [str(late.id)]
    assert row.payload["user_id"] == str(shop.user_id)
    # the same day, the next day: nothing new to tell
    assert await queue_cash_waiting(session, now=now) == 0
    assert await queue_cash_waiting(session, now=now + DAY) == 0

    assert await notify_cash_waiting(session, shop.user_id, shop.profile.id, [str(late.id)])
    await session.commit()
    [note] = await told(session, shop.user_id, "store.cash_waiting")
    assert note.payload == {
        "profile_id": str(shop.profile.id),
        "parcels": 1,
        "days": 7,
        "amount": "96.000",
    }
    assert_facts_only(note.payload)

    # another parcel crosses: told the next Tunis day, alone
    newer = await carrier_order(session, shop, buyer_id, ago=8 * DAY)
    assert await queue_cash_waiting(session, now=now) == 0  # same day as the first row
    assert await queue_cash_waiting(session, now=now + DAY) == 1
    await session.commit()
    assert (await rows(session, "store.cash_waiting"))[-1].payload["order_ids"] == [str(newer.id)]


async def test_cash_paid_back_meanwhile_or_another_owner_tells_nobody(session, signup, shop):
    _, buyer_id = await buyer(session, signup)
    late = await carrier_order(session, shop, buyer_id, ago=10 * DAY)
    late.remitted_at = datetime.now(UTC)
    await session.commit()
    assert not await notify_cash_waiting(session, shop.user_id, shop.profile.id, [str(late.id)])
    assert not await notify_cash_waiting(session, uuid.uuid4(), shop.profile.id, ["garbage"])
    assert await told(session, shop.user_id, "store.cash_waiting") == []


async def test_a_store_not_verified_any_more_gets_no_cash_row(session, signup, shop):
    _, buyer_id = await buyer(session, signup)
    await carrier_order(session, shop, buyer_id, ago=10 * DAY)
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == shop.profile.id)
        .values(valid_until=datetime.now(UTC) - DAY)
    )
    await session.commit()
    assert await queue_cash_waiting(session) == 0


# ---------- the end of a verification ----------


async def _period(session, profile_id) -> OwnershipPeriod:
    return await session.scalar(
        select(OwnershipPeriod).where(OwnershipPeriod.profile_id == profile_id)
    )


async def test_the_owner_is_told_before_the_end_then_on_the_end(session, shop):
    period = await _period(session, shop.profile.id)
    now = datetime.now(UTC)
    period.valid_until = now + 3 * DAY
    await session.commit()
    assert await queue_verification_notices(session, now=now) == 1
    assert await queue_verification_notices(session, now=now) == 0  # once per end date
    await session.commit()
    [row] = await rows(session, "store.verification_notice")
    assert row.payload["stage"] == "ending"
    assert await notify_verification(
        session, period.id, "ending", row.payload["valid_until"], now=now
    )
    await session.commit()
    [note] = await told(session, shop.user_id, "store.verification_ending")
    assert note.payload["profile_id"] == str(shop.profile.id)
    assert note.payload["days_left"] == 3
    assert_facts_only(note.payload)

    later = now + 4 * DAY  # the end came
    assert await queue_verification_notices(session, now=later) == 1
    await session.commit()
    lapsed = (await rows(session, "store.verification_notice"))[-1]
    assert lapsed.payload["stage"] == "lapsed"
    # the "ending" row run late tells nothing: the "lapsed" one does
    assert not await notify_verification(
        session, period.id, "ending", row.payload["valid_until"], now=later
    )
    assert await notify_verification(
        session, period.id, "lapsed", lapsed.payload["valid_until"], now=later
    )
    await session.commit()
    assert len(await told(session, shop.user_id, "store.verification_lapsed")) == 1


async def test_verified_again_meanwhile_tells_nobody(session, shop):
    period = await _period(session, shop.profile.id)
    now = datetime.now(UTC)
    period.valid_until = now + 2 * DAY
    await session.commit()
    await queue_verification_notices(session, now=now)
    await session.commit()
    [row] = await rows(session, "store.verification_notice")
    period.valid_until = now + 90 * DAY  # a new check extended the same period
    await session.commit()
    assert not await notify_verification(
        session, period.id, "ending", row.payload["valid_until"], now=now
    )
    assert await told(session, shop.user_id, "store.verification_ending") == []


async def test_old_ends_and_stores_born_here_are_never_told(session, signup, verified_stores):
    old = await open_store(session, signup, verified_stores, name="Ancienne Boutique")
    native = await open_store(session, signup, verified_stores, name="Boutique Ici")
    now = datetime.now(UTC)
    (await _period(session, old.profile.id)).valid_until = now - 10 * DAY
    born_here = await _period(session, native.profile.id)
    born_here.valid_until = now + DAY
    born_here.verification_kind = "native"
    await session.commit()
    assert await queue_verification_notices(session, now=now) == 0


def test_days_left_counts_whole_days():
    now = datetime(2026, 10, 16, 9, 0, tzinfo=UTC)
    assert days_left(now + timedelta(days=3), now) == 3
    assert days_left(now + timedelta(hours=30), now) == 2
    assert days_left(now + timedelta(minutes=5), now) == 1


# ---------- the thresholds of the landing page ----------


async def test_the_reference_gives_the_thresholds_the_landing_explains(api, session):
    r = await api.get(f"{API}/reference")
    assert r.status_code == 200, r.text
    limits = r.json()["limits"]
    assert limits["corroboration_min_reporters"] == 2
    assert limits["ai_fast_track_threshold"] == pytest.approx(0.9)
    session.add(Setting(key="corroboration_min_reporters", value=3))
    await session.commit()
    r = await api.get(f"{API}/reference")
    assert r.json()["limits"]["corroboration_min_reporters"] == 3
