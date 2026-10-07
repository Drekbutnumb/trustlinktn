"""What the Marché logs of a search (DSH-6, "La demande"): one row per search with the words, how
many products it found, the category and the governorate; never who (no account, no device); a
phone-looking query never; a second page ("Voir plus") is the same search."""

import pytest
from sqlalchemy import func, select

from app.models.catalogue import MarketSearch
from app.services.catalogue.market import SearchWord
from app.services.store_market.searches import normalise_words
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


@pytest.fixture(autouse=True)
async def clean(session):
    await relax_limits(session)
    await clear_searches(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def logged(session) -> list[MarketSearch]:
    return list(await session.scalars(select(MarketSearch).order_by(MarketSearch.created_at)))


def words(*raw: str) -> list[SearchWord]:
    return [SearchWord(r, r) for r in raw]


# ---------- the words (pure) ----------


def test_the_words_are_normalised_in_the_order_typed():
    assert normalise_words(words("Robe", "LIN", "été")) == "robe lin ete"
    assert normalise_words(words("a7mar")) == "ahmar"  # Arabizi read as letters
    assert normalise_words(words("robe", "robe")) == "robe robe"


def test_nothing_worth_logging_is_not_logged():
    assert normalise_words([]) is None
    assert normalise_words(words("a")) is None  # one letter says nothing
    assert normalise_words(words("   ")) is None


def test_a_long_number_is_never_logged():
    assert normalise_words(words("robe", "22123456")) is None
    assert normalise_words(words("٢٢١٢٣٤٥٦")) is None  # Arabic-Indic digits too
    assert normalise_words(words("robe", "128")) == "robe 128"  # a model number is fine


def test_the_words_are_cut_to_the_column():
    long = [SearchWord(f"mot{i:03d}", "k") for i in range(60)]
    out = normalise_words(long)
    assert out is not None and len(out) <= 120


# ---------- through the route ----------


async def test_a_search_is_logged_without_who(api, session, shop):
    await product(session, shop, "Robe lin beige", hashtags=["lin"])
    r = await api.get(f"{API}/market/search", params={"q": "lin", "governorate": "tunis"})
    assert r.status_code == 200, r.text
    (row,) = await logged(session)
    assert (row.q, row.results, row.governorate_code) == ("lin", 1, "tunis")
    # No account, no device, no address: the row has only these columns.
    assert {c.name for c in MarketSearch.__table__.columns} == {
        "id",
        "created_at",
        "q",
        "results",
        "category_code",
        "governorate_code",
    }


async def test_signed_in_or_not_the_row_is_the_same(api, session, signup, shop):
    await product(session, shop, "Robe lin beige")
    headers, _ = await buyer(session, signup)
    assert (await api.get(f"{API}/market/search", params={"q": "robe"})).status_code == 200
    r = await api.get(f"{API}/market/search", params={"q": "robe"}, headers=headers)
    assert r.status_code == 200
    first, second = await logged(session)
    assert (first.q, first.results) == (second.q, second.results) == ("robe", 1)


async def test_a_search_that_finds_nothing_is_logged_with_zero(api, session, shop):
    await product(session, shop, "Robe lin beige")
    r = await api.get(f"{API}/market/search", params={"q": "chaussures"})
    assert r.status_code == 200
    (row,) = await logged(session)
    assert (row.q, row.results) == ("chaussures", 0)


async def test_the_prices_and_the_size_are_left_out_of_the_words(api, session, shop):
    await product(session, shop, "Robe lin beige", price="60.000")
    r = await api.get(f"{API}/market/search", params={"q": "robe moins de 100 taille M"})
    assert r.status_code == 200
    (row,) = await logged(session)
    assert row.q == "robe"


async def test_a_price_alone_says_nothing_and_is_not_logged(api, session, shop):
    await product(session, shop, "Robe lin beige", price="60.000")
    assert (await api.get(f"{API}/market/search", params={"q": "moins de 100"})).status_code == 200
    assert await logged(session) == []


async def test_the_category_asked_is_logged(api, session, shop):
    await product(session, shop, "Robe lin beige")
    r = await api.get(f"{API}/market/search", params={"q": "robe", "category": "fashion"})
    assert r.status_code == 200
    (row,) = await logged(session)
    assert row.category_code == "fashion"


async def test_the_count_is_the_whole_result_not_the_page(api, session, shop):
    for n in range(3):
        await product(session, shop, f"Robe lin {n}")
    r = await api.get(f"{API}/market/search", params={"q": "robe", "limit": 1})
    assert r.status_code == 200 and r.json()["products"]["next_cursor"]
    (row,) = await logged(session)
    assert row.results == 3


async def test_a_next_page_is_the_same_search(api, session, shop):
    for n in range(3):
        await product(session, shop, f"Robe lin {n}")
    first = await api.get(f"{API}/market/search", params={"q": "robe", "limit": 1})
    cursor = first.json()["products"]["next_cursor"]
    r = await api.get(f"{API}/market/search", params={"q": "robe", "limit": 1, "cursor": cursor})
    assert r.status_code == 200
    assert len(await logged(session)) == 1


async def test_a_phone_number_is_never_searched_nor_logged(api, session, signup, shop):
    r = await api.get(f"{API}/market/search", params={"q": "22 123 456"})
    assert (r.status_code, code(r)) == (422, "phone_number_not_allowed")
    r = await api.get(f"{API}/market/search", params={"q": "robe +216 22 123 456"})
    assert (r.status_code, code(r)) == (422, "phone_number_not_allowed")
    assert await logged(session) == []


async def test_a_long_number_that_is_not_a_phone_is_not_logged_either(api, session, shop):
    await product(session, shop, "Robe lin beige")
    r = await api.get(f"{API}/market/search", params={"q": "robe 1234567"})
    assert r.status_code == 200  # the search itself works
    assert await logged(session) == []


async def test_a_search_by_filters_only_is_not_a_search_of_words(api, session, shop):
    await product(session, shop, "Robe lin beige")
    r = await api.get(f"{API}/market/products", params={"category": "fashion"})
    assert r.status_code == 200
    assert await logged(session) == []


async def test_logging_never_breaks_the_search(api, session, shop, monkeypatch):
    """A failing log is only noted: the buyer still gets her results."""
    await product(session, shop, "Robe lin beige")
    from app.services.store_market import searches

    async def broken(*_a, **_k):
        raise RuntimeError("log table is gone")

    monkeypatch.setattr(searches, "count_products", broken)
    for n in range(2):
        await product(session, shop, f"Robe lin {n}")
    r = await api.get(f"{API}/market/search", params={"q": "robe", "limit": 1})
    assert r.status_code == 200 and len(r.json()["products"]["items"]) == 1
    assert await session.scalar(select(func.count()).select_from(MarketSearch)) == 0
