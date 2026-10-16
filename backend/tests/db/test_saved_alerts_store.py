"""The store's extras on the saved page (SAV-4): "Prix à suivre" (the products of other stores the
store saved, with their price history and its own nearest product) and "Chez vous" (how many times
its own products were saved this week).

Hard rules under test: only a verified store (one gate for both routes); "Prix à suivre" shows only
what any buyer sees, never the store's own products and never a product the Marché does not show;
"Chez vous" holds counts only, never who saved; the week is the last 7 Tunis days."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, update

from app.models.catalogue import Product
from app.models.community import Reaction
from app.models.system import Setting
from app.models.users import User
from app.services.community.week import week_start
from app.services.saved_alerts.saves_week import saves_this_week
from app.services.saved_alerts.watch import nearest, price_points
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store, relax_limits
from tests.db.saved_alerts_world import (
    SAVES_WEEK,
    WATCH,
    change_price,
    save_product,
    start_promo,
)
from tests.db.test_store_setup import unverified_store

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    """The store that watches (its own products: a dress, a shirt, a table)."""
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def mode(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Mode Sfax")


async def mk(session, shop, name, price, *, category="fashion", **fields) -> Product:
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name=name,
        description="Un bel article.",
        category=category,
        type_code=fields.pop("type_code", None),
        price=price,
        hashtags=fields.pop("tags", []),
        **fields,
    )


@pytest.fixture
async def own(session, chic):
    """Chic's own published products."""
    return {
        "dress": await mk(session, chic, "Robe lin", "89.000"),
        "shirt": await mk(session, chic, "Chemise lin", "65.000"),
        "table": await mk(
            session, chic, "Table basse", "240.000", category="home", axes=(), stock={(): 3}
        ),
    }


@pytest.fixture
async def theirs(session, mode):
    """Mode Sfax's products: a jacket, jeans (fashion), a basket (home), a phone (electronics)."""
    return {
        "veste": await mk(session, mode, "Veste en jean", "110.000"),
        "jean": await mk(session, mode, "Jean droit", "95.000"),
        "panier": await mk(
            session, mode, "Panier osier", "35.000", category="home", axes=(), stock={(): 4}
        ),
        "phone": await mk(
            session, mode, "Téléphone", "890.000", category="electronics", axes=(), stock={(): 2}
        ),
    }


# ---------- who: one gate for both routes ----------


async def test_every_route_needs_a_session(api):
    assert (await api.get(WATCH)).status_code == 401
    assert (await api.get(SAVES_WEEK)).status_code == 401


async def test_a_buyer_has_no_store(api, session, signup):
    headers, _ = await buyer(session, signup)
    for url in (WATCH, SAVES_WEEK):
        r = await api.get(url, headers=headers)
        assert r.status_code == 404 and code(r) == "no_store", url


@pytest.mark.parametrize("kind", ["page", "here"])
async def test_a_store_not_verified_yet_is_refused(api, session, signup, kind):
    headers, _, _ = await unverified_store(kind, signup, session)
    for url in (WATCH, SAVES_WEEK):
        r = await api.get(url, headers=headers)
        assert r.status_code == 403 and code(r) == "store_not_verified", (kind, url)


# ---------- Prix à suivre ----------


async def watch(api, chic) -> list[dict]:
    r = await api.get(WATCH, headers=chic.headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def test_nothing_saved_is_an_empty_list(api, chic, own, theirs):
    assert await watch(api, chic) == []


async def test_only_the_products_of_other_stores_it_saved(api, session, chic, mode, own, theirs):
    now = datetime.now(UTC)
    await save_product(session, chic.user_id, theirs["veste"], saved_at=now - timedelta(days=3))
    await save_product(session, chic.user_id, theirs["jean"], saved_at=now - timedelta(days=1))
    await save_product(session, chic.user_id, own["dress"])  # its own product: not "to follow"
    # Saved by someone else: not this store's.
    await save_product(session, mode.user_id, own["shirt"])
    items = await watch(api, chic)
    assert [i["product"]["name"] for i in items] == ["Jean droit", "Veste en jean"]  # newest saved
    assert {i["product"]["store"]["name"] for i in items} == {"Mode Sfax"}
    assert all(i["product"]["viewer"]["saved"] is True for i in items)
    assert set(items[0]) == {"product", "price_history", "nearest_own"}  # nothing about who


async def test_a_buyers_saves_are_not_the_stores(api, session, signup, chic, own, theirs):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, theirs["veste"])
    assert await watch(api, chic) == []


async def test_what_the_marche_no_longer_shows_drops_out(api, session, chic, own, theirs):
    await save_product(session, chic.user_id, theirs["veste"])
    await save_product(session, chic.user_id, theirs["jean"])
    await session.execute(
        update(Product).where(Product.id == theirs["veste"].id).values(status="paused")
    )
    await session.execute(
        update(Product).where(Product.id == theirs["jean"].id).values(removed_at=datetime.now(UTC))
    )
    await session.commit()
    assert await watch(api, chic) == []
    await session.execute(
        update(Product).where(Product.id == theirs["veste"].id).values(status="published")
    )
    await session.commit()
    assert [i["product"]["name"] for i in await watch(api, chic)] == ["Veste en jean"]


async def test_the_list_is_capped_by_the_setting(api, session, chic, own, theirs):
    session.add(Setting(key="saved_watch_max_items", value=1))
    now = datetime.now(UTC)
    await save_product(session, chic.user_id, theirs["veste"], saved_at=now - timedelta(days=2))
    await save_product(session, chic.user_id, theirs["jean"], saved_at=now - timedelta(days=1))
    assert [i["product"]["name"] for i in await watch(api, chic)] == ["Jean droit"]


async def test_the_price_history_is_oldest_first_and_ends_at_today(api, session, chic, own, theirs):
    veste = theirs["veste"]
    now = datetime.now(UTC)
    await session.execute(
        update(Product).where(Product.id == veste.id).values(published_at=now - timedelta(days=10))
    )
    await session.commit()
    await change_price(session, veste, "99.000", when=now - timedelta(days=2))
    await change_price(session, veste, "95.000", when=now - timedelta(days=1))
    await save_product(session, chic.user_id, veste)
    (item,) = await watch(api, chic)
    history = item["price_history"]
    assert [h["price"] for h in history] == ["110.000", "99.000", "95.000"]
    assert [h["at"] for h in history] == sorted(h["at"] for h in history)
    assert history[-1]["price"] == item["product"]["price"] == "95.000"  # today's price closes it


async def test_a_product_never_changed_has_one_price(api, session, chic, own, theirs):
    await save_product(session, chic.user_id, theirs["jean"])
    (item,) = await watch(api, chic)
    assert [h["price"] for h in item["price_history"]] == ["95.000"]


async def test_a_promotion_closes_the_history_with_its_price(api, session, chic, own, theirs):
    await save_product(session, chic.user_id, theirs["jean"])
    await start_promo(session, theirs["jean"], "80.000")
    (item,) = await watch(api, chic)
    assert [h["price"] for h in item["price_history"]] == ["95.000", "80.000"]
    assert item["product"]["promo_price"] == "80.000"


async def test_the_history_keeps_the_latest_points_only(api, session, chic, own, theirs):
    session.add(Setting(key="saved_watch_history_max", value=2))
    veste = theirs["veste"]
    await save_product(session, chic.user_id, veste)
    for price in ("105.000", "100.000", "99.000"):
        await change_price(session, veste, price)
    (item,) = await watch(api, chic)
    assert [h["price"] for h in item["price_history"]] == ["100.000", "99.000"]


async def test_the_nearest_own_product_is_the_same_category_at_the_closest_price(
    api, session, chic, own, theirs
):
    for key in ("veste", "jean", "panier", "phone"):
        await save_product(session, chic.user_id, theirs[key])
    items = {i["product"]["name"]: i["nearest_own"] for i in await watch(api, chic)}
    assert items["Veste en jean"] == {
        "id": str(own["dress"].id),
        "name": "Robe lin",
        "price": "89.000",
    }
    assert items["Jean droit"]["id"] == str(own["dress"].id)  # 89 is closer to 95 than 65 is
    assert items["Panier osier"]["id"] == str(own["table"].id)  # the only home product it has
    assert items["Téléphone"] is None  # nothing in electronics: null, never another category


async def test_the_nearest_ignores_what_is_not_published_and_follows_the_price_now(
    api, session, chic, own, theirs
):
    await save_product(session, chic.user_id, theirs["jean"])  # 95
    await session.execute(
        update(Product).where(Product.id == own["dress"].id).values(status="paused")
    )
    await session.commit()
    (item,) = await watch(api, chic)
    assert item["nearest_own"]["id"] == str(own["shirt"].id)  # the dress is paused
    await session.execute(
        update(Product).where(Product.id == own["dress"].id).values(status="published")
    )
    await session.commit()
    (item,) = await watch(api, chic)
    assert item["nearest_own"]["id"] == str(own["dress"].id)  # 89 is the closest to 95
    # On promotion at 60 the dress costs 60 now: farther from 95 than the shirt at 65.
    await start_promo(session, own["dress"], "60.000")
    (item,) = await watch(api, chic)
    assert item["nearest_own"] == {
        "id": str(own["shirt"].id),
        "name": "Chemise lin",
        "price": "65.000",
    }
    await start_promo(session, own["shirt"], "40.000")  # and the price shown is the price now
    await save_product(session, chic.user_id, theirs["veste"])  # 110
    items = {i["product"]["name"]: i["nearest_own"] for i in await watch(api, chic)}
    assert items["Veste en jean"]["price"] == "60.000"  # the dress at its promotion price


async def test_a_tie_goes_to_the_newest_own_product(api, session, chic, mode):
    cheap = await mk(session, chic, "Jupe", "80.000")
    dear = await mk(session, chic, "Veste", "100.000")
    await session.execute(
        update(Product)
        .where(Product.id == cheap.id)
        .values(published_at=datetime.now(UTC) - timedelta(days=5))
    )
    await session.commit()
    middle = await mk(session, mode, "Manteau", "90.000")
    await save_product(session, chic.user_id, middle)
    (item,) = await watch(api, chic)
    assert item["nearest_own"]["id"] == str(dear.id)  # 80 and 100 are as far: the newest wins


def test_nearest_and_price_points_are_pure_reads():
    product = Product(
        id=uuid.uuid4(),
        category_code="fashion",
        price=95,
        published_at=datetime(2026, 9, 1, tzinfo=UTC),
        created_at=datetime(2026, 8, 30, tzinfo=UTC),
    )
    assert nearest(product, []) is None
    assert price_points(product, [], None, 8) == [(datetime(2026, 9, 1, tzinfo=UTC), 95)]
    # A product with no price yet has no history and no nearest product.
    draft = Product(
        id=uuid.uuid4(), category_code="fashion", price=None, created_at=datetime.now(UTC)
    )
    assert price_points(draft, [], None, 8) == [] and nearest(draft, []) is None


# ---------- Chez vous ----------


async def saves_week(api, chic) -> dict:
    r = await api.get(SAVES_WEEK, headers=chic.headers)
    assert r.status_code == 200, r.text
    return r.json()


async def test_nothing_saved_this_week(api, chic, own):
    out = await saves_week(api, chic)
    assert out["saves"] == 0 and out["by_product"] == []
    assert out["week_start"] == week_start()[0].isoformat()


async def test_saves_of_this_week_are_counted_per_product(
    api, session, signup, chic, mode, own, theirs
):
    now = datetime.now(UTC)
    buyers = [(await buyer(session, signup))[1] for _ in range(4)]
    await save_product(
        session, buyers[0], own["dress"], saved_at=now - timedelta(days=2), detail=False
    )
    await save_product(session, buyers[1], own["dress"], detail=False)
    await save_product(
        session, buyers[2], own["shirt"], saved_at=now - timedelta(days=1), detail=False
    )
    await save_product(
        session, buyers[3], own["table"], saved_at=now - timedelta(days=10), detail=False
    )
    await save_product(session, chic.user_id, own["dress"], detail=False)  # its own: not counted
    await save_product(session, buyers[0], theirs["veste"], detail=False)  # another store's
    out = await saves_week(api, chic)
    assert out["saves"] == 3
    assert out["by_product"] == [
        {"product_id": str(own["dress"].id), "name": "Robe lin", "saves": 2},
        {"product_id": str(own["shirt"].id), "name": "Chemise lin", "saves": 1},
    ]  # the table was saved 10 days ago: not this week


async def test_the_week_before_is_counted_the_same_way(
    api, session, signup, chic, mode, own, theirs
):
    """The band's change ("+9"): the saves of the 7 days before this week, of its own products,
    never its own account's, never another store's; older ones count in neither week."""
    _, start = week_start()
    buyers = [(await buyer(session, signup))[1] for _ in range(4)]
    await save_product(session, buyers[0], own["dress"], detail=False)  # this week
    await save_product(
        session, buyers[1], own["dress"], saved_at=start - timedelta(days=2), detail=False
    )
    await save_product(
        session, buyers[2], own["shirt"], saved_at=start - timedelta(days=6), detail=False
    )
    await save_product(
        session, buyers[3], own["table"], saved_at=start - timedelta(days=9), detail=False
    )  # two weeks ago: in neither
    await save_product(
        session, chic.user_id, own["shirt"], saved_at=start - timedelta(days=1), detail=False
    )  # its own: never counted
    await save_product(
        session, buyers[0], theirs["veste"], saved_at=start - timedelta(days=1), detail=False
    )  # another store's product
    out = await saves_week(api, chic)
    assert out["saves"] == 1 and out["saves_previous_week"] == 2
    assert out["by_product"] == [
        {"product_id": str(own["dress"].id), "name": "Robe lin", "saves": 1}
    ]


async def test_counts_only_never_who(api, session, signup, chic, own):
    ids = [(await buyer(session, signup))[1] for _ in range(3)]
    for user_id in ids:
        await save_product(session, user_id, own["dress"], detail=False)
    r = await api.get(SAVES_WEEK, headers=chic.headers)
    assert r.json()["saves"] == 3
    assert set(r.json()) == {"week_start", "saves", "saves_previous_week", "by_product"}
    assert set(r.json()["by_product"][0]) == {"product_id", "name", "saves"}
    assert not any(str(i) in r.text for i in ids)  # no account is named anywhere


async def test_the_week_is_the_last_seven_tunis_days(api, session, signup, chic, own):
    first, start = week_start()
    inside, outside = (await buyer(session, signup))[1], (await buyer(session, signup))[1]
    await save_product(session, inside, own["dress"], saved_at=start, detail=False)
    await save_product(
        session, outside, own["dress"], saved_at=start - timedelta(minutes=1), detail=False
    )
    out = await saves_week(api, chic)
    assert out["week_start"] == first.isoformat() and out["saves"] == 1


async def test_an_unsaved_product_and_a_removed_one_are_not_counted(
    api, session, signup, chic, own
):
    a, b, c = [(await buyer(session, signup))[1] for _ in range(3)]
    await save_product(session, a, own["dress"], detail=False)
    await save_product(session, b, own["dress"], detail=False)
    await save_product(session, c, own["shirt"], detail=False)
    await session.execute(delete(Reaction).where(Reaction.user_id == b))  # b took it back
    await session.execute(
        update(Product).where(Product.id == own["shirt"].id).values(removed_at=datetime.now(UTC))
    )
    await session.commit()
    out = await saves_week(api, chic)
    assert out["saves"] == 1 and [p["name"] for p in out["by_product"]] == ["Robe lin"]


async def test_the_products_named_are_capped_but_not_the_total(api, session, signup, chic, own):
    session.add(Setting(key="saved_saves_week_products_max", value=1))
    a, b, c = [(await buyer(session, signup))[1] for _ in range(3)]
    await save_product(session, a, own["dress"], detail=False)
    await save_product(session, b, own["dress"], detail=False)
    await save_product(session, c, own["shirt"], detail=False)
    out = await saves_week(api, chic)
    assert out["saves"] == 3 and [p["name"] for p in out["by_product"]] == ["Robe lin"]


async def test_equal_counts_are_ordered_by_name(api, session, signup, chic, own):
    a, b = [(await buyer(session, signup))[1] for _ in range(2)]
    await save_product(session, a, own["shirt"], detail=False)
    await save_product(session, b, own["dress"], detail=False)
    out = await saves_week(api, chic)
    assert [p["name"] for p in out["by_product"]] == ["Chemise lin", "Robe lin"]  # not a ranking


async def test_the_service_answers_for_the_store_of_the_caller(
    session, signup, chic, mode, own, theirs
):
    _, user_id = await buyer(session, signup)
    await save_product(session, user_id, theirs["veste"], detail=False)  # Mode Sfax's product
    mine = await session.get(User, chic.user_id)
    other = await session.get(User, mode.user_id)
    assert (await saves_this_week(session, mine)).saves == 0
    assert (await saves_this_week(session, other)).saves == 1
