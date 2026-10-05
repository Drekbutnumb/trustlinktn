"""The store's products (CAT-2, CAT-4, CAT-5): drafts that autosave, the checks of each field, the
stock grid, publishing, status changes, the history, the list, the set-up step."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product, ProductEvent, ProductVariant
from app.models.stores import Category
from app.models.system import OutboxJob
from app.services import maintenance
from app.services.catalogue.products import end_promotions, release_scheduled
from tests.db.catalogue_api import (
    API,
    PRODUCTS,
    add_photo,
    draft,
    err,
    event_kinds,
    get_product,
    in_days,
    new_id,
    patch,
    publish,
    put_grid,
    ready_product,
    set_setting,
)
from tests.db.test_store_setup import here_store, my_store, steps_of, unverified_store

PHONES = iter(f"2{n:07d}" for n in range(5500000, 5600000))
BEIGE_M = {"colour": "beige", "size_clothes": "m"}
BEIGE_L = {"colour": "beige", "size_clothes": "l"}


@pytest.fixture
def store(signup, verified_stores):
    """A verified store account: (headers, user id, profile)."""

    async def _store():
        headers, user_id = await signup(next(PHONES))
        profile = await verified_stores.add(uuid.UUID(user_id))
        return headers, user_id, profile

    return _store


async def events_of(session, product_id: str) -> list[ProductEvent]:
    return list(
        await session.scalars(
            select(ProductEvent)
            .where(ProductEvent.product_id == uuid.UUID(product_id))
            .order_by(ProductEvent.created_at, ProductEvent.id)
        )
    )


# ---------- who ----------


async def test_a_buyer_has_no_store_and_a_visitor_no_session(api, signup):
    headers, _ = await signup(next(PHONES))
    for r in (
        await api.get(PRODUCTS, headers=headers),
        await api.post(PRODUCTS, json={"category_code": "fashion"}, headers=headers),
        await api.get(f"{PRODUCTS}/{new_id()}", headers=headers),
    ):
        assert r.status_code == 404 and err(r)["code"] == "no_store"
    assert (await api.get(PRODUCTS)).status_code == 401
    assert (await api.post(PRODUCTS, json={"category_code": "fashion"})).status_code == 401


@pytest.mark.parametrize("kind", ["page", "here"])
async def test_a_store_not_verified_yet_has_no_products(api, signup, session, kind):
    """The lock: before verification a store account is a buyer (add_product is locked)."""
    headers, _, _ = await unverified_store(kind, signup, session)
    for r in (
        await api.get(PRODUCTS, headers=headers),
        await api.post(PRODUCTS, json={"category_code": "fashion"}, headers=headers),
        await api.get(f"{PRODUCTS}/{new_id()}", headers=headers),
        await api.patch(f"{PRODUCTS}/{new_id()}", json={"name": "Robe"}, headers=headers),
        await api.delete(f"{PRODUCTS}/{new_id()}", headers=headers),
        await api.put(f"{PRODUCTS}/{new_id()}/variants", json={"variants": []}, headers=headers),
        await api.post(f"{PRODUCTS}/{new_id()}/publish", headers=headers),
        await api.post(f"{PRODUCTS}/{new_id()}/pause", headers=headers),
        await api.post(f"{PRODUCTS}/{new_id()}/resume", headers=headers),
        await api.post(
            f"{PRODUCTS}/{new_id()}/photos", json={"media_id": new_id()}, headers=headers
        ),
        await api.get(f"{PRODUCTS}/{new_id()}/events", headers=headers),
    ):
        assert r.status_code == 403 and err(r)["code"] == "store_not_verified", r.text


async def test_a_product_of_another_store_is_not_found(api, store):
    headers, _, _ = await store()
    other, _, _ = await store()
    product = await ready_product(api, headers)
    pid = product["id"]
    for r in (
        await api.get(f"{PRODUCTS}/{pid}", headers=other),
        await api.patch(f"{PRODUCTS}/{pid}", json={"name": "Vol"}, headers=other),
        await api.delete(f"{PRODUCTS}/{pid}", headers=other),
        await put_grid(api, other, pid, []),
        await api.post(f"{PRODUCTS}/{pid}/publish", headers=other),
        await api.post(f"{PRODUCTS}/{pid}/pause", headers=other),
        await api.get(f"{PRODUCTS}/{pid}/events", headers=other),
        await add_photo(api, other, pid, seed=9),
    ):
        assert r.status_code == 404 and err(r)["code"] == "not_found", r.text
    assert (await api.get(PRODUCTS, headers=other)).json()["items"] == []
    assert (await get_product(api, headers, pid))["name"] == "Robe lin beige"


# ---------- a draft ----------


async def test_a_new_draft_is_empty_and_says_what_is_missing(api, store):
    headers, _, profile = await store()
    p = await draft(api, headers, "fashion")
    assert p["status"] == "draft" and p["profile_id"] == str(profile.id)
    assert p["name"] == "" and p["price"] is None and p["promo_price"] is None
    assert p["currency"] == "TND" and p["condition_code"] == "new"
    assert p["parcel_size_code"] == "small" and p["warranty_months"] is None
    assert p["option_axes"] == [] and p["variants"] == [] and p["photos"] == []
    assert p["stock_total"] == 0 and p["sold_out"] is False
    assert p["missing"] == ["name", "price", "photo", "stock"]  # a size axis is never needed
    assert 0 < p["completeness"] < 50
    assert p["published_at"] is None and p["release_at"] is None and p["review_note"] is None
    assert event_kinds(p) == ["added"]


async def test_the_form_sets_the_defaults(api, store):
    headers, _, _ = await store()
    phone = await draft(api, headers, "electronics")
    assert phone["warranty_months"] == 12 and phone["warranty_by"] == "store"
    assert "brand" in phone["missing"]  # the form's needed line
    sofa = await draft(api, headers, "home")
    assert sofa["parcel_size_code"] == "large" and sofa["warranty_months"] is None
    general = await draft(api, headers, "sport")
    assert general["parcel_size_code"] == "small" and general["missing"][0] == "name"


async def test_the_category_must_be_a_real_one_and_never_a_forbidden_one(api, store):
    headers, _, _ = await store()
    r = await api.post(PRODUCTS, json={"category_code": "nope"}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "category_invalid"
    for code in ("medicine", "weapons", "alcohol", "tobacco", "counterfeit", "animals"):
        r = await api.post(PRODUCTS, json={"category_code": code}, headers=headers)
        assert r.status_code == 422 and err(r)["code"] == "category_forbidden", code
    assert (await api.post(PRODUCTS, json={}, headers=headers)).status_code == 422  # required


async def test_a_draft_can_start_with_fields(api, store):
    headers, _, _ = await store()
    p = await draft(
        api,
        headers,
        "fashion",
        name=" Robe lin ",
        price="89.5",
        type_code="dress",
        hashtags=["#Lin"],
    )
    assert p["name"] == "Robe lin" and p["price"] == "89.500"
    assert p["type_code"] == "dress" and p["hashtags"] == ["lin"]
    r = await api.post(
        PRODUCTS, json={"category_code": "fashion", "price": "0.01"}, headers=headers
    )
    assert r.status_code == 422 and err(r)["code"] == "price_invalid"
    assert (await api.get(PRODUCTS, headers=headers)).json()["counts"]["all"] == 1  # none made


# ---------- PATCH: each field ----------


async def test_patch_checks_everything_before_it_writes_anything(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, name="Robe", price="50")
    r = await patch(api, headers, p["id"], name="Robe lin", price="0.01")
    assert r.status_code == 422 and err(r)["code"] == "price_invalid"
    assert err(r)["field"] == "price"
    now = await get_product(api, headers, p["id"])
    assert now["name"] == "Robe" and now["price"] == "50.000"  # the good name did not go in
    r = await patch(api, headers, p["id"], name="Robe lin", price="55")
    assert r.status_code == 200 and r.json()["name"] == "Robe lin"
    assert (await patch(api, headers, p["id"])).status_code == 200  # nothing to change


async def test_name_and_description_rules(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers)
    r = await patch(api, headers, p["id"], name="x" * 121)
    assert r.status_code == 422 and err(r)["code"] == "name_invalid"
    await set_setting(session, "product_name_max", 20)
    r = await patch(api, headers, p["id"], name="x" * 21)
    assert r.status_code == 422 and err(r)["code"] == "name_invalid"
    assert (await patch(api, headers, p["id"], name="x" * 20)).status_code == 200
    await set_setting(session, "product_description_max", 60)
    r = await patch(api, headers, p["id"], description="y" * 61)
    assert r.status_code == 422 and err(r)["code"] == "description_invalid"
    r = await patch(api, headers, p["id"], name=None, description=None)  # null clears
    assert r.json()["name"] == "" and r.json()["description"] == ""


async def test_the_community_rules_apply_to_every_text(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers)
    r = await patch(api, headers, p["id"], description="Appelez-moi au 22 123 456 pour la robe")
    assert r.status_code == 422 and err(r)["code"] == "phone_number_not_allowed"
    assert err(r)["field"] == "description"
    r = await patch(api, headers, p["id"], name="Robe d'un arnaqueur")
    assert r.status_code == 422 and err(r)["code"] == "accusation_not_allowed"
    assert err(r)["field"] == "name"
    r = await patch(
        api, headers, p["id"], extra_lines=[{"label": "Contact", "value": "+216 22 123 456"}]
    )
    assert r.status_code == 422 and err(r)["code"] == "phone_number_not_allowed"
    assert err(r)["field"] == "extra_lines" and err(r)["index"] == 0
    r = await patch(
        api, headers, p["id"], facts=[{"field": None, "label": "Note", "value": "voleur"}]
    )
    assert r.status_code == 422 and err(r)["code"] == "accusation_not_allowed"
    assert err(r)["field"] == "facts" and err(r)["index"] == 0
    r = await patch(
        api,
        headers,
        p["id"],
        free_option={"name": "Parfum", "values": ["Rose", "appelez 22 123 456"]},
    )
    assert r.status_code == 422 and err(r)["field"] == "free_option" and err(r)["index"] == 1
    assert (await get_product(api, headers, p["id"]))["description"] == ""


async def test_price_rules(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers)
    for bad in ("0", "0.05", "1000001"):
        r = await patch(api, headers, p["id"], price=bad)
        assert r.status_code == 422 and err(r)["code"] == "price_invalid", bad
    r = await patch(api, headers, p["id"], price="12.3456")  # more than three decimals
    assert r.status_code == 422 and err(r)["code"] == "invalid_input"
    r = await patch(api, headers, p["id"], price="12.5")
    assert r.json()["price"] == "12.500"
    r = await patch(api, headers, p["id"], price=None)  # a draft can lose its price
    assert r.status_code == 200 and r.json()["price"] is None and "price" in r.json()["missing"]


async def test_the_promotion_rules(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, price="100")
    ends = in_days(5)
    for bad in (
        {"promo_price": "70"},  # an end date comes with it
        {"promo_ends_at": ends},  # a price comes with it
        {"promo_price": "100", "promo_ends_at": ends},  # not under the price
        {"promo_price": "120", "promo_ends_at": ends},
        {"promo_price": "70", "promo_ends_at": in_days(-1)},  # already over
        {"promo_price": "70", "promo_ends_at": in_days(400)},  # too far
    ):
        r = await patch(api, headers, p["id"], **bad)
        assert r.status_code == 422 and err(r)["code"] == "promo_invalid", bad
    r = await patch(api, headers, p["id"], promo_price="70", promo_ends_at=ends)
    assert r.status_code == 200 and r.json()["promo_price"] == "70.000"
    r = await patch(api, headers, p["id"], price="60")  # the price may not fall under the promo
    assert r.status_code == 422 and err(r)["code"] == "promo_invalid"
    r = await patch(api, headers, p["id"], promo_price=None)
    assert r.json()["promo_price"] is None and r.json()["promo_ends_at"] is None


async def test_condition_warranty_and_parcel(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers)
    r = await patch(
        api,
        headers,
        p["id"],
        condition_code="refurbished",
        warranty_months=6,
        parcel_size_code="medium",
    )
    out = r.json()
    assert out["condition_code"] == "refurbished" and out["parcel_size_code"] == "medium"
    assert out["warranty_months"] == 6 and out["warranty_by"] == "store"  # by default
    out = (await patch(api, headers, p["id"], warranty_by="maker")).json()
    assert out["warranty_by"] == "maker"
    out = (await patch(api, headers, p["id"], warranty_months=0)).json()
    assert out["warranty_months"] is None and out["warranty_by"] is None  # none
    for field, code in (
        ("condition_code", "mint"),
        ("parcel_size_code", "huge"),
    ):
        r = await patch(api, headers, p["id"], **{field: code})
        assert r.status_code == 422 and err(r)["code"] == field.replace("_code", "") + "_invalid"
    r = await patch(api, headers, p["id"], condition_code=None)
    assert r.status_code == 422 and err(r)["code"] == "condition_invalid"
    r = await patch(api, headers, p["id"], warranty_by="nobody")
    assert r.status_code == 422 and err(r)["code"] == "invalid_input"


async def test_type_must_belong_to_the_category(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, "fashion", type_code="dress")
    r = await patch(api, headers, p["id"], type_code="sofa")
    assert r.status_code == 422 and err(r)["code"] == "type_invalid"
    r = await patch(api, headers, p["id"], category_code="home")  # the type no longer fits
    assert r.status_code == 200 and r.json()["type_code"] is None
    r = await patch(api, headers, p["id"], category_code="electronics", type_code="phone")
    assert r.json()["type_code"] == "phone" and r.json()["category_code"] == "electronics"
    assert (await patch(api, headers, p["id"], type_code=None)).json()["type_code"] is None


async def test_the_category_is_fixed_once_the_product_is_sent(api, store):
    headers, _, _ = await store()
    product = await ready_product(api, headers)
    assert (await publish(api, headers, product["id"])).status_code == 200
    r = await patch(api, headers, product["id"], category_code="home")
    assert r.status_code == 409 and err(r)["code"] == "category_locked"
    assert err(r)["status"] == "published"
    r = await patch(api, headers, product["id"], category_code="medicine")
    assert r.status_code == 422 and err(r)["code"] == "category_forbidden"
    assert (await patch(api, headers, product["id"], category_code=None)).status_code == 422
    # paused: the store may move it (a sensitive category then waits for a moderator)
    assert (await api.post(f"{PRODUCTS}/{product['id']}/pause", headers=headers)).status_code == 200
    r = await patch(api, headers, product["id"], category_code="beauty")
    assert r.status_code == 200 and r.json()["category_code"] == "beauty"
    r = await api.post(f"{PRODUCTS}/{product['id']}/resume", headers=headers)
    assert r.status_code == 200 and r.json()["status"] == "review"


async def test_hashtags_are_search_keys(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers)
    r = await patch(api, headers, p["id"], hashtags=["#Lin", "kattan", "كتان", "Robe", "robe"])
    assert r.status_code == 200, r.text
    assert r.json()["hashtags"] == ["lin", "robe"]  # one key for every spelling, no duplicates
    row = await session.scalar(select(Product).where(Product.id == uuid.UUID(p["id"])))
    await session.refresh(row)
    assert row.hashtags == ["lin", "robe"]
    assert (await patch(api, headers, p["id"], hashtags=None)).json()["hashtags"] == []
    for bad in ("123", "a", "#", "x" * 41, "__"):
        r = await patch(api, headers, p["id"], hashtags=["ok", bad])
        assert r.status_code == 422 and err(r)["code"] == "hashtag_invalid", bad
        assert err(r)["field"] == "hashtags"


async def test_hashtags_follow_the_community_rules_and_the_limit(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers)
    r = await patch(api, headers, p["id"], hashtags=["lin", "boutique22123456"])
    assert r.status_code == 422 and err(r)["code"] == "phone_number_not_allowed"
    assert err(r)["field"] == "hashtags" and err(r)["index"] == 1
    r = await patch(api, headers, p["id"], hashtags=["arnaqueur"])
    assert r.status_code == 422 and err(r)["code"] == "accusation_not_allowed"
    r = await patch(api, headers, p["id"], hashtags=[f"mot{chr(97 + i)}" for i in range(9)])
    assert r.status_code == 422 and err(r)["code"] == "too_many_hashtags"
    r = await patch(api, headers, p["id"], hashtags=[f"mot{chr(97 + i)}" for i in range(8)])
    assert r.status_code == 200 and len(r.json()["hashtags"]) == 8
    await set_setting(session, "product_hashtags_max", 2)
    r = await patch(api, headers, p["id"], hashtags=["lin", "robe", "jupe"])
    assert r.status_code == 422 and err(r)["code"] == "too_many_hashtags"


async def test_the_sheet_ready_lines_and_own_lines(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers, "electronics")
    r = await patch(
        api,
        headers,
        p["id"],
        facts=[
            {"field": "brand", "value": "Samsung"},
            {"field": "battery", "value": "87,5"},  # a number line takes a number
            {"field": None, "label": "Couleur de la boîte", "value": "Bleue"},
        ],
        extra_lines=[{"label": "Fabriqué", "value": "en Corée"}],
    )
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["facts"] == [
        {"field": "brand", "label": "Marque", "value": "Samsung"},
        {"field": "battery", "label": "État de la batterie", "value": "87.5"},
        {"field": None, "label": "Couleur de la boîte", "value": "Bleue"},
    ]
    assert out["extra_lines"] == [{"label": "Fabriqué", "value": "en Corée"}]
    assert "brand" not in out["missing"]  # the form's needed line is there
    for bad in (
        [{"field": "nope", "value": "x"}],  # not a ready line
        [{"field": "brand", "value": "a"}, {"field": "brand", "value": "b"}],  # twice
        [{"field": "battery", "value": "plein"}],  # not a number
        [{"field": "battery", "value": "21622123456"}],  # too long for a number
        [{"field": "expiry", "value": "12/10"}],  # not a date
        [{"field": None, "value": "sans nom"}],  # an own line has a label
    ):
        r = await patch(api, headers, p["id"], facts=bad)
        assert r.status_code == 422 and err(r)["code"] == "facts_invalid", bad
    r = await patch(api, headers, p["id"], facts=[{"field": "expiry", "value": "2027-03-01"}])
    assert r.json()["facts"][0]["value"] == "2027-03-01"
    r = await patch(api, headers, p["id"], extra_lines=[{"label": " ", "value": "x"}])
    assert r.status_code == 422  # a blank label: refused by the shape or by the rule
    await set_setting(session, "product_facts_max", 3)
    r = await patch(
        api,
        headers,
        p["id"],
        facts=[{"field": "brand", "value": "A"}, {"field": "model", "value": "B"}],
        extra_lines=[{"label": "a", "value": "b"}, {"label": "c", "value": "d"}],
    )
    assert r.status_code == 422 and err(r)["code"] == "too_many_facts"
    # the brand takes away from publishing's list only while it is there
    assert (await patch(api, headers, p["id"], facts=[])).json()["missing"].count("brand") == 1


async def test_size_guide_free_option_and_excluded_governorates(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, "fashion")
    guide = {"unit": "cm", "columns": ["Taille", "Poitrine"], "rows": [["S", "88"], ["M", "92"]]}
    r = await patch(api, headers, p["id"], size_guide=guide)
    assert r.status_code == 200 and r.json()["size_guide"] == guide
    for bad in (
        {"columns": ["Taille", "Poitrine"], "rows": [["S"]]},  # a cell is missing
        {"columns": ["Taille"], "rows": []},  # no row
        {"columns": [], "rows": [[]]},  # no column
        {"columns": ["T"], "rows": [["x" * 25]]},  # too long
    ):
        r = await patch(api, headers, p["id"], size_guide=bad)
        assert r.status_code == 422 and err(r)["code"] in ("size_guide_invalid", "invalid_input")
    assert (await patch(api, headers, p["id"], size_guide=None)).json()["size_guide"] is None

    r = await patch(
        api,
        headers,
        p["id"],
        free_option={"name": " Parfum ", "values": ["Rose", "rose", "Jasmin"]},
    )
    assert r.json()["free_option"] == {"name": "Parfum", "values": ["Rose", "Jasmin"]}
    for bad in ({"name": "Parfum", "values": []}, {"name": "P", "values": ["x" * 41]}):
        r = await patch(api, headers, p["id"], free_option=bad)
        assert r.status_code == 422 and err(r)["code"] == "free_option_invalid"
    assert (await patch(api, headers, p["id"], free_option=None)).json()["free_option"] is None

    r = await patch(api, headers, p["id"], excluded_governorates=["tozeur", "tozeur", "kebili"])
    assert r.json()["excluded_governorates"] == ["tozeur", "kebili"]
    r = await patch(api, headers, p["id"], excluded_governorates=["atlantis"])
    assert r.status_code == 422 and err(r)["code"] == "excluded_governorates_invalid"


# ---------- the stock grid ----------


async def test_the_axes_come_from_the_lists(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, "fashion")
    r = await patch(api, headers, p["id"], option_axes=["colour", "size_clothes", "colour"])
    assert r.json()["option_axes"] == ["colour", "size_clothes"]
    for bad in (["nope"], ["colour", "size_clothes", "size_shoes", "storage"]):
        r = await patch(api, headers, p["id"], option_axes=bad)
        assert r.status_code == 422 and err(r)["code"] == "option_axes_invalid", bad


async def test_the_grid_is_replaced_as_a_whole(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers, "fashion", option_axes=["colour", "size_clothes"])
    r = await put_grid(
        api,
        headers,
        p["id"],
        [
            {"options": BEIGE_M, "stock": 3},
            {"options": BEIGE_L, "stock": 2, "price": "95"},
        ],
    )
    assert r.status_code == 200, r.text
    out = r.json()
    assert [(v["options"], v["stock"], v["price"]) for v in out["variants"]] == [
        (BEIGE_M, 3, None),
        (BEIGE_L, 2, "95.000"),
    ]
    assert out["stock_total"] == 5 and out["sold_out"] is False
    assert [v["low_stock"] for v in out["variants"]] == [False, True]  # 2 left: "plus que 2"

    r = await put_grid(api, headers, p["id"], [{"options": BEIGE_M, "stock": 1}])
    assert [(v["options"], v["stock"]) for v in r.json()["variants"]] == [(BEIGE_M, 1)]
    rows = list(
        await session.scalars(
            select(ProductVariant).where(ProductVariant.product_id == uuid.UUID(p["id"]))
        )
    )
    assert len(rows) == 2 and sorted(v.removed_at is None for v in rows) == [False, True]  # soft

    # back again: a new live cell, the old one stays in the history
    await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 1}, {"options": BEIGE_L, "stock": 4}]
    )
    assert (
        len(
            list(
                await session.scalars(
                    select(ProductVariant).where(ProductVariant.product_id == uuid.UUID(p["id"]))
                )
            )
        )
        == 3
    )
    r = await put_grid(api, headers, p["id"], [])
    assert r.json()["variants"] == [] and "stock" in r.json()["missing"]


async def test_cells_must_use_the_products_axes_and_known_values(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers, "fashion", option_axes=["colour", "size_clothes"])
    for bad in (
        [{"options": {"colour": "beige"}, "stock": 1}],  # a size is missing
        [{"options": {"colour": "beige", "size_clothes": "m", "storage": "64"}, "stock": 1}],
        [{"options": {"colour": "purple", "size_clothes": "m"}, "stock": 1}],  # unknown value
        [{"options": {}, "stock": 1}],
        [{"options": BEIGE_M, "stock": 1}, {"options": BEIGE_M, "stock": 2}],  # twice
    ):
        r = await put_grid(api, headers, p["id"], bad)
        assert r.status_code == 422 and err(r)["code"] == "variants_invalid", bad
    assert (
        await put_grid(api, headers, p["id"], [{"options": BEIGE_M, "stock": -1}])
    ).status_code == 422
    await set_setting(session, "product_variants_max", 1)
    r = await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 1}, {"options": BEIGE_L, "stock": 1}]
    )
    assert r.status_code == 422 and err(r)["code"] == "variants_invalid"
    plain = await draft(api, headers, "sport")  # no axes: one cell with no options
    r = await put_grid(api, headers, plain["id"], [{"options": {}, "stock": 7}])
    assert r.json()["stock_total"] == 7
    r = await put_grid(api, headers, plain["id"], [{"options": {"colour": "red"}, "stock": 7}])
    assert r.status_code == 422 and err(r)["code"] == "variants_invalid"


async def test_the_free_option_makes_the_grid_of_a_general_product(api, store):
    headers, _, _ = await store()
    p = await draft(
        api, headers, "beauty", free_option={"name": "Parfum", "values": ["Rose", "Jasmin"]}
    )
    r = await put_grid(
        api,
        headers,
        p["id"],
        [{"options": {"free": "Rose"}, "stock": 4}, {"options": {"free": "Jasmin"}, "stock": 0}],
    )
    assert r.status_code == 200 and r.json()["stock_total"] == 4
    r = await put_grid(api, headers, p["id"], [{"options": {"free": "Lavande"}, "stock": 1}])
    assert r.status_code == 422 and err(r)["code"] == "variants_invalid"
    # a value that leaves the option takes its cell with it
    r = await patch(api, headers, p["id"], free_option={"name": "Parfum", "values": ["Rose"]})
    assert [v["options"] for v in r.json()["variants"]] == [{"free": "Rose"}]
    # a colour axis and the free option can share the grid
    r = await patch(api, headers, p["id"], option_axes=["colour"])
    assert r.json()["variants"] == []  # the grid belongs to its axes: send it again
    r = await put_grid(
        api, headers, p["id"], [{"options": {"colour": "red", "free": "Rose"}, "stock": 2}]
    )
    assert r.status_code == 200 and r.json()["stock_total"] == 2
    r = await patch(api, headers, p["id"], free_option=None)
    assert r.json()["variants"] == []


async def test_a_cell_crossing_zero_writes_events_and_a_job_once_the_product_was_public(
    api, store, session
):
    headers, _, _ = await store()
    p = await ready_product(
        api,
        headers,
        cells=[{"options": BEIGE_M, "stock": 3}, {"options": BEIGE_L, "stock": 1}],
    )
    # a draft's grid is not news
    await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 0}, {"options": BEIGE_L, "stock": 1}]
    )
    await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 3}, {"options": BEIGE_L, "stock": 1}]
    )
    assert event_kinds(await get_product(api, headers, p["id"])) == ["added"]
    assert (
        await session.scalars(
            select(OutboxJob).where(OutboxJob.job_type == "product.back_in_stock")
        )
    ).all() == []

    assert (await publish(api, headers, p["id"])).status_code == 200
    r = await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 3}, {"options": BEIGE_L, "stock": 0}]
    )
    assert event_kinds(r.json())[-1] == "sold_out"
    sold = next(e for e in r.json()["events"] if e["kind"] == "sold_out")
    assert sold["data"] == {"options": BEIGE_L, "total": 3}
    r = await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 0}, {"options": BEIGE_L, "stock": 0}]
    )
    assert r.json()["sold_out"] is True and r.json()["stock_total"] == 0
    # stock changing without crossing 0 is not an event
    n = len(r.json()["events"])
    r = await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 0}, {"options": BEIGE_L, "stock": 0}]
    )
    assert len(r.json()["events"]) == n

    r = await put_grid(
        api, headers, p["id"], [{"options": BEIGE_M, "stock": 5}, {"options": BEIGE_L, "stock": 0}]
    )
    back = next(e for e in r.json()["events"] if e["kind"] == "back_in_stock")
    assert back["data"] == {"options": BEIGE_M, "total": 5}
    jobs = list(
        await session.scalars(
            select(OutboxJob).where(OutboxJob.job_type == "product.back_in_stock")
        )
    )
    assert [j.payload for j in jobs] == [{"product_id": p["id"], "options": BEIGE_M}]


# ---------- publishing ----------


async def test_publishing_says_what_is_missing(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, "electronics")
    r = await publish(api, headers, p["id"])
    assert r.status_code == 422 and err(r)["code"] == "product_incomplete"
    assert err(r)["missing"] == ["name", "price", "photo", "stock", "brand"]
    await patch(api, headers, p["id"], name="Galaxy A54", price="650")
    await add_photo(api, headers, p["id"])
    await put_grid(api, headers, p["id"], [{"options": {}, "stock": 2}])
    r = await publish(api, headers, p["id"])
    assert err(r)["missing"] == ["brand"]
    await patch(api, headers, p["id"], facts=[{"field": "brand", "value": "Samsung"}])
    out = (await publish(api, headers, p["id"])).json()
    assert out["status"] == "published" and out["missing"] == []
    assert out["completeness"] > 50 and out["published_at"] is not None


async def test_publish_a_complete_product(api, store):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    assert p["missing"] == []
    out = (await publish(api, headers, p["id"])).json()
    assert out["status"] == "published" and out["release_at"] is None
    assert event_kinds(out) == ["added", "published"]
    # publishing again, or a product that is not a draft: 409
    r = await publish(api, headers, p["id"])
    assert r.status_code == 409 and err(r)["code"] == "product_state_invalid"
    assert err(r)["status"] == "published"


async def test_a_category_that_became_forbidden_cannot_be_published(api, store, session):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    category = await session.get(Category, "fashion")
    category.forbidden = True
    await session.commit()
    try:
        r = await publish(api, headers, p["id"])
        assert r.status_code == 422 and err(r)["code"] == "category_forbidden"
    finally:
        category.forbidden = False
        await session.commit()


async def test_a_future_release_schedules_the_product(api, store, session):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    for bad in (in_days(-1), in_days(400)):
        r = await publish(api, headers, p["id"], release_at=bad)
        assert r.status_code == 422 and err(r)["code"] == "release_at_invalid"
    r = await publish(api, headers, p["id"], release_at=in_days(3))
    assert r.status_code == 200 and r.json()["status"] == "scheduled"
    assert r.json()["release_at"] is not None and r.json()["published_at"] is None
    # not yet: the job leaves it alone; on the day it goes online
    assert await maintenance.release_scheduled_products(session) == 0
    await session.commit()
    assert (await get_product(api, headers, p["id"]))["status"] == "scheduled"
    now = datetime.now(UTC) + timedelta(days=4)
    assert await release_scheduled(session, now) == 1
    await session.commit()
    out = await get_product(api, headers, p["id"])
    assert out["status"] == "published" and out["release_at"] is None
    assert out["published_at"] is not None and event_kinds(out) == ["added", "published"]
    assert await release_scheduled(session, now) == 0
    # a scheduled product can be published at once, or moved to another day
    q = await ready_product(api, headers, name="Jupe", seed=2)
    await publish(api, headers, q["id"], release_at=in_days(2))
    r = await publish(api, headers, q["id"], release_at=in_days(6))
    assert r.json()["status"] == "scheduled"
    assert (await publish(api, headers, q["id"])).json()["status"] == "published"


async def test_pause_resume_and_delete(api, store):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    pid = p["id"]
    for r in (
        await api.post(f"{PRODUCTS}/{pid}/pause", headers=headers),  # a draft cannot be paused
        await api.post(f"{PRODUCTS}/{pid}/resume", headers=headers),
    ):
        assert r.status_code == 409 and err(r)["code"] == "product_state_invalid"
    await publish(api, headers, pid)
    r = await api.post(f"{PRODUCTS}/{pid}/pause", headers=headers)
    assert r.status_code == 200 and r.json()["status"] == "paused"
    assert (await api.post(f"{PRODUCTS}/{pid}/pause", headers=headers)).status_code == 409
    r = await api.post(f"{PRODUCTS}/{pid}/resume", headers=headers)
    assert r.json()["status"] == "published"
    assert event_kinds(r.json()) == ["added", "published", "paused", "resumed"]
    assert (await api.post(f"{PRODUCTS}/{pid}/resume", headers=headers)).status_code == 409

    assert (await api.delete(f"{PRODUCTS}/{pid}", headers=headers)).status_code == 204
    out = await get_product(api, headers, pid)  # still readable by its store
    assert out["status"] == "removed" and event_kinds(out)[-1] == "removed"
    assert out["events"][0]["data"] == {"by": "store"}
    for r in (
        await patch(api, headers, pid, name="Autre"),
        await put_grid(api, headers, pid, []),
        await api.post(f"{PRODUCTS}/{pid}/publish", headers=headers),
        await api.post(f"{PRODUCTS}/{pid}/pause", headers=headers),
    ):
        assert r.status_code == 409 and err(r)["code"] == "product_state_invalid"
    assert (
        await api.delete(f"{PRODUCTS}/{pid}", headers=headers)
    ).status_code == 204  # again: nothing
    assert len((await get_product(api, headers, pid))["events"]) == 5


async def test_a_sold_out_product_can_be_resumed(api, store):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    await publish(api, headers, p["id"])
    await api.post(f"{PRODUCTS}/{p['id']}/pause", headers=headers)
    await put_grid(api, headers, p["id"], [{"options": BEIGE_M, "stock": 0}])
    r = await api.post(f"{PRODUCTS}/{p['id']}/resume", headers=headers)
    assert r.status_code == 200 and r.json()["status"] == "published" and r.json()["sold_out"]


# ---------- price history and promotions ----------


async def test_the_price_of_a_published_product_logs_its_change(api, store):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    await patch(api, headers, p["id"], price="95")  # a draft: nothing to log
    assert event_kinds(await get_product(api, headers, p["id"])) == ["added"]
    await publish(api, headers, p["id"])
    r = await patch(api, headers, p["id"], price="79.9")
    ev = r.json()["events"][0]
    assert ev["kind"] == "price_changed" and ev["data"] == {"old": "95.000", "new": "79.900"}
    n = len(r.json()["events"])
    assert len((await patch(api, headers, p["id"], price="79.9")).json()["events"]) == n  # same
    assert len((await patch(api, headers, p["id"], name="Robe lin")).json()["events"]) == n


async def test_a_promotion_starts_and_a_job_ends_it(api, store, session):
    headers, _, _ = await store()
    p = await ready_product(api, headers, price="100")
    await publish(api, headers, p["id"])
    ends = in_days(3)
    r = await patch(api, headers, p["id"], promo_price="80", promo_ends_at=ends)
    ev = r.json()["events"][0]
    assert ev["kind"] == "promo_started" and ev["data"]["price"] == "100.000"
    assert ev["data"]["promo_price"] == "80.000"
    # not yet over: the job leaves it
    assert await maintenance.end_promotions(session) == 0
    later = datetime.now(UTC) + timedelta(days=4)
    assert await end_promotions(session, later) == 1
    await session.commit()
    out = await get_product(api, headers, p["id"])
    assert out["promo_price"] is None and out["promo_ends_at"] is None and out["price"] == "100.000"
    ended = out["events"][0]
    assert ended["kind"] == "promo_ended" and ended["data"]["reason"] == "ended"
    assert await end_promotions(session, later) == 0
    # a promotion taken off by the store, and one replaced
    r = await patch(api, headers, p["id"], promo_price="90", promo_ends_at=ends)
    r = await patch(api, headers, p["id"], promo_price="85")
    kinds = [e["kind"] for e in r.json()["events"][:3]]
    assert kinds == ["promo_started", "promo_ended", "promo_started"]
    r = await patch(api, headers, p["id"], promo_price=None)
    assert r.json()["events"][0]["kind"] == "promo_ended"
    assert r.json()["events"][0]["data"]["reason"] == "removed"


async def test_the_maintenance_run_does_both_jobs(api, store, session):
    headers, _, _ = await store()
    soon = await ready_product(api, headers, name="Jupe", seed=2)
    await publish(api, headers, soon["id"], release_at=in_days(1))
    live = await ready_product(api, headers, price="100")
    await publish(api, headers, live["id"])
    await patch(api, headers, live["id"], promo_price="70", promo_ends_at=in_days(2))
    pending = await draft(api, headers, price="50")  # a draft's promotion ends without an event
    await patch(api, headers, pending["id"], promo_price="40", promo_ends_at=in_days(1))
    assert await maintenance.run_catalogue_schedule(session) == 0  # nothing is due yet

    past = datetime.now(UTC) - timedelta(minutes=5)
    for product_id, column in (
        (soon["id"], {"release_at": past}),
        (live["id"], {"promo_ends_at": past}),
        (pending["id"], {"promo_ends_at": past}),
    ):
        await session.execute(
            update(Product).where(Product.id == uuid.UUID(product_id)).values(**column)
        )
    await session.commit()
    assert await maintenance.run_catalogue_schedule(session) == 3  # 1 released + 2 promotions
    await session.commit()
    assert await maintenance.run_catalogue_schedule(session) == 0  # and only once

    out = await get_product(api, headers, soon["id"])
    assert out["status"] == "published" and event_kinds(out) == ["added", "published"]
    out = await get_product(api, headers, live["id"])
    assert out["promo_price"] is None and event_kinds(out)[-1] == "promo_ended"
    out = await get_product(api, headers, pending["id"])
    assert out["promo_price"] is None and event_kinds(out) == ["added"]


async def test_a_promotion_already_over_when_the_product_goes_online_is_dropped(
    api, store, session
):
    headers, _, _ = await store()
    p = await ready_product(api, headers, price="100")
    await patch(api, headers, p["id"], promo_price="70", promo_ends_at=in_days(2))
    await publish(api, headers, p["id"], release_at=in_days(1))
    assert await release_scheduled(session, datetime.now(UTC) + timedelta(days=3)) == 1
    await session.commit()
    out = await get_product(api, headers, p["id"])
    assert out["promo_price"] is None and event_kinds(out) == ["added", "published"]


# ---------- the list and the history ----------


async def test_the_list_pages_filters_and_counts(api, store):
    headers, _, _ = await store()
    robe = await ready_product(api, headers, name="Robe lin", hashtags=["#kattan"])
    await publish(api, headers, robe["id"])
    jupe = await ready_product(api, headers, name="Jupe plissée", seed=2)
    await publish(api, headers, jupe["id"])
    await put_grid(api, headers, jupe["id"], [{"options": BEIGE_M, "stock": 0}])  # sold out
    huile = await ready_product(api, headers, category="food_craft", name="Huile d'olive", seed=3)
    await draft(api, headers, "sport", name="Ballon")
    r = await api.get(PRODUCTS, headers=headers)
    page = r.json()
    assert [i["name"] for i in page["items"]] == [
        "Ballon",
        "Huile d'olive",
        "Jupe plissée",
        "Robe lin",
    ]
    assert page["counts"] == {"all": 4, "published": 2, "draft": 2, "review": 0, "sold_out": 1}
    row = {i["name"]: i for i in page["items"]}
    assert row["Robe lin"]["status"] == "published" and row["Robe lin"]["price"] == "89.000"
    assert row["Robe lin"]["stock_total"] == 3 and row["Robe lin"]["variants"] == 1
    assert row["Robe lin"]["sold_out"] is False and row["Jupe plissée"]["sold_out"] is True
    assert row["Robe lin"]["photo"]["url"] and row["Robe lin"]["photo"]["thumb_url"]
    assert row["Ballon"]["photo"] is None and row["Ballon"]["price"] is None
    assert row["Robe lin"]["hashtags"] == ["lin"] and row["Robe lin"]["type_code"] is None
    assert row["Robe lin"]["completeness"] > row["Ballon"]["completeness"]
    assert row["Robe lin"]["published_at"] is not None and row["Robe lin"]["release_at"] is None

    first = (await api.get(f"{PRODUCTS}?limit=3", headers=headers)).json()
    assert len(first["items"]) == 3 and first["next_cursor"]
    second = (
        await api.get(f"{PRODUCTS}?limit=3&cursor={first['next_cursor']}", headers=headers)
    ).json()
    assert [i["name"] for i in second["items"]] == ["Robe lin"] and second["next_cursor"] is None
    assert (await api.get(f"{PRODUCTS}?cursor=zzz", headers=headers)).status_code == 422

    def names(query: str):
        return api.get(f"{PRODUCTS}?{query}", headers=headers)

    assert [i["name"] for i in (await names("status=published")).json()["items"]] == [
        "Jupe plissée",
        "Robe lin",
    ]
    assert [i["name"] for i in (await names("category=food_craft")).json()["items"]] == [
        huile["name"]
    ]
    sold = (await names("status=sold_out")).json()["items"]
    assert [i["name"] for i in sold] == ["Jupe plissée"]  # the count of the tab, as a filter
    assert [i["name"] for i in (await names("q=plis")).json()["items"]] == ["Jupe plissée"]
    assert [i["name"] for i in (await names("q=kattan")).json()["items"]] == [
        "Robe lin"
    ]  # a hashtag
    assert (await names("q=%25")).json()["items"] == []  # a % is not a wildcard
    r = await names("status=nope")
    assert r.status_code == 422 and err(r)["code"] == "status_invalid"
    assert (await names("limit=0")).status_code == 422


async def test_removed_products_are_listed_only_when_asked_for(api, store):
    headers, _, _ = await store()
    a = await draft(api, headers, name="Un")
    await draft(api, headers, name="Deux")
    await api.delete(f"{PRODUCTS}/{a['id']}", headers=headers)
    page = (await api.get(PRODUCTS, headers=headers)).json()
    assert [i["name"] for i in page["items"]] == ["Deux"] and page["counts"]["all"] == 1
    removed = (await api.get(f"{PRODUCTS}?status=removed", headers=headers)).json()
    assert [i["name"] for i in removed["items"]] == ["Un"]


async def test_events_are_listed_newest_first_and_page(api, store, session):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    await publish(api, headers, p["id"])
    for _ in range(2):
        await api.post(f"{PRODUCTS}/{p['id']}/pause", headers=headers)
        await api.post(f"{PRODUCTS}/{p['id']}/resume", headers=headers)
    url = f"{PRODUCTS}/{p['id']}/events"
    first = (await api.get(f"{url}?limit=3", headers=headers)).json()
    assert [e["kind"] for e in first["items"]] == ["resumed", "paused", "resumed"]
    second = (await api.get(f"{url}?limit=3&cursor={first['next_cursor']}", headers=headers)).json()
    assert [e["kind"] for e in second["items"]] == ["paused", "published", "added"]
    assert second["next_cursor"] is None
    assert all({"id", "kind", "data", "created_at"} <= set(e) for e in first["items"])
    # the product shows only the latest ten
    for _ in range(4):
        await api.post(f"{PRODUCTS}/{p['id']}/pause", headers=headers)
        await api.post(f"{PRODUCTS}/{p['id']}/resume", headers=headers)
    assert len((await get_product(api, headers, p["id"]))["events"]) == 10
    assert len(await events_of(session, p["id"])) == 14
    assert (await api.get(f"{url}?limit=500", headers=headers)).status_code == 422


# ---------- the set-up step ----------


async def test_the_first_product_step_follows_the_catalogue(api, signup, session):
    headers, *_ = await here_store(signup, session, verified=True, days_ago=30)
    assert steps_of(await my_store(api, headers))["first_product"] == (False, False)
    p = await ready_product(api, headers)  # a draft is not a product yet
    assert steps_of(await my_store(api, headers))["first_product"] == (False, False)
    assert (await publish(api, headers, p["id"])).status_code == 200
    assert steps_of(await my_store(api, headers))["first_product"] == (True, False)
    await api.delete(f"{PRODUCTS}/{p['id']}", headers=headers)  # removed: back to nothing
    assert steps_of(await my_store(api, headers))["first_product"] == (False, False)

    # scheduled and in review count too; skipping stays possible
    q = await ready_product(api, headers, name="Jupe", seed=2)
    await publish(api, headers, q["id"], release_at=in_days(2))
    assert steps_of(await my_store(api, headers))["first_product"] == (True, False)
    await api.delete(f"{PRODUCTS}/{q['id']}", headers=headers)
    s = await ready_product(api, headers, category="beauty", name="Sérum", seed=3)
    assert (await publish(api, headers, s["id"])).json()["status"] == "review"
    assert steps_of(await my_store(api, headers))["first_product"] == (True, False)
    await api.delete(f"{PRODUCTS}/{s['id']}", headers=headers)
    r = await api.post(f"{API}/me/store/skip-first-product", headers=headers)
    assert steps_of(r.json())["first_product"] == (True, True)
    await ready_product(api, headers, name="Chemise", seed=4)  # still only a draft: skipped
    assert steps_of(await my_store(api, headers))["first_product"] == (True, True)


async def test_the_owner_of_a_product_is_the_account_that_made_it(api, store, session):
    headers, user_id, profile = await store()
    p = await draft(api, headers)
    row = await session.scalar(select(Product).where(Product.id == uuid.UUID(p["id"])))
    assert row.owner_user_id == uuid.UUID(user_id) and row.profile_id == profile.id
