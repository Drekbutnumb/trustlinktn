"""B1, "Vous et votre catégorie" (`GET /me/store/market/bench`): the store's reply time, delivery
days and "comme sur la photo" share against the median, the 10th and the 90th percentile of the
other stores of its category. Hard rules under test: under 5 stores shows no median, low or high
(the store's own number stays); only verified, open stores with a finished Marché order in the last
90 days count; never another store's name or number; nothing here is the trust score."""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.models.catalogue import Product
from app.models.stores import StoreDetails
from app.models.system import Setting
from app.services.store_market.bench import percentile, spread
from tests.db.numbers_world import (
    BENCH,
    Sale,
    bench_store,
    buyer,
    code,
    get_bench,
    open_store,
    relax_limits,
    row_of,
    set_status,
    unverify,
)

pytestmark = pytest.mark.integration

# Three finished orders per store, each with its conversation: the reply time of the store is the
# same wait every time, so its median is that wait.
THREE = 3


def sales(days: float, wait: int | None, answers: tuple[bool, ...] = ()) -> list[Sale]:
    """Three orders (more when there are more answers) of `days` days, store reply after `wait`."""
    answered = list(answers) + [None] * max(THREE - len(answers), 0)
    return [Sale(days=days, wait=wait, answer=answer) for answer in answered]


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)
    session.add(Setting(key="bench_cache_seconds", value=0))  # no cache, unless a test wants it
    await session.commit()


@pytest.fixture
async def shopper(session, signup):
    return await buyer(session, signup)


@pytest.fixture
async def category(session, signup, verified_stores, shopper):
    """Chic Store (me) and five stores of fashion with known numbers:

    reply (min):   me 60, others 30, 90, 120, 180, 240        -> median 105, low 45, high 210
    delivery (d):  me 2, others 1, 2, 3, 4, 5                 -> median 2.5, low 1.5, high 4.5
    pictured (%):  me 50, others 100, 100, 50, 0, 100         -> median 75, low 25, high 100
    """
    _, buyer_id = shopper
    me = await bench_store(
        session, signup, verified_stores, buyer_id, "Chic Store", sales(2, 60, (True, False))
    )
    others = [
        ("Maison Lina", 1, 30, (True, True)),
        ("Atelier Tunis", 2, 90, (True, True)),
        ("Boutique Nour", 3, 120, (True, False)),
        ("Souk Mode", 4, 180, (False, False)),
        ("Dar Yasmine", 5, 240, (True, True)),
    ]
    shops = [
        await bench_store(session, signup, verified_stores, buyer_id, name, sales(d, w, a))
        for name, d, w, a in others
    ]
    return me, shops


# ---------- the numbers (pure) ----------


def test_percentile_is_linear_between_two_stores():
    assert percentile([5.0], 0.9) == 5.0
    assert percentile([30, 60, 90, 120, 180, 240], 0.1) == 45
    assert percentile([30, 60, 90, 120, 180, 240], 0.9) == 210
    assert percentile([240, 30, 90], 0.5) == 90  # unsorted input
    assert spread([1, 2, 2, 3, 4, 5]) == {"median": 2.5, "low": 1.5, "high": 4.5}


# ---------- the bench ----------


async def test_my_numbers_against_the_median_low_and_high(api, category):
    me, _ = category
    bench = await get_bench(api, me)
    assert bench["category"]["code"] == "fashion"
    assert bench["category"]["name"]["fr"]
    assert bench["stores"] == 6
    assert [r["key"] for r in bench["rows"]] == ["reply_time", "delivery_days", "as_pictured"]
    reply = row_of(bench, "reply_time")
    assert reply == {
        "key": "reply_time",
        "mine": 60,
        "median": 105,
        "low": 45,
        "high": 210,
        "unit": "minutes",
        "better": True,  # faster than the median
        "under_five": False,
    }
    delivery = row_of(bench, "delivery_days")
    assert (delivery["mine"], delivery["median"], delivery["low"], delivery["high"]) == (
        2.0,
        2.5,
        1.5,
        4.5,
    )
    assert delivery["unit"] == "days" and delivery["better"] is True  # shorter
    pictured = row_of(bench, "as_pictured")
    assert (pictured["mine"], pictured["median"], pictured["low"], pictured["high"]) == (
        50.0,
        75.0,
        25.0,
        100.0,
    )
    assert pictured["unit"] == "percent" and pictured["better"] is False  # lower than the median


async def test_another_store_reads_the_same_category_with_its_own_numbers(api, category):
    _, shops = category
    lina = shops[0]  # 30 min, 1 day, 100 %
    bench = await get_bench(api, lina)
    assert bench["stores"] == 6
    assert row_of(bench, "reply_time")["mine"] == 30
    assert row_of(bench, "reply_time")["median"] == 105  # the same category numbers
    assert row_of(bench, "delivery_days")["mine"] == 1.0
    assert row_of(bench, "as_pictured")["mine"] == 100.0
    assert row_of(bench, "as_pictured")["better"] is True  # higher than the median


async def test_better_is_false_when_equal_and_null_without_a_number(
    api, session, signup, verified_stores, shopper
):
    _, buyer_id = shopper
    me = await bench_store(session, signup, verified_stores, buyer_id, "Chic Store", sales(2, 60))
    for i, (d, w) in enumerate([(1, 30), (2, 60), (2, 60), (3, 90), (4, 120)]):
        await bench_store(session, signup, verified_stores, buyer_id, f"Boutique {i}", sales(d, w))
    bench = await get_bench(api, me)
    assert row_of(bench, "reply_time")["median"] == 60 == row_of(bench, "reply_time")["mine"]
    assert row_of(bench, "reply_time")["better"] is False  # equal is not better
    assert row_of(bench, "delivery_days")["better"] is False
    # nobody answered "comme sur la photo": nothing to say, nothing to compare
    pictured = row_of(bench, "as_pictured")
    assert pictured["mine"] is None and pictured["median"] is None
    assert pictured["better"] is None and pictured["under_five"] is True


async def test_under_five_stores_shows_no_median_low_or_high(
    api, session, signup, verified_stores, shopper
):
    _, buyer_id = shopper
    me = await bench_store(
        session, signup, verified_stores, buyer_id, "Chic Store", sales(2, 60, (True, False))
    )
    for name, d, w in [("Maison Lina", 1, 30), ("Atelier Tunis", 3, 90), ("Souk Mode", 4, 180)]:
        await bench_store(session, signup, verified_stores, buyer_id, name, sales(d, w))
    bench = await get_bench(api, me)
    assert bench["stores"] == 4  # four stores count: one short of five
    for key, mine in (("reply_time", 60), ("delivery_days", 2.0), ("as_pictured", 50.0)):
        row = row_of(bench, key)
        assert row["under_five"] is True
        assert row["median"] is None and row["low"] is None and row["high"] is None
        assert row["better"] is None
        assert row["mine"] == mine  # my own number is still mine to read


async def test_a_row_is_hidden_when_fewer_than_five_stores_have_that_number(
    api, session, signup, verified_stores, shopper
):
    """Six stores count, but only three answered "comme sur la photo": that row is under five, the
    other two are not."""
    _, buyer_id = shopper
    me = await bench_store(
        session, signup, verified_stores, buyer_id, "Chic Store", sales(2, 60, (True, True))
    )
    for i, answers in enumerate([(True, False), (True, True), (), (), ()]):
        await bench_store(
            session, signup, verified_stores, buyer_id, f"Boutique {i}", sales(3, 90, answers)
        )
    bench = await get_bench(api, me)
    assert bench["stores"] == 6
    assert row_of(bench, "reply_time")["under_five"] is False
    assert row_of(bench, "delivery_days")["under_five"] is False
    pictured = row_of(bench, "as_pictured")
    assert pictured["under_five"] is True and pictured["median"] is None
    assert pictured["mine"] == 100.0


async def test_only_verified_open_stores_with_a_recent_finished_order_count(
    api, session, signup, verified_stores, shopper, category
):
    me, _ = category
    before = await get_bench(api, me)
    _, buyer_id = shopper
    extreme = [Sale(days=30, wait=3000, answer=False) for _ in range(THREE)]

    paused = await bench_store(session, signup, verified_stores, buyer_id, "Pause", extreme)
    await set_status(session, paused, "paused")
    gone = await bench_store(session, signup, verified_stores, buyer_id, "Ancien", extreme)
    await unverify(session, gone)
    stale = await bench_store(
        session,
        signup,
        verified_stores,
        buyer_id,
        "Vieille",
        [Sale(days=30, wait=3000, answer=False, ago=100) for _ in range(THREE)],
    )
    assert stale is not None
    other = await bench_store(
        session, signup, verified_stores, buyer_id, "Meubles", extreme, category="home"
    )
    assert other is not None
    # an order of the order book, and one the buyer never received, are not Marché sales
    await bench_store(
        session,
        signup,
        verified_stores,
        buyer_id,
        "Carnet",
        [Sale(days=30, wait=3000, answer=False, fields={"source": "book"}) for _ in range(THREE)],
    )
    await bench_store(
        session,
        signup,
        verified_stores,
        buyer_id,
        "Perdu",
        [
            Sale(days=30, wait=3000, answer=False, fields={"not_received": True})
            for _ in range(THREE)
        ],
    )
    assert await get_bench(api, me) == before  # none of them changed a number


async def test_a_store_counts_in_the_category_where_most_of_its_products_are(
    api, session, signup, verified_stores, shopper, category
):
    me, _ = category
    _, buyer_id = shopper
    extreme = [Sale(days=30, wait=3000) for _ in range(THREE)]
    # three products, two of them in home: main category home, so not in fashion's numbers
    mixed = await bench_store(
        session, signup, verified_stores, buyer_id, "Maison Mixte", extreme, products=3
    )
    await session.execute(
        update(Product)
        .where(Product.profile_id == mixed.profile.id, ~Product.name.like("%article 0"))
        .values(category_code="home")
    )
    await session.commit()
    assert (await get_bench(api, me))["stores"] == 6
    home = await get_bench(api, mixed)
    assert home["category"]["code"] == "home" and home["stores"] == 1


async def test_a_tie_goes_to_the_first_code_and_no_product_falls_back_to_declared_categories(
    api, session, signup, verified_stores
):
    tied = await open_store(session, signup, verified_stores, name="Chic Store")
    from tests.db.catalogue_factory import make_product

    for name, cat in (("Robe", "fashion"), ("Table", "home")):
        await make_product(
            session,
            tied.profile.id,
            tied.user_id,
            name=name,
            category=cat,
            type_code=None,
            axes=(),
            hashtags=[],
        )
    assert (await get_bench(api, tied))["category"]["code"] == "fashion"  # fashion < home

    empty = await open_store(session, signup, verified_stores, name="Nouvelle boutique")
    bench = await get_bench(api, empty)  # no product, no declared category
    assert bench["category"] is None and bench["stores"] == 0
    assert all(r["mine"] is None and r["under_five"] is True for r in bench["rows"])

    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == empty.profile.id)
        .values(category_codes=["beauty", "home"])
    )
    await session.commit()
    assert (await get_bench(api, empty))["category"]["code"] == "beauty"  # the first declared


async def test_reply_time_is_the_store_pages_fact_and_needs_its_three_answers(
    api, session, signup, verified_stores, shopper
):
    _, buyer_id = shopper
    me = await bench_store(
        session,
        signup,
        verified_stores,
        buyer_id,
        "Chic Store",
        [Sale(days=2, wait=60), Sale(days=2, wait=60)],  # two answers: under the minimum of three
    )
    row = row_of(await get_bench(api, me), "reply_time")
    assert row["mine"] is None
    session.add(Setting(key="reply_time_min_samples", value=2))
    await session.commit()
    row = row_of(await get_bench(api, me), "reply_time")
    assert row["mine"] == 60  # the same minimum as the store page's fact


async def test_delivery_runs_from_placed_to_delivered(
    api, session, signup, verified_stores, shopper
):
    _, buyer_id = shopper
    me = await bench_store(
        session,
        signup,
        verified_stores,
        buyer_id,
        "Chic Store",
        [Sale(days=1), Sale(days=3), Sale(days=6)],
    )
    assert row_of(await get_bench(api, me), "delivery_days")["mine"] == 3.0  # the median


async def test_as_pictured_counts_shown_answers_from_two(
    api, session, signup, verified_stores, shopper
):
    _, buyer_id = shopper
    one = await bench_store(
        session, signup, verified_stores, buyer_id, "Chic Store", [Sale(answer=True)]
    )
    assert row_of(await get_bench(api, one), "as_pictured")["mine"] is None  # one answer
    two = await bench_store(
        session,
        signup,
        verified_stores,
        buyer_id,
        "Maison Lina",
        [Sale(answer=True), Sale(answer=False), Sale(answer=True, shown=False)],
    )
    # the third answer is not shown yet (the store has not answered): 1 of 2
    assert row_of(await get_bench(api, two), "as_pictured")["mine"] == 50.0
    await set_status(session, two, "paused")  # a paused store still reads its own numbers
    assert row_of(await get_bench(api, two), "as_pictured")["mine"] == 50.0


async def test_the_window_is_the_setting(api, session, category):
    me, _ = category
    session.add(Setting(key="bench_days", value=5))  # the orders of the category are 10 days old
    await session.commit()
    bench = await get_bench(api, me)
    assert bench["stores"] == 0 and row_of(bench, "delivery_days")["mine"] is None
    assert all(r["under_five"] for r in bench["rows"])


async def test_the_minimum_of_stores_is_the_setting(api, session, category):
    me, _ = category
    session.add(Setting(key="bench_min_stores", value=7))
    await session.commit()
    assert all(r["under_five"] for r in (await get_bench(api, me))["rows"])  # six stores < 7


# ---------- privacy ----------


async def test_the_answer_and_the_cache_hold_only_aggregates(api, session, redis, category):
    me, shops = category
    await session.execute(
        update(Setting).where(Setting.key == "bench_cache_seconds").values(value=600)
    )
    await session.commit()
    r = await api.get(BENCH, headers=me.headers)
    assert r.status_code == 200
    text = r.text
    names = ["Maison Lina", "Atelier Tunis", "Boutique Nour", "Souk Mode", "Dar Yasmine"]
    for shop in shops:
        assert str(shop.profile.id) not in text and str(shop.user_id) not in text
    for name in names:
        assert name not in text
    assert set(r.json()) == {"category", "stores", "rows"}
    for row in r.json()["rows"]:
        assert set(row) == {
            "key",
            "mine",
            "median",
            "low",
            "high",
            "unit",
            "better",
            "under_five",
        }
    assert "trust" not in text.lower() and "score" not in text.lower()
    keys = [k async for k in redis.scan_iter("store_bench:*")]
    assert keys == ["store_bench:v1:fashion"]  # one entry per category
    cached = await redis.get(keys[0])
    assert 0 < await redis.ttl(keys[0]) <= 600
    for shop in [me, *shops]:
        assert str(shop.profile.id) not in cached
    for name in [*names, "Chic Store"]:
        assert name not in cached
    assert set(json.loads(cached)) == {"stores", "rows"}


async def test_the_category_is_kept_ten_minutes_but_my_numbers_are_always_fresh(
    api, session, redis, signup, verified_stores, shopper, category
):
    me, shops = category
    await session.execute(
        update(Setting).where(Setting.key == "bench_cache_seconds").values(value=600)
    )
    await session.commit()
    first = await get_bench(api, me)
    # a sixth other store's orders arrive: the category's numbers wait for the cache to end...
    _, buyer_id = shopper
    await bench_store(
        session,
        signup,
        verified_stores,
        buyer_id,
        "Nouvelle boutique",
        sales(9, 900, (False, False)),
    )
    # ... and my own number moves at once
    await bench_store_orders_like(session, me, buyer_id)
    second = await get_bench(api, me)
    assert row_of(second, "reply_time")["median"] == row_of(first, "reply_time")["median"]
    assert second["stores"] == first["stores"] == 6
    assert row_of(second, "delivery_days")["mine"] != row_of(first, "delivery_days")["mine"]
    await redis.flushdb()  # the entry ends
    third = await get_bench(api, me)
    assert third["stores"] == 7
    assert row_of(third, "reply_time")["median"] != row_of(first, "reply_time")["median"]
    assert shops  # the other stores are untouched


async def bench_store_orders_like(session, shop, buyer_id) -> None:
    """Four slow orders more for the store: its own delivery median moves from 2 to 9 days."""
    from tests.db.store_page_world import finished_order

    now = datetime.now(UTC)
    for _ in range(4):
        delivered = now - timedelta(days=5, hours=1)
        await finished_order(
            session,
            shop,
            buyer_id,
            None,
            received_ago=timedelta(days=5),
            created_at=delivered - timedelta(days=9),
            delivered_at=delivered,
        )


# ---------- who can ask ----------


async def test_a_buyer_account_has_no_bench_and_an_unverified_store_neither(
    api, session, signup, category
):
    me, _ = category
    anonymous = await api.get(BENCH)
    assert anonymous.status_code == 401
    headers, _ = await signup("20 555 111")  # a buyer: no store
    r = await api.get(BENCH, headers=headers)
    assert r.status_code == 404 and code(r) == "no_store"
    await unverify(session, me)
    r = await api.get(BENCH, headers=me.headers)
    assert r.status_code == 403 and code(r) == "store_not_verified"
