"""The Marché's list (CAT-6): only published products of verified, open stores, the card, filters,
neutral sorts, cursor pages, the delivery totals for the reader's governorate, "Arrivés
récemment", the reader's own state. Hard rules: nothing ranked or paid, no owner shown, no money
passes through the site (a total is price + delivery)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.catalogue import Product, ProductEvent, ProductVariant
from app.models.identity import Profile
from app.models.stores import StoreDetails
from app.models.system import Setting
from app.services.identity.service import IdentityService
from tests.db.catalogue_factory import make_product
from tests.db.market_world import (
    API,
    add_photo,
    buyer,
    code,
    names,
    open_store,
    relax_limits,
)

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def list_products(api, headers=None, **params):
    r = await api.get(f"{API}/market/products", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


# ---------- what is public ----------


async def test_only_published_products_of_verified_open_stores_are_listed(
    api, session, signup, verified_stores, chic
):
    shown = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    for status in ("draft", "review", "scheduled", "paused", "refused", "removed"):
        await make_product(
            session, chic.profile.id, chic.user_id, name=f"Produit {status}", status=status
        )
    gone = await make_product(session, chic.profile.id, chic.user_id, name="Retiré")
    await session.execute(
        update(Product).where(Product.id == gone.id).values(removed_at=datetime.now(UTC))
    )
    # A store that is closed shows nothing; a paused one stays listed (it takes no order).
    closed = await open_store(
        session, signup, verified_stores, name="Boutique fermée", status="closed"
    )
    await make_product(session, closed.profile.id, closed.user_id, name="Chez la boutique fermée")
    paused = await open_store(
        session, signup, verified_stores, name="Boutique pause", status="paused"
    )
    await make_product(session, paused.profile.id, paused.user_id, name="Chez la boutique en pause")
    # A store whose ownership is not verified (no ownership period) shows nothing either.
    ident, _ = await IdentityService(session, get_crypto()).add(
        "profile", "https://www.instagram.com/not.verified.demo/"
    )
    loose = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    assert loose is not None
    _, owner_id = await buyer(session, signup)
    session.add(
        StoreDetails(
            profile_id=loose.id, owner_user_id=owner_id, name="Pas vérifiée", status="open"
        )
    )
    await session.commit()
    await make_product(session, loose.id, owner_id, name="Chez la boutique non vérifiée")

    page = await list_products(api)
    assert sorted(names(page)) == ["Chez la boutique en pause", "Robe lin beige"]
    assert page["next_cursor"] is None
    by_name = {c["name"]: c for c in page["items"]}
    assert str(shown.id) == by_name["Robe lin beige"]["id"]
    assert by_name["Robe lin beige"]["orderable"] is True
    assert by_name["Chez la boutique en pause"]["orderable"] is False  # listed, not orderable


async def test_a_card_is_facts_only_and_never_shows_the_owner(
    api, session, signup, verified_stores, chic
):
    p = await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Robe lin beige",
        price="89.000",
        promo_price="79.000",
        promo_ends_at=datetime.now(UTC) + timedelta(days=3),
    )
    await add_photo(session, p, chic.user_id, 0)
    await add_photo(session, p, chic.user_id, 1)
    r = await api.get(f"{API}/market/products")
    card = r.json()["items"][0]
    assert card["price"] == "89.000" and card["promo_price"] == "79.000"
    assert card["currency"] == "TND" and card["category_code"] == "fashion"
    assert card["condition_code"] == "new" and card["comments"] == 0
    assert [ph["width"] for ph in card["photos"]] == [800, 800]
    assert card["photos"][0]["url"].startswith("http") and card["photos"][0]["thumb_url"]
    assert card["store"]["name"] == "Chic Store" and card["store"]["slug"] == "chic-store"
    assert card["store"]["verification_kind"] in ("social", "native")
    assert card["store"]["tier"] == "no_reports"  # an evidence state, never a verdict
    assert card["colours"] == [{"code": "beige", "hex": "#D8C3A5"}]
    assert card["sizes"] == [
        {"axis": "size_clothes", "code": "m", "in_stock": True},
        {"axis": "size_clothes", "code": "l", "in_stock": True},
    ]
    assert card["sold_out"] is False and card["delivery"] is None  # no governorate: no totals
    assert card["price_drop"] is None
    assert card["viewer"] == {"saved": False, "alert": False, "is_owner": False}
    # Never who runs the store, never a phone number.
    assert "owner_user_id" not in r.text and str(chic.user_id) not in r.text


async def test_an_expired_promotion_is_not_shown(api, session, chic):
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Promo finie",
        promo_price="70.000",
        promo_ends_at=datetime.now(UTC) - timedelta(hours=1),
    )
    card = (await list_products(api))["items"][0]
    assert card["promo_price"] is None


async def test_sold_out_and_sizes_that_know_their_stock(api, session, chic):
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Robe",
        stock={("beige", "m"): 0, ("beige", "l"): 2, ("terracotta", "m"): 0},
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Chemise épuisée",
        stock={("beige", "m"): 0, ("beige", "l"): 0},
    )
    page = await list_products(api)
    out = {c["name"]: c for c in page["items"]}
    robe = out["Robe"]
    assert robe["sold_out"] is False
    assert robe["colours"] == [{"code": "beige", "hex": "#D8C3A5"}]  # in stock only
    assert {s["code"]: s["in_stock"] for s in robe["sizes"]} == {"m": False, "l": True}
    shirt = out["Chemise épuisée"]
    assert shirt["sold_out"] is True and shirt["colours"] == []


async def test_a_removed_cell_of_the_grid_is_not_stock(api, session, chic):
    p = await make_product(session, chic.profile.id, chic.user_id, name="Robe")
    await session.execute(
        update(ProductVariant)
        .where(ProductVariant.product_id == p.id)
        .values(removed_at=datetime.now(UTC))
    )
    await session.commit()
    assert (await list_products(api))["items"][0]["sold_out"] is True


# ---------- delivery and the reader's governorate ----------


async def test_totals_follow_the_governorate_and_it_can_be_kept(api, session, signup, chic):
    await make_product(session, chic.profile.id, chic.user_id, name="Robe", price="89.000")
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Robe en promo",
        price="100.000",
        promo_price="80.000",
        promo_ends_at=datetime.now(UTC) + timedelta(days=1),
    )
    page = await list_products(api, governorate="sfax")
    by_name = {c["name"]: c for c in page["items"]}
    assert by_name["Robe"]["delivery"] == {
        "governorate": "sfax",
        "delivered": True,
        "fee": "7.000",
        "total": "96.000",  # price + delivery: what is given to the delivery person
        "delay_days": 2,
    }
    # The promotion price is what counts in the total.
    assert by_name["Robe en promo"]["delivery"]["total"] == "87.000"

    headers, _ = await buyer(session, signup)
    assert (await api.get(f"{API}/me/market/governorate", headers=headers)).json() == {"code": None}
    r = await api.put(f"{API}/me/market/governorate", json={"code": "Sfax"}, headers=headers)
    assert r.status_code == 200 and r.json() == {"code": "sfax"}
    kept = await list_products(api, headers=headers)
    assert kept["items"][0]["delivery"]["governorate"] == "sfax"
    # The query wins over the kept one; a signed-out reader has none.
    other = await list_products(api, headers=headers, governorate="sousse")
    assert other["items"][0]["delivery"]["governorate"] == "sousse"
    assert (await list_products(api))["items"][0]["delivery"] is None
    r = await api.delete(f"{API}/me/market/governorate", headers=headers)
    assert r.json() == {"code": None}
    assert (await list_products(api, headers=headers))["items"][0]["delivery"] is None


async def test_a_governorate_must_exist(api, session, signup, chic):
    await make_product(session, chic.profile.id, chic.user_id)
    r = await api.get(f"{API}/market/products", params={"governorate": "atlantis"})
    assert r.status_code == 422 and code(r) == "unknown_governorate"
    headers, _ = await buyer(session, signup)
    r = await api.put(f"{API}/me/market/governorate", json={"code": "atlantis"}, headers=headers)
    assert r.status_code == 422 and code(r) == "unknown_governorate"
    r = await api.put(f"{API}/me/market/governorate", json={"code": "sfax"})
    assert r.status_code == 401


async def test_a_product_that_is_not_delivered_there_says_so_and_stays_listed(
    api, session, signup, verified_stores, chic
):
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Table basse",
        excluded_governorates=["tozeur"],
    )
    nodel = await open_store(
        session, signup, verified_stores, name="Sans livraison", delivery=False
    )
    await make_product(session, nodel.profile.id, nodel.user_id, name="Sans transporteur")
    page = await list_products(api, governorate="tozeur")
    out = {c["name"]: c["delivery"] for c in page["items"]}
    gone = {
        "governorate": "tozeur",
        "delivered": False,
        "fee": None,
        "total": None,
        "delay_days": None,
    }
    assert out["Table basse"] == gone
    assert out["Sans transporteur"] == gone  # no delivery set up: nothing can be ordered
    assert (await list_products(api, governorate="tunis"))["items"][1]["delivery"]["delivered"]


# ---------- filters ----------


async def test_filters_combine(api, session, signup, verified_stores, chic):
    other = await open_store(
        session, signup, verified_stores, name="Dar Rayhana", store_type="make"
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Robe lin beige",
        price="89.000",
        hashtags=["lin"],
        stock={("beige", "m"): 3, ("beige", "xl"): 0},
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Veste noire",
        price="150.000",
        type_code="jacket",
        hashtags=["veste"],
        stock={("black", "xl"): 2},
    )
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Montre reconditionnée",
        category="electronics",
        type_code=None,
        price="60.000",
        condition="refurbished",
        axes=(),
        stock={(): 4},
        hashtags=["montre"],
    )
    await make_product(
        session,
        other.profile.id,
        other.user_id,
        name="Crème figue",
        category="beauty",
        type_code="skincare",
        price="34.000",
        axes=(),
        stock={(): 0},
        hashtags=["soin"],
    )

    async def found(**params):
        return sorted(names(await list_products(api, **params)))

    assert await found(category="fashion") == ["Robe lin beige", "Veste noire"]
    assert await found(type="jacket") == ["Veste noire"]
    assert await found(condition="refurbished") == ["Montre reconditionnée"]
    assert await found(price_min="60", price_max="100") == [
        "Montre reconditionnée",
        "Robe lin beige",
    ]
    assert await found(price_max="34") == ["Crème figue"]
    assert await found(size="m") == ["Robe lin beige"]
    assert await found(size="xl") == ["Veste noire"]  # the beige XL is sold out: not "in XL"
    assert await found(colour="black") == ["Veste noire"]
    assert await found(colour="beige", size="m") == ["Robe lin beige"]
    assert await found(colour="beige", size="xl") == []  # one cell with both, in stock
    assert await found(in_stock=True) == ["Montre reconditionnée", "Robe lin beige", "Veste noire"]
    assert await found(store=str(other.profile.id)) == ["Crème figue"]
    assert await found(store_type="make") == ["Crème figue"]
    assert await found(hashtag="lin") == ["Robe lin beige"]
    assert await found(hashtag="#Kattan") == ["Robe lin beige"]  # any spelling: one key
    assert await found(hashtag="lina") == []


# ---------- sorts and pages ----------


async def test_sorts_are_neutral_and_the_price_is_what_it_costs_now(api, session, chic):
    now = datetime.now(UTC)
    for i, (name, price, promo) in enumerate(
        [("A", "50.000", None), ("B", "120.000", "40.000"), ("C", "89.000", None)]
    ):
        await make_product(
            session,
            chic.profile.id,
            chic.user_id,
            name=name,
            price=price,
            promo_price=promo,
            promo_ends_at=now + timedelta(days=1) if promo else None,
        )
        await session.execute(
            update(Product)
            .where(Product.name == name)
            .values(published_at=now - timedelta(hours=10 - i))
        )
    await session.commit()
    assert names(await list_products(api)) == ["C", "B", "A"]  # newest first
    assert names(await list_products(api, sort="price_asc")) == ["B", "A", "C"]  # B costs 40 now
    assert names(await list_products(api, sort="price_desc")) == ["C", "A", "B"]
    r = await api.get(f"{API}/market/products", params={"sort": "recommended"})
    assert r.status_code == 422  # nothing is "recommended"


@pytest.mark.parametrize("sort", ["newest", "price_asc", "price_desc"])
async def test_pages_follow_each_other_without_gaps_or_repeats(api, session, chic, sort):
    for i in range(7):
        await make_product(
            session,
            chic.profile.id,
            chic.user_id,
            name=f"Produit {i}",
            price="50.000" if i % 2 else "70.000",  # equal prices: the order stays stable
        )
    seen, cursor, pages = [], None, 0
    while True:
        params = {"sort": sort, "limit": 3, **({"cursor": cursor} if cursor else {})}
        page = await list_products(api, **params)
        seen += names(page)
        pages += 1
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert pages == 3 and len(seen) == 7 and len(set(seen)) == 7  # never endless, none twice
    r = await api.get(f"{API}/market/products", params={"cursor": "not-a-cursor!"})
    assert r.status_code == 422 and code(r) == "invalid_cursor"


async def test_the_page_size_is_a_setting(api, session, chic):
    for i in range(3):
        await make_product(session, chic.profile.id, chic.user_id, name=f"P{i}")
    session.add(Setting(key="market_page_size", value=2))
    await session.commit()
    page = await list_products(api)
    assert len(page["items"]) == 2 and page["next_cursor"]


async def test_arrives_recently_is_the_newest_by_date(api, session, chic):
    now = datetime.now(UTC)
    for i in range(4):
        await make_product(session, chic.profile.id, chic.user_id, name=f"P{i}")
        await session.execute(
            update(Product)
            .where(Product.name == f"P{i}")
            .values(published_at=now - timedelta(hours=4 - i))
        )
    session.add(Setting(key="market_recent_count", value=3))
    await session.commit()
    r = await api.get(f"{API}/market/recent")
    assert r.status_code == 200
    assert [c["name"] for c in r.json()["items"]] == ["P3", "P2", "P1"]
    assert set(r.json()) == {"items"}


# ---------- the card's facts ----------


async def test_a_price_drop_is_a_fact_of_the_last_change(api, session, chic):
    now = datetime.now(UTC)
    dropped = await make_product(
        session, chic.profile.id, chic.user_id, name="Baissé", price="89.000"
    )
    raised = await make_product(
        session, chic.profile.id, chic.user_id, name="Remonté", price="95.000"
    )
    old = await make_product(session, chic.profile.id, chic.user_id, name="Ancien", price="89.000")
    session.add_all(
        [
            ProductEvent(
                product_id=dropped.id, kind="price_changed", data={"old": "99.000", "new": "89.000"}
            ),
            ProductEvent(
                product_id=raised.id,
                kind="price_changed",
                data={"old": "99.000", "new": "89.000"},
                created_at=now - timedelta(hours=2),
            ),
            ProductEvent(
                product_id=raised.id, kind="price_changed", data={"old": "89.000", "new": "95.000"}
            ),
            ProductEvent(
                product_id=old.id,
                kind="price_changed",
                data={"old": "99.000", "new": "89.000"},
                created_at=now - timedelta(days=60),
            ),
        ]
    )
    await session.commit()
    cards = {c["name"]: c for c in (await list_products(api))["items"]}
    assert cards["Baissé"]["price_drop"]["from"] == "99.000"
    assert cards["Baissé"]["price_drop"]["to"] == "89.000" and cards["Baissé"]["price_drop"]["at"]
    assert cards["Remonté"]["price_drop"] is None  # the last change raised it
    assert cards["Ancien"]["price_drop"] is None  # lowered long ago


async def test_the_readers_own_state(api, session, signup, chic):
    mine = await make_product(session, chic.profile.id, chic.user_id, name="Robe")
    headers, _ = await buyer(session, signup)
    r = await api.put(f"{API}/market/products/{mine.id}/save", headers=headers)
    assert r.status_code == 200 and r.json() == {"product_id": str(mine.id), "saved": True}
    assert (await list_products(api, headers=headers))["items"][0]["viewer"]["saved"] is True
    # The store sees "Votre produit", and only its own readers' state is its own.
    assert (await list_products(api, headers=chic.headers))["items"][0]["viewer"] == {
        "saved": False,
        "alert": False,
        "is_owner": True,
    }
    r = await api.delete(f"{API}/market/products/{mine.id}/save", headers=headers)
    assert r.json()["saved"] is False
    assert (await list_products(api, headers=headers))["items"][0]["viewer"]["saved"] is False
    r = await api.put(f"{API}/market/products/{uuid.uuid4()}/save", headers=headers)
    assert r.status_code == 404 and code(r) == "product_not_found"
    assert (await api.put(f"{API}/market/products/{mine.id}/save")).status_code == 401


async def test_the_listing_is_a_fixed_number_of_queries(
    api, session, signup, verified_stores, chic
):
    """Cards are built in batch: more products must not mean more queries per product."""
    from sqlalchemy import event

    other = await open_store(session, signup, verified_stores, name="Dar Rayhana")
    for i in range(3):
        await make_product(session, chic.profile.id, chic.user_id, name=f"A{i}")
        await make_product(session, other.profile.id, other.user_id, name=f"B{i}")
    counter = {"n": 0}
    sync_engine = session.bind.sync_engine

    def count(*_args, **_kw):
        counter["n"] += 1

    event.listen(sync_engine, "before_cursor_execute", count)
    try:
        await list_products(api, governorate="sfax")
        few = counter["n"]
        for i in range(6):
            await make_product(session, chic.profile.id, chic.user_id, name=f"C{i}")
        counter["n"] = 0
        await list_products(api, governorate="sfax")
        many = counter["n"]
    finally:
        event.remove(sync_engine, "before_cursor_execute", count)
    assert many <= few + 4  # a quote per store at most, not per product (and the extra commits)


async def test_a_bulky_parcel_adds_the_stores_supplement(api, session, chic):
    """The parcel size joins the quote: the store's supplement for "volumineux" is in the total."""
    from app.models.stores import StoreDelivery

    delivery = await session.get(StoreDelivery, chic.profile.id)
    delivery.parcel_supplements = {"large": "15.000"}
    await session.commit()
    await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Table basse",
        price="250.000",
        parcel_size_code="large",
    )
    await make_product(session, chic.profile.id, chic.user_id, name="Robe", price="89.000")
    by_name = {c["name"]: c for c in (await list_products(api, governorate="sfax"))["items"]}
    assert by_name["Table basse"]["delivery"]["fee"] == "22.000"
    assert by_name["Table basse"]["delivery"]["total"] == "272.000"
    assert by_name["Robe"]["delivery"]["fee"] == "7.000"
