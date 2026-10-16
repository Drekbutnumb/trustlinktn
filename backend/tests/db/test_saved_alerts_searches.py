"""Saved searches (SAV-3): a member keeps the words and filters of a Marché search, sees the results
now and the new ones since her last look, switches the alert, notes, deletes (soft).

Hard rules under test: a saved search is private to the member (nobody reads, changes or deletes
another's); results are counted by the Marché's own rules (public products only, same filters, same
words); a phone number is never searched; at most `saved_searches_max` live ones."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.saved import SavedSearch
from app.models.system import Setting
from app.models.users import User
from app.services.saved_alerts.searches import (
    SavedSearchService,
    clean_query,
    count_results,
    derived_name,
)
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store, relax_limits
from tests.db.saved_alerts_world import SEARCHES, published_at

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def mk(session, shop, name, *, tags, price="89.000", **fields):
    """A published product that carries only the words it is given (no stray word in a default
    description)."""
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name=name,
        description="Un bel article.",
        price=price,
        hashtags=tags,
        **fields,
    )


@pytest.fixture
async def robe(session, shop):
    return await mk(session, shop, "Robe lin beige", tags=["lin", "robe"])


@pytest.fixture
async def chemise(session, shop):
    return await mk(session, shop, "Chemise en lin", tags=["lin", "chemise"], price="65.000")


@pytest.fixture
async def sac(session, shop):
    return await mk(
        session, shop, "Sac camel", tags=["cuir"], price="120.000", axes=(), type_code="bag"
    )


LIN = {
    "q": "lin",
    "category": None,
    "governorate": None,
    "price_min": None,
    "price_max": None,
    "sort": "newest",
}


async def create(api, headers, query, **extra):
    return await api.post(SEARCHES, json={"query": query, **extra}, headers=headers)


def rows(session, user_id):
    return session.scalars(
        select(SavedSearch).where(SavedSearch.user_id == uuid.UUID(str(user_id)))
    )


# ---------- who ----------


async def test_every_route_needs_a_session(api):
    some = f"{SEARCHES}/{uuid.uuid4()}"
    for r in (
        await api.get(SEARCHES),
        await api.post(SEARCHES, json={"query": {"q": "lin"}}),
        await api.patch(some, json={"alert_new": False}),
        await api.delete(some),
    ):
        assert r.status_code == 401, r.text


# ---------- saving ----------


async def test_a_search_is_saved_with_its_results_now(api, session, signup, robe, chemise, sac):
    headers, _ = await buyer(session, signup)
    r = await create(api, headers, {"q": "lin", "sort": "price_asc"})
    assert r.status_code == 201, r.text
    s = r.json()
    assert s["name"] == "lin" and s["alert_new"] is True and s["note"] is None
    assert s["query"] == {
        "q": "lin",
        "category": None,
        "governorate": None,
        "price_min": None,
        "price_max": None,
        "sort": "price_asc",
        # the Marché's other filters (test_market_holes.py), none here
        "condition": None,
        "type": None,
        "size": None,
        "colour": None,
        "store_type": None,
        "in_stock": False,
        "option": [],
        "fact": [],
    }
    assert s["last_count"] == 2  # the robe and the shirt carry #lin; the bag does not
    assert s["new_results"] == 0  # she has just looked at it
    assert s["last_seen_at"] and s["created_at"]
    assert (await api.get(SEARCHES, headers=headers)).json()["items"][0]["id"] == s["id"]


async def test_the_results_follow_the_marche_search(api, session, signup, shop, robe, chemise, sac):
    """The same words, filters and rules as GET /market/search: prices read from the words, a
    category, a price range, and public products only."""
    headers, _ = await buyer(session, signup)
    await mk(session, shop, "Robe lin rose", tags=["lin"], status="draft")  # nobody sees a draft
    made = {}
    for name, query in {
        "words": {"q": "lin"},
        "price in words": {"q": "lin moins de 70"},
        "category": {"category": "fashion"},
        "range": {"category": "fashion", "price_min": "60", "price_max": "100"},
        "price asked beside the words wins": {"q": "lin moins de 70", "price_max": "100"},
    }.items():
        r = await create(api, headers, query, name=name)
        assert r.status_code == 201, r.text
        made[name] = r.json()["last_count"]
        market = await api.get(
            "/api/v1/market/search",
            params={"q": query.get("q") or "x", **{k: v for k, v in query.items() if k != "q"}},
        )
        if "q" in query:  # the real search says the same number
            assert len(market.json()["products"]["items"]) == made[name], name
    assert made == {
        "words": 2,
        "price in words": 1,  # only the shirt (65) is under 70
        "category": 3,
        "range": 2,  # robe 89 and shirt 65; the bag is 120
        "price asked beside the words wins": 2,
    }


async def test_a_name_of_her_own_or_one_from_the_words(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    own = (await create(api, headers, {"q": "robe lin"}, name="  Pour   l'été ")).json()
    assert own["name"] == "Pour l'été"
    words = (await create(api, headers, {"q": "robe lin sfax"})).json()
    assert words["name"] == "robe lin sfax"
    only_category = (await create(api, headers, {"category": "fashion"})).json()
    assert only_category["name"] == "fashion"
    assert derived_name({"q": None, "category": None}) is None
    assert derived_name({"q": "x" * 100, "category": None}) == "x" * 60


async def test_the_alert_can_start_off(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    s = (await create(api, headers, {"q": "lin"}, alert_new=False)).json()
    assert s["alert_new"] is False


async def test_the_same_search_twice_is_refused(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    assert (await create(api, headers, {"q": "robe  lin"})).status_code == 201
    r = await create(api, headers, {"q": " robe lin ", "sort": "newest"})  # same once trimmed
    assert r.status_code == 409 and code(r) == "search_already_saved"
    assert (await create(api, headers, {"q": "robe lin", "sort": "price_asc"})).status_code == 201


async def test_at_most_saved_searches_max_live_ones(api, session, signup, robe):
    session.add(Setting(key="saved_searches_max", value=2))
    await session.commit()
    headers, _ = await buyer(session, signup)
    first = (await create(api, headers, {"q": "lin"})).json()
    assert (await create(api, headers, {"q": "robe"})).status_code == 201
    r = await create(api, headers, {"q": "cuir"})
    assert r.status_code == 409 and code(r) == "too_many_searches"
    assert (await api.get(SEARCHES, headers=headers)).json()["limit"] == 2
    # A deleted search frees its place.
    assert (await api.delete(f"{SEARCHES}/{first['id']}", headers=headers)).status_code == 204
    assert (await create(api, headers, {"q": "cuir"})).status_code == 201
    # The limit is each member's own.
    other, _ = await buyer(session, signup)
    assert (await create(api, other, {"q": "lin"})).status_code == 201


async def test_the_default_limit_is_ten(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    assert (await api.get(SEARCHES, headers=headers)).json()["limit"] == 10


async def test_what_cannot_be_saved(api, session, signup):
    headers, _ = await buyer(session, signup)

    async def refused(query, status, error):
        r = await create(api, headers, query)
        assert r.status_code == status and code(r) == error, (query, r.text)

    await refused({}, 422, "search_empty")
    await refused({"q": "   ", "sort": "price_asc"}, 422, "search_empty")
    await refused({"governorate": "sfax"}, 422, "search_empty")  # a place alone is not a search
    await refused({"q": "robe 98 100 200"}, 422, "phone_number_not_allowed")
    await refused({"category": "nope"}, 422, "unknown_category")
    await refused({"q": "lin", "governorate": "atlantis"}, 422, "unknown_governorate")
    await refused({"q": "lin", "price_min": "90", "price_max": "50"}, 422, "invalid_price_range")
    await refused({"q": "lin", "sort": "best"}, 422, "invalid_input")
    await refused({"q": "lin", "price_max": "-1"}, 422, "invalid_input")
    assert (await api.get(SEARCHES, headers=headers)).json()["items"] == []


async def test_a_forbidden_category_is_not_a_search(api, session, signup):
    """The Marché sells nothing of the forbidden categories: there is nothing to follow there."""
    headers, _ = await buyer(session, signup)
    r = await create(api, headers, {"category": "weapons"})
    assert r.status_code == 422 and code(r) == "unknown_category"


async def test_the_place_is_kept_but_never_a_filter(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    s = (await create(api, headers, {"q": "lin", "governorate": "Sfax"})).json()
    assert s["query"]["governorate"] == "sfax"
    assert s["last_count"] == 1  # delivery totals only: a product is never hidden by a place


# ---------- reading: new results, private ----------


async def test_new_results_are_the_products_published_since_her_last_look(
    api, session, signup, shop, robe
):
    headers, user_id = await buyer(session, signup)
    s = (await create(api, headers, {"q": "lin"})).json()
    assert (s["last_count"], s["new_results"]) == (1, 0)
    await mk(session, shop, "Chemise lin", tags=["lin"], price="65")
    await mk(session, shop, "Veste lin", tags=["lin"], price="99")
    await mk(session, shop, "Sac", tags=["cuir"])
    listed = (await api.get(SEARCHES, headers=headers)).json()["items"][0]
    assert (listed["last_count"], listed["new_results"]) == (3, 2)
    # The stored count follows what the list showed (the page's other readers see the same).
    stored = await session.scalar(select(SavedSearch.last_count).where(SavedSearch.id == s["id"]))
    assert stored == 3
    # Her last look moves: nothing is new any more.
    service = SavedSearchService(session)
    me = await session.get(User, uuid.UUID(str(user_id)))
    assert await service.mark_seen(me, [uuid.UUID(s["id"])]) == 1
    await session.commit()
    again = (await api.get(SEARCHES, headers=headers)).json()["items"][0]
    assert (again["last_count"], again["new_results"]) == (3, 0)
    assert again["last_seen_at"] > listed["last_seen_at"]


async def test_mark_seen_all_or_some(session, signup, api, robe):
    headers, user_id = await buyer(session, signup)
    a = (await create(api, headers, {"q": "lin"})).json()
    b = (await create(api, headers, {"q": "robe"})).json()
    old = datetime.now(UTC) - timedelta(days=3)
    for row in await rows(session, user_id):
        row.last_seen_at = old
    await session.commit()
    me = await session.get(User, uuid.UUID(str(user_id)))
    service = SavedSearchService(session)
    assert await service.mark_seen(me, [uuid.UUID(a["id"])]) == 1
    seen = {str(r.id): r.last_seen_at for r in await rows(session, user_id)}
    assert seen[a["id"]] > old and seen[b["id"]] == old
    assert await service.mark_seen(me) == 2  # none named: all of hers
    assert all(r.last_seen_at > old for r in await rows(session, user_id))
    # Another member's searches are never moved.
    other, _ = await buyer(session, signup)
    c = (await create(api, other, {"q": "lin"})).json()
    await session.execute(
        update(SavedSearch).where(SavedSearch.id == uuid.UUID(c["id"])).values(last_seen_at=old)
    )
    await session.commit()
    assert await service.mark_seen(me) == 2
    assert (await session.get(SavedSearch, uuid.UUID(c["id"]))).last_seen_at == old


async def test_the_look_before_creation_is_the_day_it_was_saved(session, signup, shop, robe):
    """Without a look yet, new means published after the search was saved."""
    _, user_id = await buyer(session, signup)
    row = SavedSearch(user_id=uuid.UUID(str(user_id)), name="lin", query=dict(LIN))
    session.add(row)
    await session.commit()
    await published_at(session, robe, datetime.now(UTC) - timedelta(days=2))
    assert await count_results(session, row.query, row.created_at) == (1, 0)
    await published_at(session, robe, datetime.now(UTC) + timedelta(minutes=5))
    assert await count_results(session, row.query, row.created_at) == (1, 1)
    assert await count_results(session, row.query) == (1, 0)  # no date: nothing is "new"


async def test_a_paused_or_removed_product_is_not_a_result(api, session, signup, shop, robe):
    headers, _ = await buyer(session, signup)
    s = (await create(api, headers, {"q": "lin"})).json()
    assert s["last_count"] == 1
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    assert (await api.get(SEARCHES, headers=headers)).json()["items"][0]["last_count"] == 0


async def test_a_saved_search_is_private(api, session, signup, robe):
    mine, _ = await buyer(session, signup)
    theirs, _ = await buyer(session, signup)
    s = (await create(api, mine, {"q": "lin"})).json()
    assert (await api.get(SEARCHES, headers=theirs)).json()["items"] == []
    r = await api.patch(f"{SEARCHES}/{s['id']}", json={"note": "x"}, headers=theirs)
    assert r.status_code == 404 and code(r) == "search_not_found"
    r = await api.delete(f"{SEARCHES}/{s['id']}", headers=theirs)
    assert r.status_code == 404 and code(r) == "search_not_found"
    assert (await api.get(SEARCHES, headers=mine)).json()["items"][0]["note"] is None


async def test_the_list_is_newest_first(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    ids = [(await create(api, headers, {"q": w})).json()["id"] for w in ("lin", "robe", "cuir")]
    assert [s["id"] for s in (await api.get(SEARCHES, headers=headers)).json()["items"]] == ids[
        ::-1
    ]


# ---------- changing, deleting ----------


async def test_a_search_is_renamed_switched_and_noted(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    s = (await create(api, headers, {"q": "robe lin"})).json()
    url = f"{SEARCHES}/{s['id']}"
    r = await api.patch(
        url, json={"name": "Pour Maya", "note": "  une robe\nlongue "}, headers=headers
    )
    assert r.status_code == 200, r.text
    assert (r.json()["name"], r.json()["note"]) == ("Pour Maya", "une robe longue")
    assert r.json()["alert_new"] is True  # only what is sent changes
    r = await api.patch(url, json={"alert_new": False}, headers=headers)
    assert r.json()["alert_new"] is False and r.json()["name"] == "Pour Maya"
    # null takes the name from the words again, and clears the note.
    r = await api.patch(url, json={"name": None, "note": None}, headers=headers)
    assert (r.json()["name"], r.json()["note"]) == ("robe lin", None)
    assert r.json()["alert_new"] is False
    # A blank name is the same as none.
    r = await api.patch(url, json={"name": "   "}, headers=headers)
    assert r.json()["name"] == "robe lin"
    # The query itself is not changed (a new search is saved instead).
    assert r.json()["query"]["q"] == "robe lin"
    r = await api.patch(url, json={"note": "x" * 201}, headers=headers)
    assert r.status_code == 422 and code(r) == "invalid_input"
    r = await api.patch(f"{SEARCHES}/{uuid.uuid4()}", json={"alert_new": True}, headers=headers)
    assert r.status_code == 404 and code(r) == "search_not_found"


async def test_a_deleted_search_is_kept_but_gone(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    s = (await create(api, headers, {"q": "lin"})).json()
    url = f"{SEARCHES}/{s['id']}"
    assert (await api.delete(url, headers=headers)).status_code == 204
    assert (await api.get(SEARCHES, headers=headers)).json()["items"] == []
    row = await session.get(SavedSearch, uuid.UUID(s["id"]))
    assert row is not None and row.removed_at is not None  # soft: the row stays
    for r in (
        await api.delete(url, headers=headers),
        await api.patch(url, json={}, headers=headers),
    ):
        assert r.status_code == 404 and code(r) == "search_not_found"
    # The same query can be saved again.
    assert (await create(api, headers, {"q": "lin"})).status_code == 201


# ---------- the query as it is stored ----------


async def test_clean_query_stores_every_key(session):
    from app.api.v1.saved_alerts_schemas import MySavedSearchQueryIn

    query = await clean_query(
        session,
        MySavedSearchQueryIn(
            q=" robe   lin ", category="Fashion", price_min="50", price_max="99.5"
        ),
    )
    assert query == {
        "q": "robe lin",
        "category": "fashion",
        "governorate": None,
        "price_min": "50.000",
        "price_max": "99.500",
        "sort": "newest",
    }
