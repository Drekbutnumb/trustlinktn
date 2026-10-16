"""A saved search on the saved page (SAV-1 with SAV-3): its card says whether "alerte nouveautés" is
on, so the page can switch it, rename it and note it without a second list. Private to the
member."""

import pytest

from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, open_store, relax_limits
from tests.db.saved_alerts_world import SEARCHES
from tests.db.saved_items_world import ITEMS

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def robe(session, signup, verified_stores):
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Robe lin beige",
        description="Un bel article.",
        price="89.000",
        hashtags=["lin", "robe"],
    )


async def search_items(api, headers) -> list[dict]:
    r = await api.get(ITEMS, params={"kind": "search"}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def test_the_saved_search_card_carries_its_alert(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    r = await api.post(SEARCHES, json={"query": {"q": "lin"}}, headers=headers)
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    [card] = await search_items(api, headers)
    assert card["key"] == f"search:{sid}" and card["alert_new"] is True
    assert card["item"]["last_count"] == 1

    r = await api.patch(
        f"{SEARCHES}/{sid}",
        json={"alert_new": False, "name": "Pour Maya", "note": "taille M"},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    [card] = await search_items(api, headers)
    assert card["alert_new"] is False
    assert card["item"]["name"] == "Pour Maya" and card["note"] == "taille M"


async def test_a_search_saved_without_its_alert_says_so(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    r = await api.post(SEARCHES, json={"query": {"q": "robe"}, "alert_new": False}, headers=headers)
    assert r.status_code == 201, r.text
    [card] = await search_items(api, headers)
    assert card["alert_new"] is False


async def test_another_member_never_sees_it(api, session, signup, robe):
    mine, _ = await buyer(session, signup)
    other, _ = await buyer(session, signup)
    assert (await api.post(SEARCHES, json={"query": {"q": "lin"}}, headers=mine)).status_code == 201
    assert await search_items(api, other) == []
