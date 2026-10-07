"""DSH-6, "Les prix": the close products of a product (another open store's published product of
the same category with a similar name) and my price against theirs: the median and the position.
Hard rules under test: only public facts of other stores, my own data only; nothing here is the
trust score."""

import pytest
from sqlalchemy import func, update

from app.models.catalogue import Product
from app.models.stores import StoreDetails
from app.models.system import Setting
from app.services.store_market.common import name_words, similarity
from tests.db.store_market_world import (
    API,
    buyer,
    clear_searches,
    code,
    open_store,
    product,
    relax_limits,
)

pytestmark = pytest.mark.integration

MARKET = f"{API}/me/store/market"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)
    await clear_searches(session)  # market_searches is not truncated between tests


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def lina(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Maison Lina")


@pytest.fixture
async def atelier(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Atelier Tunis")


async def get_prices(api, shop) -> list[dict]:
    r = await api.get(MARKET, headers=shop.headers)
    assert r.status_code == 200, r.text
    return r.json()["prices"]


def row(prices: list[dict], item: Product) -> dict:
    return next(p for p in prices if p["product_id"] == str(item.id))


# ---------- how close two names are (pure) ----------


def close(a: str, b: str) -> float:
    return similarity(name_words(a), name_words(b))


def test_the_same_words_are_the_same_name():
    assert close("Robe lin beige", "robe LIN beige") == 1.0
    assert close("Robe lin beige", "Robe en lin") >= 0.5  # "en" is filler


def test_a_plural_or_a_small_slip_is_the_same_word():
    assert close("Robe lin", "Robes lin") == 1.0
    assert close("T-shirt coton", "Tshirt coton") >= 0.5
    assert close("Robe lin", "Veste lin") == pytest.approx(1 / 3)


def test_names_with_nothing_in_common_are_not_close():
    assert close("Robe lin beige", "Canapé trois places") == 0.0
    assert close("", "Robe") == 0.0


def test_a_name_made_of_short_words_keeps_them():
    assert name_words("TV") == ["tv"]
    assert close("TV", "TV") == 1.0


# ---------- the gate ----------


async def test_only_the_verified_store_owner_reads_the_tab(api, session, signup):
    assert (await api.get(MARKET)).status_code == 401
    headers, _ = await buyer(session, signup)
    r = await api.get(MARKET, headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")
    for path in ("watch", "stock", "releases"):
        r = await api.get(f"{API}/me/store/{path}", headers=headers)
        assert (r.status_code, code(r)) == (404, "no_store")


# ---------- the close products ----------


async def test_a_store_alone_has_no_close_product(api, session, chic):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    p = row(await get_prices(api, chic), robe)
    assert p["price"] == "89.000"
    assert (p["close"], p["median"], p["position"], p["n"]) == ([], None, None, 0)


async def test_close_products_of_other_open_stores_with_their_store_and_price(
    api, session, chic, lina, atelier
):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    await product(session, lina, "Robe en lin terracotta", price="85.000")
    await product(session, atelier, "Robe chemise lin", price="99.000")
    await product(session, atelier, "Chemise rayée", price="40.000")  # not close
    p = row(await get_prices(api, chic), robe)
    assert p["n"] == 2
    got = {c["name"]: c for c in p["close"]}
    assert set(got) == {"Robe en lin terracotta", "Robe chemise lin"}
    assert got["Robe en lin terracotta"]["store"] == {"name": "Maison Lina", "slug": "maison-lina"}
    assert got["Robe en lin terracotta"]["price"] == "85.000"
    assert set(got["Robe chemise lin"]) == {"product_id", "name", "store", "price"}


async def test_the_closest_comes_first_then_the_cheapest(api, session, chic, lina, atelier):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    await product(session, lina, "Robe lin beige", price="95.000")  # the same name
    await product(session, atelier, "Robe lin", price="70.000")  # 2 words of 3
    await product(session, atelier, "Robe lin noire", price="60.000")  # 2 of 4
    close_ = row(await get_prices(api, chic), robe)["close"]
    assert [c["price"] for c in close_] == ["95.000", "70.000", "60.000"]


async def test_my_own_products_are_not_my_close_products(api, session, chic):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    await product(session, chic, "Robe lin noire", price="80.000")
    assert row(await get_prices(api, chic), robe)["close"] == []


async def test_only_published_products_of_open_verified_stores_count(
    api, session, signup, verified_stores, chic
):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    paused = await open_store(session, signup, verified_stores, name="Pause Shop", status="paused")
    closed = await open_store(session, signup, verified_stores, name="Closed Shop", status="closed")
    shop = await open_store(session, signup, verified_stores, name="Draft Shop")
    await product(session, paused, "Robe lin beige", price="50.000")  # paused store
    await product(session, closed, "Robe lin beige", price="50.000")  # closed store
    await product(session, shop, "Robe lin beige", price="50.000", status="draft")  # a draft
    gone = await product(session, shop, "Robe lin beige", price="50.000")
    await session.execute(
        update(Product).where(Product.id == gone.id).values(status="removed", removed_at=func.now())
    )
    await session.commit()
    assert row(await get_prices(api, chic), robe)["close"] == []


async def test_a_store_that_lost_its_verification_is_not_listed(api, session, chic, lina):
    from app.models.ownership import OwnershipPeriod

    robe = await product(session, chic, "Robe lin beige", price="89.000")
    await product(session, lina, "Robe lin beige", price="50.000")
    assert row(await get_prices(api, chic), robe)["n"] == 1
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == lina.profile.id)
        .values(ended_at=func.now())
    )
    await session.commit()
    assert row(await get_prices(api, chic), robe)["n"] == 0


async def test_only_the_same_category_is_close(api, session, chic, lina):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    await product(
        session,
        lina,
        "Robe lin beige",
        price="20.000",
        category="beauty",
        type_code=None,
        axes=(),
        stock={(): 3},
    )
    assert row(await get_prices(api, chic), robe)["close"] == []


async def test_a_promotion_price_is_the_price_now(api, session, chic, lina):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    cheap = await product(session, lina, "Robe lin beige", price="95.000")
    await session.execute(
        update(Product)
        .where(Product.id == cheap.id)
        .values(promo_price="70.000", promo_ends_at=None)
    )
    await session.commit()
    p = row(await get_prices(api, chic), robe)
    assert p["close"][0]["price"] == "70.000"
    await session.execute(update(Product).where(Product.id == robe.id).values(promo_price="60.000"))
    await session.commit()
    assert row(await get_prices(api, chic), robe)["price"] == "60.000"


async def test_at_most_close_products_max_per_product(api, session, signup, verified_stores, chic):
    session.add(Setting(key="close_products_max", value=2))
    await session.commit()
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    for n in range(4):
        other = await open_store(session, signup, verified_stores, name=f"Shop {n}")
        await product(session, other, "Robe lin beige", price=f"{50 + n}.000")
    p = row(await get_prices(api, chic), robe)
    assert p["n"] == 2 and len(p["close"]) == 2


async def test_the_minimum_similarity_is_a_setting(api, session, chic, lina):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    await product(session, lina, "Robe lin noire", price="60.000")  # 2 words of 4: 0.5
    assert row(await get_prices(api, chic), robe)["n"] == 1
    session.add(Setting(key="close_products_min_similarity", value=0.8))
    await session.commit()
    assert row(await get_prices(api, chic), robe)["n"] == 0


# ---------- the median and the position ----------


async def test_below_around_above_the_median(api, session, signup, verified_stores, chic):
    low = await product(session, chic, "Robe lin beige", price="50.000")
    mid = await product(session, chic, "Robe lin beige", price="82.000")
    high = await product(session, chic, "Robe lin beige", price="120.000")
    for n, price in enumerate(("80.000", "90.000", "70.000")):
        other = await open_store(session, signup, verified_stores, name=f"Shop {n}")
        await product(session, other, "Robe lin beige", price=price)
    prices = await get_prices(api, chic)
    for item, position in ((low, "below"), (mid, "around"), (high, "above")):
        p = row(prices, item)
        assert (p["median"], p["position"], p["n"]) == ("80.000", position, 3)


async def test_the_median_of_an_even_number_is_the_mean_of_the_middle_two(
    api, session, signup, verified_stores, chic
):
    robe = await product(session, chic, "Robe lin beige", price="80.000")
    for n, price in enumerate(("70.000", "90.000")):
        other = await open_store(session, signup, verified_stores, name=f"Shop {n}")
        await product(session, other, "Robe lin beige", price=price)
    p = row(await get_prices(api, chic), robe)
    assert (p["median"], p["position"]) == ("80.000", "around")


async def test_around_is_a_setting(api, session, chic, lina):
    robe = await product(session, chic, "Robe lin beige", price="84.000")
    await product(session, lina, "Robe lin beige", price="80.000")  # +5 %: around
    assert row(await get_prices(api, chic), robe)["position"] == "around"
    session.add(Setting(key="store_market_around_percent", value=2))
    await session.commit()
    assert row(await get_prices(api, chic), robe)["position"] == "above"


# ---------- what is listed, and what is hidden ----------


async def test_only_my_published_products_are_priced_and_only_mine(api, session, chic, lina):
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    draft = await product(session, chic, "Brouillon", price="10.000", status="draft")
    theirs = await product(session, lina, "Robe lin beige", price="85.000")
    prices = await get_prices(api, chic)
    ids = {p["product_id"] for p in prices}
    assert ids == {str(robe.id)}
    assert str(draft.id) not in ids and str(theirs.id) not in ids


async def test_a_closed_stores_own_tab_still_reads_its_prices(api, session, chic):
    """Nothing hides a store's own data from it: a paused store still sees its prices."""
    robe = await product(session, chic, "Robe lin beige", price="89.000")
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(status="paused")
    )
    await session.commit()
    assert row(await get_prices(api, chic), robe)["price"] == "89.000"


async def test_no_field_is_the_trust_score_or_a_label(api, session, chic, lina):
    await product(session, chic, "Robe lin beige", price="89.000")
    await product(session, lina, "Robe lin beige", price="85.000")
    r = await api.get(MARKET, headers=chic.headers)
    text = r.text.lower()
    for word in ("score", "scammer", "fraud", "guilty", "recommended"):
        assert word not in text
