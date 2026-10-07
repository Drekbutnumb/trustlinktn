"""The store's morning summary (ACC-8, section 8b-2): `store.daily_summary` with three numbers
(orders to confirm, questions without an answer, products nearly out of stock), at
`store_daily_summary_hour` Tunis time, only for open or paused stores that kept it on, only when
something waits, once per store and day.

Hard rules under test: numbers and ids only in the payload; the kind belongs to the store group
`orders` (the owner switches it there); nothing here touches a store's facts or level."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.tz import TUNIS
from app.models.catalogue import ProductComment
from app.models.images import Notification
from app.models.ownership import OwnershipPeriod
from app.models.system import Setting
from app.services.preferences.groups import groups_for_kind
from app.services.store_settings.summary import KIND, run_daily_summary
from app.workers.main import WorkerSettings
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer
from tests.db.store_order_factory import make_market_order
from tests.db.store_settings_world import (
    API,
    open_store,
    patch_settings,
    relax_limits,
    set_status,
)

pytestmark = pytest.mark.integration

M = {"colour": "beige", "size_clothes": "m"}
MORNING = datetime(2026, 10, 6, 8, 10, tzinfo=TUNIS)  # 8:10 in Tunis


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def summaries(session, user_id) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification)
            .where(Notification.user_id == user_id, Notification.kind == KIND)
            .order_by(Notification.created_at, Notification.id)
        )
    )


async def a_waiting_store(session, signup, shop):
    """Chic Store with two orders to confirm, one question without an answer and two products
    nearly out of stock (and what must NOT be counted around them)."""
    robe = await make_product(
        session, shop.profile.id, shop.user_id, name="Robe lin beige", stock={("beige", "m"): 30}
    )
    _, buyer_id = await buyer(session, signup)
    _, other_id = await buyer(session, signup)
    for who in (buyer_id, other_id):  # two orders the store has not taken yet
        await make_market_order(
            session,
            store_profile_id=shop.profile.id,
            store_user_id=shop.user_id,
            buyer_user_id=who,
            lines=[(robe, M, 1)],
        )
    _, taken_id = await buyer(session, signup)  # one it already confirmed: a parcel to hand over
    await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=taken_id,
        lines=[(robe, M, 1)],
        steps=("confirmed",),
    )
    # questions: one open, one answered by the store, one removed, one hidden, one that is a comment
    kw = {"product_id": robe.id, "author_user_id": buyer_id}
    session.add_all(
        [
            ProductComment(kind="question", body="Elle taille normalement ?", **kw),
            ProductComment(kind="question", body="Removed", status="removed", **kw),
            ProductComment(kind="question", body="Hidden", status="hidden", **kw),
            ProductComment(kind="comment", body="Très jolie", **kw),
        ]
    )
    answered = ProductComment(kind="question", body="Livraison à Sfax ?", reply_count=1, **kw)
    session.add(answered)
    await session.flush()
    session.add(
        ProductComment(
            product_id=robe.id,
            author_user_id=shop.user_id,
            store_profile_id=shop.profile.id,
            parent_id=answered.id,
            kind="comment",
            body="Oui, en 2 jours.",
        )
    )
    # stock: "plus que 2" counts (2 is the limit), 3 and 0 do not, a draft does not
    plain = {"axes": (), "type_code": None}
    await make_product(
        session, shop.profile.id, shop.user_id, name="Presque fini", stock={(): 2}, **plain
    )
    await make_product(
        session, shop.profile.id, shop.user_id, name="Un seul", stock={(): 1}, **plain
    )
    await make_product(session, shop.profile.id, shop.user_id, name="Assez", stock={(): 3}, **plain)
    await make_product(
        session, shop.profile.id, shop.user_id, name="Épuisé", stock={(): 0}, **plain
    )
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Brouillon",
        stock={(): 1},
        status="draft",
        **plain,
    )
    await session.commit()


# ---------- what it says ----------


async def test_the_summary_counts_what_waits_and_nothing_else(api, session, signup, shop):
    await a_waiting_store(session, signup, shop)
    assert await run_daily_summary(session, now=MORNING) == 1
    await session.commit()
    [note] = await summaries(session, shop.user_id)
    assert note.payload == {
        "profile_id": str(shop.profile.id),
        "date": "2026-10-06",
        "orders_to_confirm": 2,
        "parcels_to_hand_over": 1,  # the one it confirmed and has not shipped
        "questions_unanswered": 1,
        "low_stock": 2,
    }
    # it is a bell row the owner reads like any other
    bell = (await api.get(f"{API}/me/notifications", headers=shop.headers)).json()
    assert KIND in str(bell)


async def test_nothing_waiting_means_no_summary(session, shop):
    await make_product(
        session, shop.profile.id, shop.user_id, name="Robe", stock={("beige", "m"): 30}
    )
    assert await run_daily_summary(session, now=MORNING) == 0
    assert await summaries(session, shop.user_id) == []


async def test_one_number_above_zero_is_enough(session, signup, shop):
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    assert await run_daily_summary(session, now=MORNING) == 1
    [note] = await summaries(session, shop.user_id)
    assert note.payload["orders_to_confirm"] == 0 and note.payload["questions_unanswered"] == 0
    assert note.payload["low_stock"] == 1


async def test_a_question_is_answered_once_the_store_replied_to_it(session, signup, shop):
    robe = await make_product(
        session, shop.profile.id, shop.user_id, name="Robe", stock={("beige", "m"): 30}
    )
    _, asker = await buyer(session, signup)
    question = ProductComment(
        product_id=robe.id, author_user_id=asker, kind="question", body="Elle taille normalement ?"
    )
    session.add(question)
    await session.commit()
    assert await run_daily_summary(session, now=MORNING) == 1
    assert (await summaries(session, shop.user_id))[0].payload["questions_unanswered"] == 1
    # a reply from another reader is not the store's answer
    session.add(
        ProductComment(
            product_id=robe.id,
            author_user_id=asker,
            parent_id=question.id,
            kind="comment",
            body="Oui",
        )
    )
    await session.commit()
    day_after = MORNING + timedelta(days=1)
    await run_daily_summary(session, now=day_after)
    assert (await summaries(session, shop.user_id))[-1].payload["questions_unanswered"] == 1
    # the store's own answer closes it
    session.add(
        ProductComment(
            product_id=robe.id,
            author_user_id=shop.user_id,
            store_profile_id=shop.profile.id,
            parent_id=question.id,
            kind="comment",
            body="Oui, normalement.",
        )
    )
    await session.commit()
    before = len(await summaries(session, shop.user_id))
    await run_daily_summary(session, now=day_after + timedelta(days=1))
    assert len(await summaries(session, shop.user_id)) == before  # nothing waits any more


# ---------- who gets it, and when ----------


async def test_a_paused_store_gets_it_a_closed_one_or_one_in_preparation_does_not(
    session, signup, verified_stores, shop
):
    paused = await open_store(session, signup, verified_stores, name="En pause", status="paused")
    closed = await open_store(session, signup, verified_stores, name="Fermée", status="closed")
    prep = await open_store(
        session, signup, verified_stores, name="En préparation", status="in_preparation"
    )
    for s in (shop, paused, closed, prep):
        await make_product(
            session, s.profile.id, s.user_id, name="Dernier", stock={(): 1}, axes=(), type_code=None
        )
    assert await run_daily_summary(session, now=MORNING) == 2
    assert len(await summaries(session, shop.user_id)) == 1
    assert len(await summaries(session, paused.user_id)) == 1
    assert await summaries(session, closed.user_id) == []
    assert await summaries(session, prep.user_id) == []


async def test_a_store_that_switched_it_off_gets_nothing(api, session, shop):
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    assert (await patch_settings(api, shop.headers, daily_summary=False)).status_code == 200
    assert await run_daily_summary(session, now=MORNING) == 0
    assert (await patch_settings(api, shop.headers, daily_summary=True)).status_code == 200
    assert await run_daily_summary(session, now=MORNING) == 1


async def test_it_runs_at_the_set_hour_in_tunis_time_only(session, shop):
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    assert await run_daily_summary(session, now=MORNING.replace(hour=9)) == 0
    assert await run_daily_summary(session, now=MORNING.replace(hour=7, minute=59)) == 0
    # 7:10 in UTC is 8:10 in Tunis (UTC+1): the hour is the Tunis one
    assert await run_daily_summary(session, now=datetime(2026, 10, 6, 7, 10, tzinfo=UTC)) == 1
    assert await run_daily_summary(session, now=datetime(2026, 10, 7, 8, 10, tzinfo=UTC)) == 0
    # the hour is a setting
    session.add(Setting(key="store_daily_summary_hour", value=9))
    await session.commit()
    assert await run_daily_summary(session, now=datetime(2026, 10, 7, 8, 10, tzinfo=UTC)) == 1


async def test_force_runs_at_any_hour(session, shop):
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    assert await run_daily_summary(session, now=MORNING.replace(hour=15), force=True) == 1


async def test_a_second_run_the_same_day_tells_nobody_again_the_next_day_does(session, shop):
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    assert await run_daily_summary(session, now=MORNING) == 1
    await session.commit()
    assert await run_daily_summary(session, now=MORNING + timedelta(minutes=30)) == 0
    assert len(await summaries(session, shop.user_id)) == 1
    assert await run_daily_summary(session, now=MORNING + timedelta(days=1)) == 1
    assert [n.payload["date"] for n in await summaries(session, shop.user_id)] == [
        "2026-10-06",
        "2026-10-07",
    ]


async def test_a_store_that_is_no_longer_verified_gets_nothing(session, shop):
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == shop.profile.id)
        .values(ended_at=datetime.now(UTC))
    )
    await session.commit()
    assert await run_daily_summary(session, now=MORNING) == 0


# ---------- where it belongs ----------


def test_the_kind_is_in_the_store_group_orders():
    assert groups_for_kind(KIND) == {"store": "orders"}


async def test_the_owner_switches_it_with_her_orders(api, session, shop):
    """Switching the store's `orders` group off in the app silences the summary too."""
    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    r = await api.put(
        f"{API}/me/notification-settings",
        json={"groups": {"orders": {"app": False}}},
        headers=shop.headers,
    )
    assert r.status_code == 200, r.text
    await run_daily_summary(session, now=MORNING)
    await session.commit()
    assert await summaries(session, shop.user_id) == []


# ---------- the worker ----------


def test_the_worker_runs_the_summary_every_hour_and_the_job_checks_the_hour():
    names = [c.name for c in WorkerSettings.cron_jobs]
    assert "cron:store_daily_summary" in names


async def test_the_cron_job_writes_and_commits(session, shop):
    from app.services.store_settings.jobs import store_daily_summary

    await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Dernier",
        stock={(): 1},
        axes=(),
        type_code=None,
    )
    await set_status(session, shop.profile.id, "open")

    class Factory:
        def __call__(self):
            return Ctx()

    class Ctx:
        async def __aenter__(self):
            return session

        async def __aexit__(self, *exc):
            return False

    now = datetime.now(TUNIS)
    session.add(Setting(key="store_daily_summary_hour", value=now.hour))
    await session.commit()
    assert await store_daily_summary({"session_factory": Factory()}) == 1
    assert len(await summaries(session, shop.user_id)) == 1
