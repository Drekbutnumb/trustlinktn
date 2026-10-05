"""The saved page's alerts (SAV-3): a price drop on a saved product (told once per drop, only with
the alert on) and new results of a saved search (told once a day at most, never the same results
twice), by the daily run and the outbox rows it writes.

Hard rules under test: facts only (a payload of ids and prices, no label); what was told is
remembered by the outbox row, whatever the member's notification choices are; a product the Marché
does not show, a product no longer saved or an account that is not active tells nobody."""

import inspect
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import delete, update

from app.models.catalogue import Product
from app.models.community import Reaction
from app.models.saved import SavedDetail, SavedSearch
from app.models.system import OutboxJob
from app.models.users import User
from app.services import outbox
from app.services.catalogue.common import log_event
from app.services.preferences.groups import groups_for_kind
from app.services.saved_alerts import jobs as saved_jobs
from app.services.saved_alerts.daily import run_saved_alerts
from app.services.saved_alerts.events import OUTBOX
from app.services.saved_alerts.price_alerts import (
    find_drops,
    notify_price_drop,
    queue_price_drops,
)
from app.services.saved_alerts.search_alerts import (
    GRACE,
    last_alerts,
    notify_search_new,
    run_search_alerts,
)
from app.workers import main as worker
from tests.db.catalogue_api import in_days, patch, publish, ready_product
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, open_store, relax_limits
from tests.db.saved_alerts_world import (
    SEARCHES,
    change_price,
    drain,
    end_promo,
    notices,
    published_at,
    rows_of,
    save_product,
    start_promo,
)

pytestmark = pytest.mark.integration

DROP = "saved.price_drop"
NEWS = "saved.search_new"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, shop):
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Robe lin beige",
        description="Une robe.",
        price="100.000",
        hashtags=["lin", "robe"],
    )


async def new_product(session, shop, name, **fields):
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name=name,
        description="Un article.",
        price=fields.pop("price", "50.000"),
        hashtags=fields.pop("tags", ["lin"]),
        **fields,
    )


async def drop_rows(session) -> list[OutboxJob]:
    return await rows_of(session, DROP)


# ---------- price drops: once per drop ----------


async def test_a_price_drop_is_told_once(session, engine, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)  # saved at 100, price alert on
    assert await queue_price_drops(session) == 0  # nothing dropped yet
    await change_price(session, robe, "80.000")

    assert await queue_price_drops(session) == 1
    await session.commit()
    (row,) = await drop_rows(session)
    assert row.payload["user_id"] == str(user_id) and row.payload["product_id"] == str(robe.id)
    assert (row.payload["price_now"], row.payload["price_at_save"]) == ("80.000", "100.000")
    assert await queue_price_drops(session) == 0  # the same drop is never written twice
    assert await run_saved_alerts(session) == {"price_drops": 0, "search_news": 0}

    assert await drain(engine, session) == ["saved_price_drop_job"]
    (told,) = await notices(session, user_id, DROP)
    assert told.payload == {
        "product_id": str(robe.id),
        "price_now": "80.000",
        "price_at_save": "100.000",
    }
    # Another day, the same drop: nobody is told again.
    await run_saved_alerts(session)
    assert await drain(engine, session) == []
    assert len(await notices(session, user_id, DROP)) == 1


async def test_a_further_drop_is_told_again(session, engine, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "90.000")
    assert await queue_price_drops(session) == 1
    await session.commit()
    await change_price(session, robe, "70.000")  # a new drop of the price: a new alert
    assert await queue_price_drops(session) == 1
    await session.commit()
    assert len(await drop_rows(session)) == 2  # one row for each drop
    await drain(engine, session)
    # The first row is superseded (the price moved again before it ran): she hears of the last.
    told = await notices(session, user_id, DROP)
    assert [n.payload["price_now"] for n in told] == ["70.000"]


async def test_a_rise_after_the_drop_is_not_a_drop(session, signup, shop, robe):
    """Still under the saved price, but the last move of the price was a rise: nothing to tell."""
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "60.000")
    await change_price(session, robe, "90.000")
    assert await queue_price_drops(session) == 0
    await change_price(session, robe, "85.000")  # down again: a drop
    assert await queue_price_drops(session) == 1


async def test_no_alert_when_the_alert_is_off(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe, alert=False)
    await change_price(session, robe, "70.000")
    assert await find_drops(session) == []
    assert await queue_price_drops(session) == 0
    # Switching it on later tells her of the price that is under the saved one now.
    await session.execute(update(SavedDetail).values(alert_price=True))
    await session.commit()
    assert await queue_price_drops(session) == 1


async def test_a_price_not_under_the_saved_one_tells_nobody(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe, price_at_save="60.000")  # saved cheaper than now
    await change_price(session, robe, "90.000")
    assert await queue_price_drops(session) == 0
    await change_price(session, robe, "60.000")  # equal is not under
    assert await queue_price_drops(session) == 0


async def test_a_product_saved_without_its_price_is_not_watched(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await session.execute(update(SavedDetail).values(price_at_save=None))
    await session.commit()
    await change_price(session, robe, "70.000")
    assert await queue_price_drops(session) == 0


async def test_each_reader_is_told_for_her_own_saved_price(session, engine, signup, shop, robe):
    _, early = await buyer(session, signup)
    _, late = await buyer(session, signup)
    _, nothing = await buyer(session, signup)
    await save_product(session, early, robe)  # saved at 100
    await change_price(session, robe, "80.000")
    await save_product(session, late, robe)  # saved at 80: the price is not under hers
    await save_product(session, nothing, robe, alert=False)
    assert await queue_price_drops(session) == 1
    await session.commit()
    await drain(engine, session)
    assert len(await notices(session, early, DROP)) == 1
    assert await notices(session, late, DROP) == []
    assert await notices(session, nothing, DROP) == []


async def test_a_promotion_is_a_drop_and_its_end_is_not(session, engine, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await start_promo(session, robe, "75.000")
    assert await queue_price_drops(session) == 1
    await session.commit()
    await drain(engine, session)
    (told,) = await notices(session, user_id, DROP)
    assert told.payload["price_now"] == "75.000"  # what it costs now: the promotion price
    await end_promo(session, robe)  # back to 100: not under the saved price
    assert await queue_price_drops(session) == 0


async def test_a_price_found_under_the_saved_one_without_history_is_one_drop(
    session, signup, shop, robe
):
    """A price that moved without a history line is named by its level: told once, and told again
    only for another level."""
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await session.execute(update(Product).where(Product.id == robe.id).values(price=Decimal("90")))
    await session.commit()
    assert await queue_price_drops(session) == 1
    assert await queue_price_drops(session) == 0
    (row,) = await drop_rows(session)
    assert row.payload["drop"] == "level:90.000"
    await session.execute(update(Product).where(Product.id == robe.id).values(price=Decimal("80")))
    await session.commit()
    assert await queue_price_drops(session) == 1


async def test_what_the_marche_does_not_show_tells_nobody(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    assert await queue_price_drops(session) == 0
    await session.execute(update(Product).where(Product.id == robe.id).values(status="published"))
    await session.commit()
    assert await queue_price_drops(session) == 1  # shown again: the drop still holds


async def test_a_product_taken_off_her_list_tells_nobody(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    await session.execute(delete(Reaction).where(Reaction.target_id == robe.id))
    await session.commit()
    assert await queue_price_drops(session) == 0  # unsaved: the detail row alone is not a save


async def test_an_account_that_is_not_active_is_not_told(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    await session.execute(update(User).where(User.id == user_id).values(status="suspended"))
    await session.commit()
    assert await queue_price_drops(session) == 0


async def test_one_product_can_be_checked_alone(session, signup, shop, robe):
    other = await new_product(session, shop, "Veste", price="200.000")
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await save_product(session, user_id, other)
    await change_price(session, robe, "70.000")
    await change_price(session, other, "150.000")
    assert await queue_price_drops(session, []) == 0  # nothing asked, nothing checked
    assert await queue_price_drops(session, [robe.id]) == 1
    (row,) = await drop_rows(session)
    assert row.payload["product_id"] == str(robe.id)
    assert await queue_price_drops(session) == 1  # the other one, found by the daily run


async def test_the_handler_checks_again_before_telling(session, signup, shop, robe):
    """The price went back up (or the alert was switched off) between the row and the handler."""
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    assert await notify_price_drop(session, user_id, robe.id) is True
    await session.commit()
    assert len(await notices(session, user_id, DROP)) == 1
    await change_price(session, robe, "120.000")
    assert await notify_price_drop(session, user_id, robe.id) is False
    await change_price(session, robe, "60.000")
    await session.execute(update(SavedDetail).values(alert_price=False))
    await session.commit()
    assert await notify_price_drop(session, user_id, robe.id) is False
    assert await notify_price_drop(session, uuid.uuid4(), robe.id) is False  # nobody's
    assert len(await notices(session, user_id, DROP)) == 1


async def test_what_was_told_is_remembered_even_when_the_bell_is_off(
    api, session, engine, signup, shop, robe
):
    """Her choices only decide where the notice goes: the outbox row is the memory, so a drop she
    switched off in the app is not written again (and sent again by WhatsApp) the next day."""
    headers, user_id = await buyer(session, signup)
    r = await api.put(
        f"{API}/me/notification-settings",
        json={"groups": {"stock": {"app": False}}},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    await run_saved_alerts(session)
    await session.commit()
    await drain(engine, session)
    assert await notices(session, user_id, DROP) == []  # no bell row: she switched it off
    for _ in range(2):
        assert (await run_saved_alerts(session))["price_drops"] == 0
    assert len(await drop_rows(session)) == 1


async def test_the_drop_notice_carries_facts_only(session, engine, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "95.000")
    await run_saved_alerts(session)
    await session.commit()
    await drain(engine, session)
    (told,) = await notices(session, user_id, DROP)
    assert set(told.payload) == {"product_id", "price_now", "price_at_save"}
    assert all(isinstance(v, str) for v in told.payload.values())  # ids and prices, no wording


# ---------- the catalogue's history asks for a check at once ----------


async def test_a_price_change_in_the_history_writes_a_price_check(session, signup, shop, robe):
    for kind in ("price_changed", "promo_started"):
        log_event(session, robe.id, kind, {"old": "100.000", "new": "90.000"})
    log_event(session, robe.id, "paused")  # no price here: nothing to check
    await session.commit()
    checks = await rows_of(session, "saved.price_check")
    assert [c.payload for c in checks] == [{"product_id": str(robe.id)}] * 2


async def test_the_price_check_job_writes_the_drops_of_that_product(
    session, engine, signup, shop, robe
):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    log_event(session, robe.id, "price_changed", {"old": "100.000", "new": "70.000"})
    await session.commit()
    ran = await drain(engine, session)
    assert ran == ["saved_price_check_job"]
    assert len(await drop_rows(session)) == 1  # written at once, not tomorrow
    assert await drain(engine, session) == ["saved_price_drop_job"]
    assert len(await notices(session, user_id, DROP)) == 1


async def test_a_price_lowered_in_the_store_window_alerts_the_readers_who_asked(
    api, session, engine, signup, shop
):
    """The real store routes: the history line writes the price check, the worker writes the drop,
    then tells her; a promotion that starts is another drop."""
    product = await ready_product(api, shop.headers, price="100.000")
    assert (await publish(api, shop.headers, product["id"])).status_code == 200
    row = await session.get(Product, uuid.UUID(product["id"]))
    _, reader = await buyer(session, signup)
    await save_product(session, reader, row)
    assert (await patch(api, shop.headers, product["id"], price="79.900")).status_code == 200
    assert await drain(engine, session) == ["saved_price_check_job"]
    assert await drain(engine, session) == ["saved_price_drop_job"]
    (told,) = await notices(session, reader, DROP)
    assert told.payload == {
        "product_id": product["id"],
        "price_now": "79.900",
        "price_at_save": "100.000",
    }
    r = await patch(
        api, shop.headers, product["id"], promo_price="70.000", promo_ends_at=in_days(3)
    )
    assert r.status_code == 200, r.text
    assert await drain(engine, session) == ["saved_price_check_job"]
    assert await drain(engine, session) == ["saved_price_drop_job"]
    assert [n.payload["price_now"] for n in await notices(session, reader, DROP)] == [
        "79.900",
        "70.000",
    ]
    # Nothing is told again, by the check or by the daily run.
    assert await drain(engine, session) == []
    assert (await run_saved_alerts(session))["price_drops"] == 0


# ---------- new results of a saved search ----------


async def saved_search(session, user_id, q="lin", *, alert=True, seen=None) -> SavedSearch:
    row = SavedSearch(
        user_id=uuid.UUID(str(user_id)),
        name=q,
        query={
            "q": q,
            "category": None,
            "governorate": None,
            "price_min": None,
            "price_max": None,
            "sort": "newest",
        },
        alert_new=alert,
        last_seen_at=seen or datetime.now(UTC) - timedelta(days=3),
    )
    session.add(row)
    await session.commit()
    return row


async def test_new_results_are_told_once_a_day_at_most(session, engine, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    row = await saved_search(session, user_id)
    t0 = datetime.now(UTC)
    # Two products published since her last look: the robe, and a shirt published before t0.
    chemise = await new_product(session, shop, "Chemise lin")
    await published_at(session, chemise, t0 - timedelta(minutes=1))
    assert await run_search_alerts(session, t0) == 1
    await session.commit()
    (written,) = await rows_of(session, NEWS)
    assert written.payload["search_id"] == str(row.id) and written.payload["new_results"] == 2
    assert written.payload["user_id"] == str(user_id)
    assert row.last_count == 2  # the count of results now follows
    # The same day: nothing more, even with a new product.
    fresh = await new_product(session, shop, "Veste lin")
    await published_at(session, fresh, t0 + timedelta(hours=2))
    assert await run_search_alerts(session, t0 + timedelta(hours=3)) == 0
    assert row.last_count == 3
    # A day later: only what came after the last alert is new.
    assert await run_search_alerts(session, t0 + timedelta(hours=25)) == 1
    await session.commit()
    latest = (await rows_of(session, NEWS))[-1]
    assert latest.payload["new_results"] == 1
    # Another day, nothing new: nobody is told the same results twice.
    assert await run_search_alerts(session, t0 + timedelta(hours=50)) == 0

    await drain(engine, session)
    told = await notices(session, user_id, NEWS)
    assert [n.payload for n in told] == [
        {"search_id": str(row.id), "new_results": 2},
        {"search_id": str(row.id), "new_results": 1},
    ]


async def test_the_daily_cron_a_few_minutes_early_still_counts_as_a_day(
    session, signup, shop, robe
):
    _, user_id = await buyer(session, signup)
    await saved_search(session, user_id)
    t0 = datetime.now(UTC)
    assert await run_search_alerts(session, t0) == 1
    await session.commit()
    late = await new_product(session, shop, "Chemise lin")
    await published_at(session, late, t0 + timedelta(hours=1))
    # Five minutes inside the grace: the alert is not skipped for a whole other day.
    early = t0 + timedelta(hours=24) - GRACE + timedelta(minutes=5)
    assert await run_search_alerts(session, early) == 1
    await session.commit()
    # But two runs an hour apart are one day, not two, even with something new.
    third = await new_product(session, shop, "Veste lin")
    await published_at(session, third, early + timedelta(minutes=5))
    assert await run_search_alerts(session, early + timedelta(hours=1)) == 0


async def test_no_alert_without_new_results_or_with_the_alert_off(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    quiet = await saved_search(session, user_id, "lin", alert=False)
    seen = await saved_search(session, user_id, "robe", seen=datetime.now(UTC) + timedelta(hours=1))
    nothing = await saved_search(session, user_id, "cuir")
    assert await run_search_alerts(session) == 0
    assert (quiet.last_count, seen.last_count, nothing.last_count) == (
        1,
        1,
        0,
    )  # counts still follow
    # Switching it on tells her of the same new result: she never looked.
    quiet.alert_new = True
    await session.commit()
    assert await run_search_alerts(session) == 1


async def test_a_look_after_the_new_results_clears_them(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    row = await saved_search(session, user_id)
    row.last_seen_at = datetime.now(UTC) + timedelta(minutes=1)  # she opened it just now
    await session.commit()
    assert await run_search_alerts(session) == 0


async def test_a_deleted_search_or_an_inactive_account_is_not_told(session, signup, shop, robe):
    _, gone_id = await buyer(session, signup)
    _, off_id = await buyer(session, signup)
    deleted = await saved_search(session, gone_id)
    deleted.removed_at = datetime.now(UTC)
    await saved_search(session, off_id)
    await session.execute(update(User).where(User.id == off_id).values(status="suspended"))
    await session.commit()
    assert await run_search_alerts(session) == 0


async def test_new_results_only_count_what_the_marche_shows(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await saved_search(session, user_id)
    draft = await new_product(session, shop, "Robe lin brouillon", status="draft")
    assert draft.status == "draft"
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    assert await run_search_alerts(session) == 0  # a draft and a paused product are not results


async def test_last_alerts_are_read_from_the_rows_written(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    a = await saved_search(session, user_id, "lin")
    b = await saved_search(session, user_id, "robe")
    t0 = datetime.now(UTC)
    await run_search_alerts(session, t0)
    await run_search_alerts(session, t0 + timedelta(days=2))  # nothing new: no second row
    await session.commit()
    last = await last_alerts(session, [a.id, b.id])
    assert set(last) == {str(a.id), str(b.id)}
    assert all(abs((when - t0).total_seconds()) < 1 for when in last.values())
    assert await last_alerts(session, [uuid.uuid4()]) == {}


async def test_the_search_handler_tells_only_a_search_that_is_still_hers_and_on(
    session, signup, shop, robe
):
    _, user_id = await buyer(session, signup)
    _, other_id = await buyer(session, signup)
    row = await saved_search(session, user_id)
    assert await notify_search_new(session, user_id, row.id, 2) is True
    assert await notify_search_new(session, other_id, row.id, 2) is False  # not hers
    row.alert_new = False
    await session.commit()
    assert await notify_search_new(session, user_id, row.id, 2) is False  # switched off since
    row.alert_new = True
    row.removed_at = datetime.now(UTC)
    await session.commit()
    assert await notify_search_new(session, user_id, row.id, 2) is False  # deleted since
    await session.commit()
    assert len(await notices(session, user_id, NEWS)) == 1
    assert await notices(session, other_id, NEWS) == []


async def test_a_search_saved_through_the_api_alerts_from_the_next_publication(
    api, session, engine, signup, shop, robe
):
    headers, user_id = await buyer(session, signup)
    r = await api.post(SEARCHES, json={"query": {"q": "lin"}}, headers=headers)
    assert r.status_code == 201
    assert await run_search_alerts(session) == 0  # she has just looked
    fresh = await new_product(session, shop, "Chemise lin")
    await published_at(session, fresh, datetime.now(UTC) + timedelta(minutes=10))
    assert await run_search_alerts(session, datetime.now(UTC) + timedelta(hours=1)) == 1
    await session.commit()
    await drain(engine, session)
    assert [n.payload["new_results"] for n in await notices(session, user_id, NEWS)] == [1]
    listed = (await api.get(SEARCHES, headers=headers)).json()["items"][0]
    assert listed["new_results"] == 1 and listed["last_count"] == 2  # the page agrees


# ---------- the daily run, the outbox, the worker ----------


async def test_the_daily_run_does_both_and_reports_each(session, signup, shop, robe):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    await saved_search(session, user_id)
    assert await run_saved_alerts(session) == {"price_drops": 1, "search_news": 1}
    assert await run_saved_alerts(session) == {"price_drops": 0, "search_news": 0}


async def test_the_outbox_job_types_match_the_worker_functions():
    functions = {f.__name__: f for f in saved_jobs.FUNCTIONS}
    assert set(OUTBOX) == {"saved.price_drop", "saved.search_new", "saved.price_check"}
    for job_type, (name, to_kwargs) in OUTBOX.items():
        assert outbox.HANDLERS[job_type] == (name, to_kwargs)
        assert name in functions
        params = set(inspect.signature(functions[name]).parameters) - {"ctx"}
        payload = {
            "user_id": "u",
            "product_id": "p",
            "search_id": "s",
            "new_results": 2,
            "price_now": "1",
            "price_at_save": "2",
            "drop": "d",
        }
        assert set(to_kwargs(payload)) == params, job_type
    for fn in functions.values():
        assert fn in worker.WorkerSettings.functions


def test_the_daily_job_is_a_cron_of_the_worker():
    assert any(
        c.coroutine is saved_jobs.saved_alerts_daily for c in worker.WorkerSettings.cron_jobs
    )
    assert saved_jobs.saved_alerts_daily in {c.coroutine for c in saved_jobs.CRONS}


async def test_the_worker_functions_run_in_their_own_session(session, engine, signup, shop, robe):
    from sqlalchemy.ext.asyncio import async_sessionmaker

    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, robe)
    await change_price(session, robe, "70.000")
    await saved_search(session, user_id)
    ctx = {"session_factory": async_sessionmaker(engine, expire_on_commit=False)}
    assert await saved_jobs.saved_alerts_daily(ctx) == 2
    assert await saved_jobs.saved_alerts_daily(ctx) == 0  # a second run tells nobody again
    assert await saved_jobs.saved_price_check_job(ctx, str(robe.id)) == 0
    (row,) = await drop_rows(session)
    drop = row.payload["drop"]
    assert await saved_jobs.saved_price_drop_job(ctx, str(user_id), str(robe.id), drop) is True
    assert await saved_jobs.saved_search_new_job(ctx, str(user_id), str(uuid.uuid4()), 1) is False


def test_the_settings_have_their_defaults_and_minimums():
    from app.services.admin import SETTING_MINIMUMS
    from app.services.settings import DEFAULTS

    assert DEFAULTS["saved_searches_max"] == 10
    assert DEFAULTS["saved_search_alert_hours"] == 24
    assert {
        "saved_watch_max_items",
        "saved_watch_history_max",
        "saved_saves_week_products_max",
    } <= set(DEFAULTS)
    assert SETTING_MINIMUMS["saved_search_alert_hours"] == 1  # 0 would alert at every run


def test_the_kinds_are_placed_in_the_buyer_groups():
    assert groups_for_kind(DROP) == {"buyer": "stock"}
    assert groups_for_kind(NEWS) == {"buyer": "follow"}
    assert groups_for_kind("product.back_in_stock") == {"buyer": "stock"}  # still the same group


async def test_a_sold_out_product_that_drops_in_price_is_still_a_drop(session, signup, shop):
    """ "Back in stock" stays the catalogue's own `product.back_in_stock` (CAT-9): no job type of
    the saved alerts covers it. A price drop on a sold-out product is a drop all the same."""
    assert not [k for k in OUTBOX if "stock" in k]
    sold = await new_product(session, shop, "Panier", tags=["osier"], stock={(): 0}, axes=())
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, sold)
    await change_price(session, sold, "40.000")
    assert await queue_price_drops(session) == 1
