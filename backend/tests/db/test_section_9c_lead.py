import pytest

from tests.db.catalogue_api import draft, err
from tests.db.market_world import API, open_store, relax_limits

pytestmark = pytest.mark.integration

RULES = f"{API}/me/store/rules"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def test_a_store_without_a_choice_prepares_in_24_hours(api, chic):
    r = await api.get(RULES, headers=chic.headers)
    assert r.status_code == 200, r.text
    assert r.json()["preparation_default"] == "h24"
    assert (await draft(api, chic.headers))["preparation_code"] == "h24"


async def test_the_default_delay_is_saved_and_new_products_start_with_it(api, chic):
    r = await api.put(RULES, json={"preparation_default": "h48"}, headers=chic.headers)
    assert r.status_code == 200, r.text
    assert r.json()["preparation_default"] == "h48"
    assert r.json()["auto_confirm_in_stock"] is False
    assert (await draft(api, chic.headers))["preparation_code"] == "h48"
    assert (await draft(api, chic.headers, preparation_code="made_to_order"))[
        "preparation_code"
    ] == "made_to_order"


async def test_an_unknown_delay_is_refused(api, chic):
    r = await api.put(RULES, json={"preparation_default": "h12"}, headers=chic.headers)
    assert r.status_code == 422
    assert err(r)["code"] == "preparation_invalid"
