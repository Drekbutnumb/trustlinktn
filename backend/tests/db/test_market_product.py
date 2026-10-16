"""The public product page (CAT-8): photos with their facts, the sheet, the options with what is in
stock, the price history, delivery, the store and its numbers, other products of the store. Hard
rules: no exact stock, no owner, no money passes through the site, `as_pictured` without numbers
before the minimum of answers (test_market_holes.py), a product that is not on the Marché is a
404."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.models.catalogue import Product, ProductEvent
from app.models.stores import StoreDetails
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, add_photo, buyer, code, open_store, relax_limits

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def page(api, product_id, headers=None, **params):
    r = await api.get(f"{API}/market/products/{product_id}", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


async def test_the_page_has_everything_to_decide(api, session, chic):
    now = datetime.now(UTC)
    p = await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Robe lin beige",
        description="Robe droite en lin lavé.",
        price="89.000",
        promo_price="79.000",
        promo_ends_at=now + timedelta(days=2),
        warranty_months=6,
        warranty_by="store",
        hashtags=["lin", "robe"],
        facts=[
            {"field": "material", "label": "Matière", "value": "100 % lin"},
            {"field": None, "label": "Longueur", "value": "105 cm en M"},
        ],
        extra_lines=[{"label": "Entretien", "value": "lavable à 30°"}],
        size_guide={"unit": "cm", "columns": ["Taille", "Poitrine"], "rows": [["M", "92"]]},
        stock={("beige", "m"): 3, ("beige", "l"): 1, ("terracotta", "m"): 0},
    )
    photo = await add_photo(
        session,
        p,
        chic.user_id,
        0,
        facts={
            "seen_earlier_on": {
                "platform": "instagram",
                "handle": "other.shop",
                "url": "https://www.instagram.com/other.shop/",
                "first_seen": "2026-09-01",
                "match": "identical",
            },
            "seen_earlier_on_staff": {"platform": "instagram", "url": "x"},  # staff only
        },
    )
    await add_photo(session, p, chic.user_id, 1)
    session.add_all(
        [
            ProductEvent(
                product_id=p.id,
                kind="price_changed",
                data={"old": "99.000", "new": "89.000"},
                created_at=now - timedelta(days=5),
            ),
            ProductEvent(
                product_id=p.id,
                kind="price_changed",
                data={"old": "109.000", "new": "99.000"},
                created_at=now - timedelta(days=20),
            ),
        ]
    )
    await session.commit()

    out = await page(api, p.id, governorate="sfax")
    assert out["name"] == "Robe lin beige" and out["currency"] == "TND"
    assert out["price"] == "89.000" and out["promo_price"] == "79.000" and out["promo_ends_at"]
    assert out["category_code"] == "fashion" and out["type_code"] == "dress"
    assert out["warranty_months"] == 6 and out["warranty_by"] == "store"
    assert out["hashtags"] == ["lin", "robe"]
    assert out["facts"] == [
        {"field": "material", "label": "Matière", "value": "100 % lin"},
        {"field": None, "label": "Longueur", "value": "105 cm en M"},
    ]
    assert out["extra_lines"] == [{"label": "Entretien", "value": "lavable à 30°"}]
    assert out["size_guide"]["rows"] == [["M", "92"]]
    # Photos, in order, with the public photo fact (never the staff-only one).
    assert len(out["photos"]) == 2 and out["photos"][0]["id"] == str(photo.id)
    assert out["photos"][0]["facts"]["seen_earlier_on"]["handle"] == "other.shop"
    assert "staff" not in str(out["photos"])
    assert out["photos"][1]["facts"] is None
    # Options: colours and sizes with what is in stock, never the exact stock.
    colour, size = out["axes"]
    assert colour["code"] == "colour" and colour["kind"] == "colour"
    assert colour["name"] == {"fr": "Couleur", "ar": "اللون", "en": "Colour"}
    by_colour = {v["code"]: v for v in colour["values"]}
    assert by_colour["beige"]["hex"] == "#D8C3A5" and by_colour["beige"]["in_stock"] is True
    assert by_colour["terracotta"]["in_stock"] is False
    assert size["code"] == "size_clothes"
    by_size = {v["code"]: v for v in size["values"]}
    assert by_size["m"]["in_stock"] is True and by_size["m"]["low_stock"] is False  # 3 left
    assert by_size["l"]["in_stock"] is True and by_size["l"]["low_stock"] is True  # "plus que 1"
    assert by_size["m"]["name"]["fr"] == "M"
    assert set(by_size["m"]) == {"code", "name", "hex", "in_stock", "low_stock"}  # no stock count
    cells = {tuple(sorted(v["options"].items())): v for v in out["variants"]}
    assert cells[(("colour", "terracotta"), ("size_clothes", "m"))]["in_stock"] is False
    assert set(out["variants"][0]) == {"options", "in_stock", "low_stock", "price"}
    assert out["sold_out"] is False and out["free_option"] is None
    # Price history, newest first, ending with the first price.
    assert [h["price"] for h in out["price_history"]] == ["89.000", "99.000", "109.000"]
    # Delivery: price now + fee = what is given to the delivery person.
    assert out["delivery"] == {
        "governorate": "sfax",
        "delivered": True,
        "fee": "7.000",
        "total": "86.000",
        "delay_days": 2,
    }
    # The store, its numbers (none yet), and what is not available yet.
    assert out["store"]["name"] == "Chic Store" and out["store"]["tier"] == "no_reports"
    assert out["store"]["numbers"] == {"orders_confirmed": 0, "buyers": 0, "ratings_count": 0}
    assert out["as_pictured"] == {
        "available": False,
        "yes": None,
        "answered": None,
        "minimum": 3,
    }  # no answer yet: no number ("pas encore assez de commandes")
    assert out["buyer_photos"] == []
    assert out["comments"] == 0 and out["others"] == []
    assert out["viewer"] == {"saved": False, "alert": False, "is_owner": False}
    assert "owner_user_id" not in str(out) and str(chic.user_id) not in str(out)


async def test_other_products_of_the_store_are_six_at_most_and_public_only(api, session, chic):
    main = await make_product(session, chic.profile.id, chic.user_id, name="Principal")
    for i in range(8):
        await make_product(session, chic.profile.id, chic.user_id, name=f"Autre {i}")
    await make_product(session, chic.profile.id, chic.user_id, name="Brouillon", status="draft")
    out = await page(api, main.id)
    assert len(out["others"]) == 6
    names = {c["name"] for c in out["others"]}
    assert "Principal" not in names and "Brouillon" not in names


async def test_a_free_option_and_no_stock_at_all(api, session, chic):
    p = await make_product(
        session,
        chic.profile.id,
        chic.user_id,
        name="Eau de rose",
        category="beauty",
        type_code="perfume",
        axes=(),
        free_option={"name": "Contenance", "values": ["50 ml", "100 ml"]},
        stock={(): 0},
    )
    out = await page(api, p.id)
    assert out["free_option"] == {"name": "Contenance", "values": ["50 ml", "100 ml"]}
    assert out["axes"] == [] and out["sold_out"] is True


async def test_a_product_the_marche_does_not_show_is_a_404(api, session, chic):
    for status in ("draft", "review", "scheduled", "paused", "refused", "removed"):
        p = await make_product(session, chic.profile.id, chic.user_id, status=status)
        r = await api.get(f"{API}/market/products/{p.id}")
        assert r.status_code == 404 and code(r) == "product_not_found", status
    shown = await make_product(session, chic.profile.id, chic.user_id)
    r = await api.get(f"{API}/market/products/{shown.id}", params={"governorate": "atlantis"})
    assert r.status_code == 422 and code(r) == "unknown_governorate"
    # Its store pauses: the page stays (it takes no order); it closes: the page goes away.
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(status="paused")
    )
    await session.commit()
    paused = await api.get(f"{API}/market/products/{shown.id}")
    assert paused.status_code == 200 and paused.json()["orderable"] is False
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(status="closed")
    )
    await session.commit()
    assert (await api.get(f"{API}/market/products/{shown.id}")).status_code == 404
    assert (await api.get(f"{API}/market/products/{uuid.uuid4()}")).status_code == 404


async def test_the_viewer_sees_their_own_state_on_the_page(api, session, signup, chic):
    p = await make_product(session, chic.profile.id, chic.user_id)
    headers, _ = await buyer(session, signup)
    await api.put(f"{API}/market/products/{p.id}/save", headers=headers)
    assert (await page(api, p.id, headers))["viewer"]["saved"] is True
    assert (await page(api, p.id, chic.headers))["viewer"]["is_owner"] is True
    # A promotion that ended is not shown on the page either.
    await session.execute(
        update(Product)
        .where(Product.id == p.id)
        .values(promo_price=70, promo_ends_at=datetime.now(UTC) - timedelta(hours=1))
    )
    await session.commit()
    out = await page(api, p.id)
    assert out["promo_price"] is None and out["promo_ends_at"] is None
