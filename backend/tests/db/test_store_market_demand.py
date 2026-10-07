"""DSH-6, "La demande" and "Hashtags": what buyers search (and what finds nothing), the sizes people
wait for, saves per category, and the hashtags with their searches. Numbers only: nobody who
searched or who waits is in an answer; a search shows only when typed at least 3 times."""

from datetime import UTC, datetime, timedelta

import pytest

from app.models.catalogue import Product, ProductAlert
from app.models.community import Reaction
from app.models.system import Setting
from app.services.catalogue.hashtags import hashtag_key
from tests.db.store_market_world import (
    API,
    buyer,
    clear_searches,
    log_search,
    open_store,
    product,
    relax_limits,
)

pytestmark = pytest.mark.integration

MARKET = f"{API}/me/store/market"


@pytest.fixture(autouse=True)
async def clean(session):
    await relax_limits(session)
    await clear_searches(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def tab(api, shop) -> dict:
    r = await api.get(MARKET, headers=shop.headers)
    assert r.status_code == 200, r.text
    return r.json()


def pairs(rows: list[dict]) -> list[tuple[str, int]]:
    return [(r["q"], r["n"]) for r in rows]


# ---------- searches ----------


async def test_a_quiet_market_has_nothing_to_show(api, chic):
    d = (await tab(api, chic))["demand"]
    assert d == {"searches": [], "empty": [], "sold_out": [], "saves": []}


async def test_the_most_typed_searches_come_first_and_one_odd_search_never_shows(
    api, session, chic
):
    await log_search(session, "robe lin", times=5)
    await log_search(session, "chemise", times=3)
    await log_search(session, "pantalon", times=2)  # under 3: hidden
    await log_search(session, "mon nom est amira", times=1)
    d = (await tab(api, chic))["demand"]
    assert pairs(d["searches"]) == [("robe lin", 5), ("chemise", 3)]


async def test_the_minimum_is_a_setting(api, session, chic):
    await log_search(session, "pantalon", times=2)
    session.add(Setting(key="demand_min_searches", value=2))
    await session.commit()
    assert pairs((await tab(api, chic))["demand"]["searches"]) == [("pantalon", 2)]


async def test_only_the_last_30_days_count(api, session, chic):
    await log_search(session, "robe lin", times=2, days_ago=2)
    await log_search(session, "robe lin", times=2, days_ago=45)
    assert pairs((await tab(api, chic))["demand"]["searches"]) == []  # 2 in the window
    await log_search(session, "robe lin", times=1, days_ago=29)
    assert pairs((await tab(api, chic))["demand"]["searches"]) == [("robe lin", 3)]


async def test_searches_that_found_nothing(api, session, chic):
    await log_search(session, "robe lin taille xl", results=0, times=4)
    await log_search(session, "chemise", results=3, times=3)
    await log_search(session, "chemise", results=0, times=2)  # 2 empty ones: under 3
    d = (await tab(api, chic))["demand"]
    assert pairs(d["empty"]) == [("robe lin taille xl", 4)]
    assert ("chemise", 5) in pairs(d["searches"])


async def test_the_lists_are_capped(api, session, chic):
    session.add(Setting(key="demand_rows_max", value=2))
    await session.commit()
    for n in range(4):
        await log_search(session, f"mot{n}", times=3 + n)
    assert pairs((await tab(api, chic))["demand"]["searches"]) == [("mot3", 6), ("mot2", 5)]


async def test_no_account_is_behind_a_search(api, session, chic):
    await log_search(session, "robe lin", times=3, governorate_code="tunis")
    d = (await tab(api, chic))["demand"]
    assert set(d["searches"][0]) == {"q", "n"}


# ---------- sold out and waiting ----------


async def alert(session, user_id, item: Product, options=None, **fields):
    session.add(ProductAlert(user_id=user_id, product_id=item.id, options=options, **fields))
    await session.commit()


async def test_sizes_readers_wait_for_are_counted_never_listed(api, session, signup, chic):
    robe = await product(
        session, chic, "Robe lin beige", stock={("beige", "m"): 0, ("beige", "l"): 4}
    )
    for _ in range(2):
        _, reader = await buyer(session, signup)
        await alert(session, reader, robe, {"size_clothes": "m"})
    d = (await tab(api, chic))["demand"]
    assert d["sold_out"] == [
        {
            "product_id": str(robe.id),
            "name": "Robe lin beige",
            "options": {"colour": "beige", "size_clothes": "m"},
            "waiting": 2,
        }
    ]


async def test_an_alert_on_the_whole_product_counts_for_each_sold_out_cell(
    api, session, signup, chic
):
    robe = await product(
        session, chic, "Robe lin beige", stock={("beige", "m"): 0, ("beige", "l"): 0}
    )
    _, reader = await buyer(session, signup)
    await alert(session, reader, robe, None)
    d = (await tab(api, chic))["demand"]
    assert sorted(r["options"]["size_clothes"] for r in d["sold_out"]) == ["l", "m"]
    assert all(r["waiting"] == 1 for r in d["sold_out"])


async def test_told_or_withdrawn_alerts_do_not_wait(api, session, signup, chic):
    robe = await product(session, chic, "Robe lin beige", stock={("beige", "m"): 0})
    now = datetime.now(UTC)
    for fields in ({"notified_at": now}, {"removed_at": now}):
        _, reader = await buyer(session, signup)
        await alert(session, reader, robe, {"size_clothes": "m"}, **fields)
    assert (await tab(api, chic))["demand"]["sold_out"] == []


async def test_a_cell_in_stock_or_nobody_waiting_is_not_listed(api, session, signup, chic):
    robe = await product(
        session, chic, "Robe lin beige", stock={("beige", "m"): 0, ("beige", "l"): 4}
    )
    _, reader = await buyer(session, signup)
    await alert(session, reader, robe, {"size_clothes": "l"})  # l is in stock: no such alert
    assert (await tab(api, chic))["demand"]["sold_out"] == []  # m is out, nobody waits


async def test_the_waiting_of_another_store_is_never_shown(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    theirs = await product(session, other, "Robe lin", stock={("beige", "m"): 0})
    _, reader = await buyer(session, signup)
    await alert(session, reader, theirs, {"size_clothes": "m"})
    assert (await tab(api, chic))["demand"]["sold_out"] == []


# ---------- saves per category ----------


async def save(session, item: Product, user_id, days_ago: float = 0):
    session.add(
        Reaction(
            user_id=user_id,
            target_type="product",
            target_id=item.id,
            kind="save",
            created_at=datetime.now(UTC) - timedelta(days=days_ago),
        )
    )
    await session.commit()


async def three_stores(session, signup, verified_stores, chic):
    stores = [
        await open_store(session, signup, verified_stores, name=f"Shop {n}") for n in range(2)
    ]
    products = [await product(session, chic, "Robe lin beige")]
    for s in stores:
        products.append(await product(session, s, "Robe lin beige"))
    return products


async def test_saves_per_category_when_enough_stores_sell_there(
    api, session, signup, verified_stores, chic
):
    products = await three_stores(session, signup, verified_stores, chic)
    for n, item in enumerate(products):
        _, reader = await buyer(session, signup)
        await save(session, item, reader)
        if n == 0:
            _, other = await buyer(session, signup)
            await save(session, item, other)
    saves = (await tab(api, chic))["demand"]["saves"]
    assert len(saves) == 1
    assert saves[0]["category"]["code"] == "fashion" and saves[0]["n"] == 4
    assert set(saves[0]["category"]["name"]) == {"fr", "ar", "en"}


async def test_a_category_with_too_few_stores_is_left_out(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Shop 0")
    for item in (
        await product(session, chic, "Robe lin beige"),
        await product(session, other, "Robe"),
    ):
        _, reader = await buyer(session, signup)
        await save(session, item, reader)
    assert (await tab(api, chic))["demand"][
        "saves"
    ] == []  # 2 stores: someone's count could be read


async def test_old_saves_and_other_categories_do_not_count(
    api, session, signup, verified_stores, chic
):
    products = await three_stores(session, signup, verified_stores, chic)
    _, reader = await buyer(session, signup)
    await save(session, products[0], reader, days_ago=10)  # before the last 7 days
    assert (await tab(api, chic))["demand"]["saves"] == []
    # A category I do not sell in is not listed, however saved.
    others = [
        await open_store(session, signup, verified_stores, name=f"Beauty {n}") for n in range(3)
    ]
    for s in others:
        item = await product(
            session, s, "Savon", category="beauty", type_code=None, axes=(), stock={(): 3}
        )
        await save(session, item, reader)
    assert (await tab(api, chic))["demand"]["saves"] == []


# ---------- hashtags ----------


async def test_my_hashtags_with_my_products_and_the_markets(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    await product(session, chic, "Robe lin beige", hashtags=["lin", "robe"])
    await product(session, chic, "Chemise lin", hashtags=["lin"])
    await product(session, other, "Robe en lin", hashtags=["lin", "ete"])
    await product(session, other, "Brouillon", hashtags=["lin"], status="draft")  # not shown
    tags = {t["tag"]: t for t in (await tab(api, chic))["tags"]}
    assert (tags["lin"]["mine"], tags["lin"]["market"]) == (2, 3)
    assert (tags["robe"]["mine"], tags["robe"]["market"]) == (1, 1)
    assert "ete" not in tags  # nobody searched it and it is not mine


async def test_the_hashtags_of_my_shop_are_listed_even_without_a_product(
    api, session, signup, verified_stores
):
    shop = await open_store(
        session, signup, verified_stores, name="Chic Store", hashtags=["faitmain"]
    )
    tags = {t["tag"]: t for t in (await tab(api, shop))["tags"]}
    key = hashtag_key("faitmain")  # one key for every spelling (here: "artisanat")
    assert (tags[key]["mine"], tags[key]["market"]) == (0, 0)


async def test_searches_with_a_hashtag_the_last_7_days_against_the_7_before(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    await product(session, other, "Robe en lin", hashtags=["lin"])
    await log_search(session, "robe lin", times=3, days_ago=1)
    await log_search(session, "lin", times=1, days_ago=2)
    await log_search(session, "lin", times=2, days_ago=9)  # the 7 days before
    await log_search(session, "lin", times=5, days_ago=20)  # too old
    tags = {t["tag"]: t for t in (await tab(api, chic))["tags"]}
    assert tags["lin"]["trend"] == {"searches": 4, "previous": 2, "percent": 100}
    assert tags["lin"]["mine"] == 0 and tags["lin"]["market"] == 1  # a popular tag I do not carry


async def test_a_hashtag_with_nothing_before_has_no_percent(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    await product(session, other, "Robe en lin", hashtags=["lin"])
    await log_search(session, "lin", times=2, days_ago=1)
    (tag,) = (await tab(api, chic))["tags"]
    assert tag["trend"] == {"searches": 2, "previous": 0, "percent": None}


async def test_every_spelling_of_a_hashtag_counts_together(
    api, session, signup, verified_stores, chic
):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    await product(session, other, "Robe en lin", hashtags=["lin"])
    await log_search(session, "lin", times=2, days_ago=1)
    await log_search(session, "kattan", times=1, days_ago=1)
    (tag,) = (await tab(api, chic))["tags"]
    assert tag["tag"] == "lin" and tag["trend"]["searches"] == 3


async def test_a_searched_word_nobody_carries_is_not_a_hashtag(api, session, chic):
    await log_search(session, "chaussures", times=5, days_ago=1)
    assert (await tab(api, chic))["tags"] == []


async def test_the_most_searched_hashtags_come_first_and_the_list_is_capped(
    api, session, signup, verified_stores, chic
):
    session.add(Setting(key="store_market_tags_max", value=2))
    await session.commit()
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    await product(session, other, "Mot", hashtags=["alpha", "beta", "gamma"])
    await log_search(session, "alpha", times=1, days_ago=1)
    await log_search(session, "beta", times=3, days_ago=1)
    await log_search(session, "gamma", times=2, days_ago=1)
    assert [t["tag"] for t in (await tab(api, chic))["tags"]] == ["beta", "gamma"]
