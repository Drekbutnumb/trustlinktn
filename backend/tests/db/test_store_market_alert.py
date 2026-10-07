"""DSH-6, the alert "a close product went under mine": a price moves on the Marché (the catalogue's
history writes `market.close_check`), the owners of a verified store with a close product that costs
more now are told once per pair and Tunis day (`market.close_cheaper {product_id, close_product_id,
price}`, group `stock`). The outbox row is the memory, whatever the owner's notification choices.
Facts only: ids and a price, nobody is called cheap."""

import inspect

import pytest
from sqlalchemy import update

from app.models.catalogue import Product
from app.models.users import User
from app.services import outbox
from app.services.catalogue.common import log_event
from app.services.preferences.groups import groups_for_kind
from app.services.store_market import jobs as market_jobs
from app.services.store_market.close_alert import queue_close_cheaper
from app.services.store_market.events import OUTBOX
from tests.db.catalogue_api import patch, publish, ready_product
from tests.db.store_market_world import (
    drain,
    notices,
    open_store,
    product,
    relax_limits,
    rows_of,
    set_price,
)

pytestmark = pytest.mark.integration

CHECK = "market.close_check"
TOLD = "market.close_cheaper"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def lina(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Maison Lina")


@pytest.fixture
async def robe(session, chic):
    return await product(session, chic, "Robe lin beige", price="89.000")


@pytest.fixture
async def rival(session, lina):
    """A close product of another store, dearer than mine for now."""
    return await product(session, lina, "Robe en lin beige", price="95.000")


async def moved(session, item: Product, new: str, old: str | None = None) -> None:
    """A price moves as the catalogue's history says it (both outbox jobs are written)."""
    before = old or f"{item.price:.3f}"
    await set_price(session, item, new, event=False)
    log_event(session, item.id, "price_changed", {"old": before, "new": new})
    await session.commit()


# ---------- the history asks for a check ----------


async def test_a_price_change_in_the_history_writes_a_close_check(session, robe):
    log_event(session, robe.id, "price_changed", {"old": "100.000", "new": "90.000"})
    log_event(session, robe.id, "promo_started", {"price": "100.000", "promo_price": "80.000"})
    log_event(session, robe.id, "paused")  # no price here
    log_event(session, robe.id, "promo_ended", {"price": "100.000", "promo_price": "80.000"})
    await session.commit()
    checks = await rows_of(session, CHECK)
    assert [c.payload for c in checks] == [
        {"product_id": str(robe.id), "before": "100.000"},
        {"product_id": str(robe.id), "before": "100.000"},
    ]
    # The saved page's own check is still written next to it.
    assert len(await rows_of(session, "saved.price_check")) == 2


async def test_an_event_without_data_still_asks_for_a_check(session, robe):
    log_event(session, robe.id, "price_changed")
    await session.commit()
    (check,) = await rows_of(session, CHECK)
    assert check.payload == {"product_id": str(robe.id), "before": None}


# ---------- the check writes a row per pair and day ----------


async def test_a_close_product_going_under_mine_is_told_once(session, engine, chic, robe, rival):
    await moved(session, rival, "80.000", old="95.000")
    assert await drain(engine, session) == ["market_close_check_job"]
    (row,) = await rows_of(session, TOLD)
    assert row.payload["user_id"] == str(chic.user_id)
    assert row.payload["product_id"] == str(robe.id)
    assert row.payload["close_product_id"] == str(rival.id)
    assert row.payload["price"] == "80.000"
    assert await drain(engine, session) == ["market_close_cheaper_job"]
    (told,) = await notices(session, chic.user_id, TOLD)
    assert told.payload == {
        "product_id": str(robe.id),
        "close_product_id": str(rival.id),
        "price": "80.000",
    }
    assert all(isinstance(v, str) for v in told.payload.values())  # ids and a price: no wording


async def test_the_same_pair_is_not_told_twice_in_a_day(session, engine, chic, robe, rival):
    await moved(session, rival, "80.000", old="95.000")
    await moved(session, rival, "70.000", old="80.000")  # a second drop the same day
    await drain(engine, session)
    await drain(engine, session)
    assert len(await rows_of(session, TOLD)) == 1
    assert len(await notices(session, chic.user_id, TOLD)) == 1


async def test_a_drop_under_mine_a_day_later_is_told_again(session, engine, chic, robe, rival):
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session)
    await drain(engine, session)
    assert len(await notices(session, chic.user_id, TOLD)) == 1
    # The price went back up above mine, a day passed, then it falls under again.
    await set_price(session, rival, "95.000", event=False)
    for row in await rows_of(session, TOLD):  # the memory of yesterday
        row.payload = {**row.payload, "day": "2026-01-01"}
    await session.commit()
    await moved(session, rival, "85.000", old="95.000")
    await drain(engine, session)
    await drain(engine, session)
    assert len(await notices(session, chic.user_id, TOLD)) == 2


async def test_each_of_my_products_it_went_under_is_told_once(session, engine, chic, robe, rival):
    other = await product(session, chic, "Robe lin noire", price="92.000")
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session)
    rows = await rows_of(session, TOLD)
    assert {r.payload["product_id"] for r in rows} == {str(robe.id), str(other.id)}


async def test_it_must_go_under_mine_not_just_move(session, engine, chic, robe, rival):
    await moved(session, rival, "92.000", old="95.000")  # lower, but still above 89
    await drain(engine, session)
    assert await rows_of(session, TOLD) == []


async def test_a_product_that_was_already_cheaper_tells_nobody(session, engine, chic, robe, lina):
    cheap = await product(session, lina, "Robe en lin beige", price="70.000")
    await moved(session, cheap, "60.000", old="70.000")  # 70 -> 60, mine is 89
    await drain(engine, session)
    assert await rows_of(session, TOLD) == []


async def test_a_price_that_went_up_tells_nobody(session, engine, chic, robe, rival):
    await moved(session, rival, "99.000", old="80.000")  # a rise, above mine
    await drain(engine, session)
    assert await rows_of(session, TOLD) == []


async def test_a_promotion_that_starts_is_a_price_that_goes_under(
    session, engine, chic, robe, rival
):
    await session.execute(
        update(Product).where(Product.id == rival.id).values(promo_price="75.000")
    )
    log_event(session, rival.id, "promo_started", {"price": "95.000", "promo_price": "75.000"})
    await session.commit()
    await drain(engine, session)
    (row,) = await rows_of(session, TOLD)
    assert row.payload["price"] == "75.000"  # its price now: the promotion's


async def test_not_close_not_told(session, engine, chic, robe, lina):
    chemise = await product(session, lina, "Chemise rayée", price="95.000")
    await moved(session, chemise, "50.000", old="95.000")
    await drain(engine, session)
    assert await rows_of(session, TOLD) == []


async def test_the_store_of_the_moved_product_must_be_open_and_shown(
    session, engine, signup, verified_stores, chic, robe
):
    paused = await open_store(session, signup, verified_stores, name="Pause Shop", status="paused")
    item = await product(session, paused, "Robe lin beige", price="95.000")
    await moved(session, item, "70.000", old="95.000")
    await drain(engine, session)
    assert await rows_of(session, TOLD) == []  # a paused store takes no order: not a rival now


async def test_my_own_products_never_alert_me(session, engine, chic, robe):
    other = await product(session, chic, "Robe lin noire", price="95.000")
    await moved(session, other, "70.000", old="95.000")
    await drain(engine, session)
    assert await rows_of(session, TOLD) == []


async def test_my_unpublished_product_is_not_told(session, engine, chic, robe, rival):
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session)
    assert await rows_of(session, TOLD) == []


async def test_the_check_of_a_missing_product_does_nothing(session, chic):
    import uuid

    assert await queue_close_cheaper(session, uuid.uuid4()) == 0


# ---------- the memory, the notification choices, and what still holds ----------


async def test_a_switched_off_alert_is_not_re_sent_by_a_later_check(
    session, engine, chic, robe, rival
):
    """The outbox row is the memory: even with the app channel off (no bell row), the same pair
    the same day writes no second row, so nothing is re-sent on another channel."""
    owner = await session.get_one(User, chic.user_id)
    owner.preferences = {"notifications": {"groups": {"stock": {"app": False}}}}
    await session.commit()
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session)
    await drain(engine, session)
    assert await notices(session, chic.user_id, TOLD) == []  # switched off in the app
    assert len(await rows_of(session, TOLD)) == 1
    assert await queue_close_cheaper(session, rival.id) == 0  # the pair is told today


async def test_the_price_went_back_up_before_the_row_ran_tells_nobody(
    session, engine, chic, robe, rival
):
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session, "market_close_check_job")
    await set_price(session, rival, "99.000", event=False)  # back above mine
    await drain(engine, session, "market_close_cheaper_job")
    assert await notices(session, chic.user_id, TOLD) == []


async def test_a_product_that_is_gone_tells_nobody(session, engine, chic, robe, rival):
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session, "market_close_check_job")
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    await drain(engine, session, "market_close_cheaper_job")
    assert await notices(session, chic.user_id, TOLD) == []


async def test_a_suspended_account_is_not_told(session, engine, chic, robe, rival):
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session, "market_close_check_job")
    await session.execute(update(User).where(User.id == chic.user_id).values(status="suspended"))
    await session.commit()
    await drain(engine, session, "market_close_cheaper_job")
    assert await notices(session, chic.user_id, TOLD) == []


async def test_the_other_store_is_not_told_that_it_was_noticed(session, engine, lina, robe, rival):
    await moved(session, rival, "80.000", old="95.000")
    await drain(engine, session)
    await drain(engine, session)
    assert await notices(session, lina.user_id) == []


# ---------- the real store route ----------


async def test_a_price_lowered_in_the_store_window_alerts_the_close_store(
    api, session, engine, signup, verified_stores, chic, robe
):
    """The real store routes: the history line writes the check, the worker writes the pair, then
    tells the owner."""
    other = await open_store(session, signup, verified_stores, name="Atelier Tunis")
    made = await ready_product(api, other.headers, name="Robe lin beige", price="95.000")
    assert (await publish(api, other.headers, made["id"])).status_code == 200
    assert (await patch(api, other.headers, made["id"], price="79.900")).status_code == 200
    assert "market_close_check_job" in await drain(engine, session)
    assert "market_close_cheaper_job" in await drain(engine, session)
    (told,) = await notices(session, chic.user_id, TOLD)
    assert told.payload == {
        "product_id": str(robe.id),
        "close_product_id": made["id"],
        "price": "79.900",
    }


# ---------- wiring ----------


def test_the_job_types_match_the_worker_functions():
    functions = {f.__name__: f for f in market_jobs.FUNCTIONS}
    for job_type, (name, to_kwargs) in OUTBOX.items():
        assert outbox.HANDLERS[job_type] == (name, to_kwargs)
        assert name in functions
    params = inspect.signature(functions["market_close_check_job"]).parameters
    assert set(OUTBOX[CHECK][1]({"product_id": "p", "before": None})) <= set(params)
    params = inspect.signature(functions["market_close_cheaper_job"]).parameters
    payload = {"user_id": "u", "product_id": "p", "close_product_id": "c", "price": "1", "day": "d"}
    assert set(OUTBOX[TOLD][1](payload)) <= set(params)


def test_the_alert_is_in_the_stock_group_of_a_store():
    assert groups_for_kind(TOLD) == {"store": "stock"}


async def test_the_jobs_run_from_a_worker_context(session, engine, chic, robe, rival):
    from sqlalchemy.ext.asyncio import async_sessionmaker

    ctx = {"session_factory": async_sessionmaker(engine, expire_on_commit=False)}
    await set_price(session, rival, "80.000", event=False)
    assert await market_jobs.market_close_check_job(ctx, str(rival.id), "95.000") == 1
    assert await market_jobs.market_close_check_job(ctx, str(rival.id), "not a price") == 0
    (row,) = await rows_of(session, TOLD)
    p = row.payload
    assert await market_jobs.market_close_cheaper_job(
        ctx, p["user_id"], p["product_id"], p["close_product_id"]
    )
    assert len(await notices(session, chic.user_id, TOLD)) == 1


def test_the_notification_text_names_no_label():
    from app.services.preferences.groups import catalog

    group = next(g for g in catalog().groups["store"] if g.code == "stock")
    for text in group.text.values():
        assert not any(w in text.lower() for w in ("arnaque", "fraude", "scam", "fraud", "حيل"))
