"""GET /reference/catalogue (CAT-1): the lists a product form is built from, public."""

import uuid

from sqlalchemy import update

from app.models.stores import Category
from app.models.users import User
from tests.db.catalogue_api import API, set_setting

REFERENCE = f"{API}/reference/catalogue"


async def test_the_catalogue_reference_is_public_and_complete(api):
    r = await api.get(REFERENCE)  # no sign-in
    assert r.status_code == 200, r.text
    body = r.json()

    cats = {c["code"]: c for c in body["categories"]}
    assert cats["fashion"]["form"] == "fashion" and cats["fashion"]["sensitive"] is False
    assert cats["home"]["form"] == "furniture" and cats["home"]["default_parcel_size"] == "large"
    assert cats["electronics"]["form"] == "electronics"
    assert cats["electronics"]["default_warranty_months"] == 12
    assert cats["beauty"]["sensitive"] is True and cats["food_craft"]["sensitive"] is True
    assert cats["sport"]["form"] == "general" and cats["other"]["form"] == "general"
    assert set(cats["fashion"]["name"]) == {"fr", "ar", "en"}

    forbidden = {c["code"] for c in body["forbidden"]}
    assert forbidden == {"medicine", "weapons", "alcohol", "tobacco", "counterfeit", "animals"}
    assert forbidden.isdisjoint(cats)  # never offered as a category

    types = {t["code"]: t for t in body["types"]}
    assert types["dress"]["category_code"] == "fashion" and types["sofa"]["category_code"] == "home"
    assert {c["code"] for c in body["conditions"]} == {"new", "used", "refurbished"}
    assert [p["code"] for p in body["parcel_sizes"]] == ["small", "medium", "large"]
    statuses = {s["code"]: s["public"] for s in body["statuses"]}
    assert statuses == {
        "draft": False,
        "review": False,
        "scheduled": False,
        "published": True,
        "paused": False,
        "refused": False,
        "removed": False,
    }


async def test_axes_come_with_their_values_and_fields_with_their_forms(api):
    body = (await api.get(REFERENCE)).json()
    axes = {a["code"]: a for a in body["option_axes"]}
    assert axes["colour"]["kind"] == "colour" and axes["colour"]["category_codes"] == []
    beige = next(v for v in axes["colour"]["values"] if v["code"] == "beige")
    assert beige["hex"].startswith("#") and beige["name"]["fr"] == "Beige"
    assert [v["code"] for v in axes["size_clothes"]["values"]] == ["xs", "s", "m", "l", "xl", "xxl"]
    assert axes["size_clothes"]["category_codes"] == ["fashion"]
    assert axes["size_clothes"]["values"][0]["hex"] is None
    assert axes["storage"]["category_codes"] == ["electronics"]

    fields = {f["code"]: f for f in body["fields"]}
    assert fields["brand"]["required_forms"] == ["electronics"]
    assert fields["battery"]["kind"] == "number" and fields["battery"]["unit"] == "%"
    assert fields["expiry"]["kind"] == "date" and fields["material"]["required_forms"] == []


async def test_limits_follow_the_settings(api, session):
    limits = (await api.get(REFERENCE)).json()["limits"]
    assert limits["photos_max"] == 8 and limits["hashtags_max"] == 8
    assert limits["name_max"] == 120 and limits["description_max"] == 4000
    assert limits["facts_max"] == 20 and limits["variants_max"] == 60 and limits["low_stock"] == 2
    await set_setting(session, "product_photos_max", 3)
    await set_setting(session, "product_name_max", 500)  # never above the column's 120
    limits = (await api.get(REFERENCE)).json()["limits"]
    assert limits["photos_max"] == 3 and limits["name_max"] == 120


async def test_a_category_switched_off_is_not_offered(api, session):
    await session.execute(update(Category).where(Category.code == "kids").values(active=False))
    await session.commit()
    try:
        body = (await api.get(REFERENCE)).json()
        assert "kids" not in {c["code"] for c in body["categories"]}
        assert "kids" not in {t["category_code"] for t in body["types"]}
    finally:
        await session.execute(update(Category).where(Category.code == "kids").values(active=True))
        await session.commit()


async def test_an_admin_edits_the_limits_with_their_minimums(api, signup, session):
    _, user_id = await signup("22500001")
    await session.execute(
        update(User).where(User.id == uuid.UUID(user_id)).values(role_code="admin")
    )
    await session.commit()
    admin, _ = await signup("22500001")  # signing in again picks the new role

    async def put(key: str, value):
        return await api.put(f"{API}/admin/settings/{key}", json={"value": value}, headers=admin)

    for key in (
        "product_photos_max",
        "product_name_max",
        "product_variants_max",
        "product_facts_max",
    ):
        r = await put(key, 0)  # 0 would break the product window
        assert r.json()["error"]["code"] == "invalid_setting", key
    assert (await put("product_name_max", 5)).json()["error"]["code"] == "invalid_setting"
    for key, value in (
        ("product_hashtags_max", 0),
        ("product_low_stock", 0),
        ("product_photos_max", 4),
    ):
        assert (await put(key, value)).status_code == 200, key
    limits = (await api.get(REFERENCE)).json()["limits"]
    assert limits["photos_max"] == 4 and limits["hashtags_max"] == 0 and limits["low_stock"] == 0
