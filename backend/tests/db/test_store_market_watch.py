"""DSH-7, "Veille": the stores the owner follows (the follow of the store page) and the public
events of their products over the last 30 days: added, price changed (from, to), back in stock,
sold out; which of my products each one is close to. Public facts of other stores only."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, update

from app.models.catalogue import Product, ProductEvent
from app.models.community import StoreFollow
from app.models.system import Setting
from tests.db.store_market_world import API, code, open_store, relax_limits
from tests.db.store_market_world import product as make_product

pytestmark = pytest.mark.integration

WATCH = f"{API}/me/store/watch"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def lina(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Maison Lina")


async def product(session, shop, name: str, price: str = "80.000", **fields) -> Product:
    """A product with a clean history: the events of a test are the ones it writes."""
    item = await make_product(session, shop, name, price, **fields)
    await session.execute(delete(ProductEvent).where(ProductEvent.product_id == item.id))
    await session.commit()
    return item


async def follow(session, owner, store, days_ago: float = 0) -> None:
    session.add(
        StoreFollow(
            user_id=owner.user_id,
            profile_id=store.profile.id,
            created_at=datetime.now(UTC) - timedelta(days=days_ago),
        )
    )
    await session.commit()


async def happen(session, item: Product, kind: str, data=None, days_ago: float = 0):
    session.add(
        ProductEvent(
            product_id=item.id,
            kind=kind,
            data=data or {},
            created_at=datetime.now(UTC) - timedelta(days=days_ago, minutes=1),
        )
    )
    await session.commit()


async def watch(api, shop) -> dict:
    r = await api.get(WATCH, headers=shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- the stores ----------


async def test_nothing_followed_nothing_watched(api, chic):
    assert await watch(api, chic) == {"stores": [], "events": []}


async def test_the_stores_i_follow_with_their_name_and_slug(
    api, session, signup, verified_stores, chic, lina
):
    atelier = await open_store(session, signup, verified_stores, name="Atelier Tunis")
    await follow(session, chic, lina, days_ago=5)
    await follow(session, chic, atelier, days_ago=1)
    w = await watch(api, chic)
    assert [(s["name"], s["slug"]) for s in w["stores"]] == [
        ("Atelier Tunis", "atelier-tunis"),
        ("Maison Lina", "maison-lina"),
    ]
    assert set(w["stores"][0]) == {"profile_id", "name", "slug", "since"}
    assert w["stores"][0]["profile_id"] == str(atelier.profile.id)


async def test_a_store_follows_nobody_by_being_seen(api, session, chic, lina):
    """Someone else's follows are theirs: only mine are listed."""
    await follow(session, lina, chic)
    assert (await watch(api, chic))["stores"] == []


async def test_my_own_store_is_not_watched(api, session, chic):
    await follow(session, chic, chic)
    assert await watch(api, chic) == {"stores": [], "events": []}


# ---------- the events ----------


async def test_the_events_of_a_followed_store_newest_first(api, session, chic, lina):
    await follow(session, chic, lina)
    robe = await product(session, lina, "Robe en lin terracotta", price="85.000")
    await happen(session, robe, "published", days_ago=6)
    await happen(session, robe, "price_changed", {"old": "95.000", "new": "85.000"}, days_ago=3)
    await happen(session, robe, "sold_out", {"options": {"size_clothes": "m"}}, days_ago=2)
    await happen(session, robe, "back_in_stock", {"options": {"size_clothes": "m"}}, days_ago=1)
    events = (await watch(api, chic))["events"]
    assert [e["kind"] for e in events] == ["back_in_stock", "sold_out", "price_changed", "added"]
    price = events[2]
    assert (price["from"], price["to"]) == ("95.000", "85.000")
    assert price["store"] == {"name": "Maison Lina", "slug": "maison-lina"}
    assert price["product"] == {"id": str(robe.id), "name": "Robe en lin terracotta"}
    assert (events[0]["from"], events[0]["to"]) == (None, None)
    assert set(price) == {"store", "product", "kind", "from", "to", "at", "close_to"}


async def test_a_store_i_do_not_follow_tells_nothing(api, session, chic, lina):
    robe = await product(session, lina, "Robe en lin", price="85.000")
    await happen(session, robe, "price_changed", {"old": "95.000", "new": "85.000"})
    assert (await watch(api, chic))["events"] == []


async def test_only_the_last_30_days(api, session, chic, lina):
    await follow(session, chic, lina)
    robe = await product(session, lina, "Robe en lin", price="85.000")
    await happen(session, robe, "sold_out", days_ago=29)
    await happen(session, robe, "back_in_stock", days_ago=40)
    assert [e["kind"] for e in (await watch(api, chic))["events"]] == ["sold_out"]


async def test_a_promotion_is_a_price_that_moved(api, session, chic, lina):
    await follow(session, chic, lina)
    robe = await product(session, lina, "Robe en lin", price="85.000")
    await happen(
        session, robe, "promo_started", {"price": "85.000", "promo_price": "70.000"}, days_ago=3
    )
    await happen(
        session,
        robe,
        "promo_ended",
        {"price": "85.000", "promo_price": "70.000", "reason": "ended"},
        days_ago=1,
    )
    await happen(  # replaced by another promotion: the new one tells it
        session,
        robe,
        "promo_ended",
        {"price": "85.000", "promo_price": "70.000", "reason": "replaced"},
        days_ago=2,
    )
    events = (await watch(api, chic))["events"]
    assert [(e["kind"], e["from"], e["to"]) for e in events] == [
        ("price_changed", "70.000", "85.000"),
        ("price_changed", "85.000", "70.000"),
    ]


async def test_what_the_watch_does_not_tell_is_left_out(api, session, chic, lina):
    await follow(session, chic, lina)
    robe = await product(session, lina, "Robe en lin", price="85.000")
    for kind in ("added", "paused", "resumed", "submitted", "stock_received", "removed"):
        await happen(session, robe, kind)
    assert (await watch(api, chic))["events"] == []


async def test_only_products_the_marche_shows_now(
    api, session, signup, verified_stores, chic, lina
):
    await follow(session, chic, lina)
    shown = await product(session, lina, "Robe en lin", price="85.000")
    paused = await product(session, lina, "Veste en lin", price="85.000")
    draft = await product(session, lina, "Jupe en lin", price="85.000", status="draft")
    for item in (shown, paused, draft):
        await happen(session, item, "price_changed", {"old": "95.000", "new": "85.000"})
    await session.execute(update(Product).where(Product.id == paused.id).values(status="paused"))
    await session.commit()
    events = (await watch(api, chic))["events"]
    assert [e["product"]["id"] for e in events] == [str(shown.id)]


async def test_a_store_that_is_not_listed_tells_nothing(api, session, chic, lina):
    from app.models.stores import StoreDetails

    await follow(session, chic, lina)
    robe = await product(session, lina, "Robe en lin", price="85.000")
    await happen(session, robe, "sold_out")
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == lina.profile.id)
        .values(status="closed")
    )
    await session.commit()
    assert (await watch(api, chic))["events"] == []
    assert len((await watch(api, chic))["stores"]) == 1  # still followed


async def test_the_events_are_capped(api, session, chic, lina):
    session.add(Setting(key="store_watch_events_max", value=2))
    await session.commit()
    await follow(session, chic, lina)
    robe = await product(session, lina, "Robe en lin", price="85.000")
    for days in (1, 2, 3, 4):
        await happen(session, robe, "sold_out", days_ago=days)
    assert len((await watch(api, chic))["events"]) == 2


# ---------- close to mine ----------


async def test_an_event_says_which_of_my_products_it_is_close_to(api, session, chic, lina):
    await follow(session, chic, lina)
    mine = await product(session, chic, "Robe lin beige", price="89.000")
    await product(
        session, chic, "Canapé trois places", price="900.000", category="home", type_code=None
    )
    close = await product(session, lina, "Robe en lin terracotta", price="85.000")
    far = await product(session, lina, "Chemise rayée", price="40.000")
    await happen(session, close, "sold_out")
    await happen(session, far, "sold_out")
    events = {e["product"]["id"]: e for e in (await watch(api, chic))["events"]}
    assert events[str(close.id)]["close_to"] == [str(mine.id)]
    assert events[str(far.id)]["close_to"] == []


async def test_a_draft_of_mine_is_not_a_product_it_is_close_to(api, session, chic, lina):
    await follow(session, chic, lina)
    await product(session, chic, "Robe lin beige", price="89.000", status="draft")
    close = await product(session, lina, "Robe lin beige", price="85.000")
    await happen(session, close, "sold_out")
    assert (await watch(api, chic))["events"][0]["close_to"] == []


async def test_the_watch_is_for_the_verified_store_owner(api, session, signup):
    from tests.db.store_market_world import buyer

    assert (await api.get(WATCH)).status_code == 401
    headers, _ = await buyer(session, signup)
    r = await api.get(WATCH, headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")
