from datetime import UTC, date, datetime, time, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.core.tz import TUNIS, tunis_today
from app.models.catalogue import ProductView, ProductViewDay
from app.models.system import Setting
from app.services.store_analysis import jobs
from app.services.store_analysis.fold import fold_old_views
from app.workers.main import WorkerSettings
from tests.db.catalogue_factory import make_product
from tests.db.numbers_world import open_store, relax_limits, views_on
from tests.db.store_analysis_world import AUDIENCE, get_json, people_keys

pytestmark = pytest.mark.integration

TODAY = date(2026, 10, 7)


def at(day: date, hour: int = 12, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=TUNIS)


def old(days: int) -> date:
    return TODAY - timedelta(days=days)


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Robe lin beige")


@pytest.fixture
async def jupe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Jupe plissée")


async def day_rows(session) -> list[ProductViewDay]:
    return list(
        await session.scalars(
            select(ProductViewDay).order_by(
                ProductViewDay.day, ProductViewDay.place, ProductViewDay.governorate_code
            )
        )
    )


async def totals(session) -> tuple[int, int]:
    kept = await session.scalar(select(func.count()).select_from(ProductView))
    folded = await session.scalar(select(func.coalesce(func.sum(ProductViewDay.views), 0)))
    return kept, int(folded)


async def test_old_rows_become_daily_totals_and_are_deleted(session, robe):
    keys = people_keys(4)
    day = old(200)
    await views_on(session, robe, at(day, 10), keys, opened=2)
    await views_on(session, robe, at(day, 15), keys[:1])
    await views_on(session, robe, at(day, 11), keys[:2], place="store_page")
    await views_on(session, robe, at(day, 12), keys[:3], governorate="sfax")
    recent = old(3)
    await views_on(session, robe, at(recent, 9), people_keys(2))

    assert await fold_old_views(session, TODAY) == 4 + 1 + 2 + 3
    cells = {(r.place, r.governorate_code): r for r in await day_rows(session)}
    assert set(cells) == {("market_feed", None), ("store_page", None), ("market_feed", "sfax")}
    feed = cells[("market_feed", None)]
    assert (feed.views, feed.people, feed.opened) == (5, 4, 2)
    assert feed.day == day
    assert feed.product_id == robe.id and feed.store_profile_id == robe.profile_id
    store = cells[("store_page", None)]
    assert (store.views, store.people, store.opened) == (2, 2, 0)
    sfax = cells[("market_feed", "sfax")]
    assert (sfax.views, sfax.people, sfax.opened) == (3, 3, 0)
    assert await session.scalar(select(func.count()).select_from(ProductView)) == 2


async def test_folding_twice_changes_nothing(session, robe, jupe):
    for product in (robe, jupe):
        for days in (181, 190, 250):
            await views_on(
                session, product, at(old(days), 14), people_keys(3), opened=1, governorate="tunis"
            )
    await views_on(session, robe, at(old(5)), people_keys(2))
    before = await totals(session)
    first = await fold_old_views(session, TODAY)
    snapshot = [(r.product_id, r.day, r.views, r.people, r.opened) for r in await day_rows(session)]
    second = await fold_old_views(session, TODAY)
    again = [(r.product_id, r.day, r.views, r.people, r.opened) for r in await day_rows(session)]
    assert (first, second) == (18, 0)
    assert snapshot == again and len(snapshot) == 6
    kept, folded = await totals(session)
    assert kept + folded == before[0] == 20
    assert (kept, folded) == (2, 18)


async def test_only_days_older_than_the_keep_setting_are_folded(session, robe):
    await views_on(session, robe, at(old(180), 0, 5), people_keys(1))
    await views_on(session, robe, at(old(180), 23, 55), people_keys(1))
    await views_on(session, robe, at(old(181), 23, 55), people_keys(1))
    await views_on(session, robe, at(old(181), 0, 5), people_keys(1))
    assert await fold_old_views(session, TODAY) == 2
    assert [r.day for r in await day_rows(session)] == [old(181)]
    assert await session.scalar(select(func.count()).select_from(ProductView)) == 2


async def test_the_keep_days_and_the_batch_are_settings(session, robe):
    session.add(Setting(key="product_views_keep_days", value=30))
    await session.commit()
    await views_on(session, robe, at(old(31)), people_keys(2))
    await views_on(session, robe, at(old(30)), people_keys(2))
    assert await fold_old_views(session, TODAY) == 2
    assert [r.day for r in await day_rows(session)] == [old(31)]


async def test_a_person_is_counted_once_a_day_across_batches(session, robe, jupe):
    session.add(Setting(key="product_views_fold_batch", value=2))
    await session.commit()
    keys = people_keys(3)
    for hour in (9, 10, 11):
        await views_on(session, robe, at(old(200), hour), keys, opened=1)
    await views_on(session, jupe, at(old(200), 9), keys[:2])
    await views_on(session, robe, at(old(201), 9), keys[:1])
    assert await fold_old_views(session, TODAY) == 9 + 2 + 1
    rows = {(r.product_id, r.day): r for r in await day_rows(session)}
    assert len(rows) == 3
    big = rows[(robe.id, old(200))]
    assert (big.views, big.people, big.opened) == (9, 3, 3)
    assert rows[(jupe.id, old(200))].people == 2
    assert rows[(robe.id, old(201))].views == 1
    assert await session.scalar(select(func.count()).select_from(ProductView)) == 0


async def test_a_cell_that_already_exists_is_added_to_not_replaced(session, shop, robe):
    for governorate, views in ((None, 10), ("sfax", 7)):
        session.add(
            ProductViewDay(
                product_id=robe.id,
                store_profile_id=shop.profile.id,
                day=old(200),
                place="market_feed",
                governorate_code=governorate,
                views=views,
                people=4,
                opened=1,
            )
        )
    await session.commit()
    await views_on(session, robe, at(old(200)), people_keys(3), opened=2)
    await views_on(session, robe, at(old(200)), people_keys(2), governorate="sfax")
    await fold_old_views(session, TODAY)
    cells = {r.governorate_code: r for r in await day_rows(session)}
    assert set(cells) == {None, "sfax"}
    assert (cells[None].views, cells[None].people, cells[None].opened) == (13, 7, 3)
    assert (cells["sfax"].views, cells["sfax"].people, cells["sfax"].opened) == (9, 6, 1)


async def test_audience_reads_the_same_before_and_after_the_fold(api, session, shop, robe):
    today = tunis_today()
    keys = people_keys(7)
    await views_on(session, robe, at(today - timedelta(days=10)), keys, opened=3)
    await views_on(session, robe, at(today - timedelta(days=120)), keys[:6], governorate="sfax")
    await views_on(session, robe, at(today - timedelta(days=178)), keys[:5], place="store_page")
    await views_on(session, robe, at(today - timedelta(days=185)), keys)
    await views_on(session, robe, at(today - timedelta(days=400)), keys)
    before = await get_json(api, AUDIENCE, shop.headers, days=90)
    assert before["people"] == 7 and before["views"] == 7
    assert before["deltas"]["people"] is not None
    assert await fold_old_views(session) == 14
    assert await get_json(api, AUDIENCE, shop.headers, days=90) == before
    assert await session.scalar(select(func.count()).select_from(ProductView)) == 7 + 6 + 5


async def test_the_nightly_job_is_a_cron_of_the_worker_and_runs_in_its_own_session(
    session, engine, robe
):
    assert any(c.coroutine is jobs.fold_product_views for c in WorkerSettings.cron_jobs)
    (cron_job,) = [c for c in jobs.CRONS if c.coroutine is jobs.fold_product_views]
    assert cron_job.hour == {3} and cron_job.minute == {30}
    await views_on(session, robe, datetime.now(UTC) - timedelta(days=200), people_keys(3))
    ctx = {"session_factory": async_sessionmaker(engine, expire_on_commit=False)}
    assert await jobs.fold_product_views(ctx) == 3
    assert await jobs.fold_product_views(ctx) == 0
    assert await session.scalar(select(func.sum(ProductViewDay.views))) == 3
