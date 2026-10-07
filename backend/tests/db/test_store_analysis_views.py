"""Product views are recorded (DSH-5, `POST /market/views`): who counts as one person (an account,
else a device, else an address and a browser), a keyed hash and never who, the same reader counted
once per product and place for a while, a store's own views left out, only products the Marché
shows, the place and the batch checked, and a rate limit."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.catalogue import Product, ProductView
from app.models.system import Setting
from app.services.store_analysis.views import Viewer
from tests.db.catalogue_factory import make_product
from tests.db.store_analysis_world import (
    VIEWS,
    buyer,
    code,
    open_store,
    relax_limits,
)

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Robe lin beige")


@pytest.fixture
async def jupe(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Jupe plissée")


async def rows(session) -> list[ProductView]:
    return list(await session.scalars(select(ProductView).order_by(ProductView.created_at)))


def body(*products, place="market_feed", **extra) -> dict:
    return {"place": place, "product_ids": [str(p.id) for p in products], **extra}


# ---------- who is one person (pure) ----------


def test_an_account_wins_over_a_device_and_a_device_over_the_address():
    user = type("U", (), {"id": uuid.uuid4()})()
    by_account = Viewer(user, "device-1", "10.0.0.1", "Firefox").key()
    assert by_account == Viewer(user, "device-2", "10.0.0.2", "Chrome").key()
    by_device = Viewer(None, "device-1", "10.0.0.1", "Firefox").key()
    assert by_device == Viewer(None, "device-1", "10.9.9.9", "Chrome").key()
    by_address = Viewer(None, None, "10.0.0.1", "Firefox").key()
    assert by_address == Viewer(None, "  ", "10.0.0.1", "Firefox").key()
    assert len({by_account, by_device, by_address}) == 3
    assert by_address != Viewer(None, None, "10.0.0.1", "Chrome").key()
    for key in (by_account, by_device, by_address):
        assert len(key) == 64 and int(key, 16) >= 0  # a keyed hash, nothing readable in it


def test_the_key_is_keyed_and_says_nothing_about_the_account():
    user_id = uuid.uuid4()
    key = Viewer(type("U", (), {"id": user_id})(), None, "ip", "ua").key()
    assert str(user_id).replace("-", "") not in key
    assert key == get_crypto().hmac("view_user", str(user_id)).hex()
    # the same string as a device key is another person: the kind is in the hash
    assert key != Viewer(None, str(user_id), "ip", "ua").key()


# ---------- recording ----------


async def test_anyone_can_record_views_without_signing_in(api, session, robe, jupe):
    r = await api.post(VIEWS, json=body(robe, jupe, place="market_search"))
    assert r.status_code == 204 and r.content == b""
    made = await rows(session)
    assert {v.product_id for v in made} == {robe.id, jupe.id}
    assert {v.place for v in made} == {"market_search"}
    assert {v.store_profile_id for v in made} == {robe.profile_id}
    assert all(v.opened is False and v.governorate_code is None for v in made)
    assert len({v.viewer_key for v in made}) == 1 and len(made[0].viewer_key) == 64


async def test_a_signed_in_reader_is_one_person_whatever_the_device(
    api, session, signup, robe, jupe
):
    headers, _ = await buyer(session, signup)
    one = {**headers, "X-Device-Key": "phone-1-" + "a" * 12}
    two = {**headers, "X-Device-Key": "phone-2-" + "b" * 12}
    assert (await api.post(VIEWS, json=body(robe), headers=one)).status_code == 204
    assert (await api.post(VIEWS, json=body(jupe), headers=two)).status_code == 204
    assert len({v.viewer_key for v in await rows(session)}) == 1
    # signed out, the same two devices are two people
    await api.post(VIEWS, json=body(robe), headers={"X-Device-Key": "phone-1-" + "a" * 12})
    await api.post(VIEWS, json=body(robe), headers={"X-Device-Key": "phone-2-" + "b" * 12})
    assert len({v.viewer_key for v in await rows(session)}) == 3


async def test_the_same_reader_product_and_place_count_once_in_the_window(api, session, robe, jupe):
    device = {"X-Device-Key": "device-" + "c" * 12}
    assert (await api.post(VIEWS, json=body(robe), headers=device)).status_code == 204
    assert (await api.post(VIEWS, json=body(robe, jupe), headers=device)).status_code == 204
    made = await rows(session)
    assert len(made) == 2 and {v.product_id for v in made} == {robe.id, jupe.id}  # robe once
    # another place is another view; another reader is another view
    await api.post(VIEWS, json=body(robe, place="store_page"), headers=device)
    await api.post(VIEWS, json=body(robe), headers={"X-Device-Key": "other-" + "d" * 12})
    assert len(await rows(session)) == 4
    # after the window the same reader counts again
    await session.execute(
        update(ProductView).values(created_at=datetime.now(UTC) - timedelta(minutes=31))
    )
    await session.commit()
    await api.post(VIEWS, json=body(robe), headers=device)
    assert len(await rows(session)) == 5


async def test_opening_a_product_marks_the_view_already_counted(api, session, robe, jupe):
    device = {"X-Device-Key": "device-" + "e" * 12}
    await api.post(VIEWS, json=body(robe, jupe), headers=device)
    r = await api.post(
        VIEWS, json=body(place="market_feed", opened_id=str(robe.id)), headers=device
    )
    assert r.status_code == 204
    made = {v.product_id: v for v in await rows(session)}
    assert len(made) == 2
    assert made[robe.id].opened is True and made[jupe.id].opened is False
    # an opened product that was never listed counts as seen, and opened
    other = {"X-Device-Key": "device-" + "f" * 12}
    await api.post(VIEWS, json=body(place="home", opened_id=str(jupe.id)), headers=other)
    home = [v for v in await rows(session) if v.place == "home"]
    assert len(home) == 1 and home[0].opened is True and home[0].product_id == jupe.id


async def test_the_reader_s_governorate_is_the_one_sent_or_the_one_saved(
    api, session, signup, robe
):
    device = {"X-Device-Key": "device-" + "g" * 12}
    await api.post(VIEWS, json=body(robe, governorate="sfax"), headers=device)
    headers, _ = await buyer(session, signup)
    r = await api.put("/api/v1/me/market/governorate", json={"code": "nabeul"}, headers=headers)
    assert r.status_code == 200, r.text
    await api.post(VIEWS, json=body(robe), headers=headers)
    by_gov = sorted(v.governorate_code or "" for v in await rows(session))
    assert by_gov == ["nabeul", "sfax"]


async def test_a_store_s_own_views_are_not_counted(
    api, session, shop, robe, signup, verified_stores
):
    r = await api.post(VIEWS, json=body(robe), headers=shop.headers)
    assert r.status_code == 204
    assert await rows(session) == []
    # another store looking at it counts
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    r = await api.post(VIEWS, json=body(robe), headers=other.headers)
    assert r.status_code == 204
    assert len(await rows(session)) == 1


async def test_only_products_the_marche_shows_are_counted(api, session, shop, robe):
    draft = await make_product(
        session, shop.profile.id, shop.user_id, name="Brouillon", status="draft"
    )
    gone = await make_product(session, shop.profile.id, shop.user_id, name="Retiré")
    await session.execute(
        update(Product).where(Product.id == gone.id).values(removed_at=func.now())
    )
    await session.commit()
    ids = [str(i) for i in (robe.id, draft.id, gone.id, uuid.uuid4())]
    r = await api.post(VIEWS, json={"place": "market_feed", "product_ids": ids})
    assert r.status_code == 204  # nothing says which were left out
    assert [v.product_id for v in await rows(session)] == [robe.id]


# ---------- what is refused ----------


async def test_the_place_the_batch_and_the_content_are_checked(api, session, robe):
    r = await api.post(VIEWS, json=body(robe, place="the_moon"))
    assert r.status_code == 422 and code(r) == "invalid_place"
    assert "market_feed" in r.json()["error"]["places"]
    r = await api.post(VIEWS, json={"place": "market_feed", "product_ids": []})
    assert r.status_code == 422 and code(r) == "nothing_to_record"
    r = await api.post(VIEWS, json=body(robe, governorate="atlantis"))
    assert r.status_code == 422 and code(r) == "unknown_governorate"
    session.add(Setting(key="views_batch_max", value=2))
    await session.commit()
    ids = [str(uuid.uuid4()) for _ in range(3)]
    r = await api.post(VIEWS, json={"place": "market_feed", "product_ids": ids})
    assert r.status_code == 422 and code(r) == "too_many_products"
    assert await rows(session) == []


async def test_a_reader_cannot_flood_the_recorder(api, session, robe):
    session.add(Setting(key="views_per_minute", value=2))
    await session.commit()
    device = {"X-Device-Key": "device-" + "h" * 12}
    assert (await api.post(VIEWS, json=body(robe), headers=device)).status_code == 204
    assert (await api.post(VIEWS, json=body(robe), headers=device)).status_code == 204
    r = await api.post(VIEWS, json=body(robe), headers=device)
    assert r.status_code == 429 and code(r) == "rate_limited"
    # another reader is not held back
    r = await api.post(VIEWS, json=body(robe), headers={"X-Device-Key": "device-" + "i" * 12})
    assert r.status_code == 204
