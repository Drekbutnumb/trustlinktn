"""A product's photos (CAT-3): attach my finished uploads, order them, remove them; the photo goes
into the image index like a store post's, and the check flags, never blocks."""

import uuid

import pytest
from sqlalchemy import select

from app.models.community import Media
from app.models.images import Image
from tests.db.catalogue_api import (
    PRODUCTS,
    add_photo,
    draft,
    err,
    get_product,
    new_id,
    publish,
    put_grid,
    ready_product,
    set_setting,
    upload_picture,
)

PHONES = iter(f"2{n:07d}" for n in range(5600000, 5700000))


@pytest.fixture
def store(signup, verified_stores):
    """A verified store account: (headers, user id, profile)."""

    async def _store():
        headers, user_id = await signup(next(PHONES))
        profile = await verified_stores.add(uuid.UUID(user_id))
        return headers, user_id, profile

    return _store


async def photo_ids(api, headers, product_id: str) -> list[str]:
    return [p["id"] for p in (await get_product(api, headers, product_id))["photos"]]


async def attach(api, headers, product_id: str, media_id: str):
    return await api.post(
        f"{PRODUCTS}/{product_id}/photos", json={"media_id": media_id}, headers=headers
    )


async def test_a_photo_joins_the_product_and_the_image_index(api, store, session):
    headers, _, profile = await store()
    p = await draft(api, headers, name="Robe", price="50")
    assert "photo" in p["missing"]
    r = await add_photo(api, headers, p["id"], seed=1)
    assert r.status_code == 201, r.text
    out = r.json()
    assert len(out["photos"]) == 1 and "photo" not in out["missing"]
    photo = out["photos"][0]
    assert photo["url"] and photo["thumb_url"] and photo["width"] and photo["height"]
    assert photo["status"] == "ready" and photo["facts"] is None  # nobody showed it before
    assert out["completeness"] > p["completeness"]

    media = await session.scalar(select(Media).where(Media.id == uuid.UUID(photo["id"])))
    assert str(media.product_id) == p["id"] and media.position == 0
    assert media.post_id is None and media.comment_id is None
    image = await session.scalar(select(Image).where(Image.id == media.image_id))
    assert image.source == "store_photo" and image.profile_id == profile.id  # the store's own


async def test_another_store_showing_the_same_photo_is_a_fact_never_a_block(api, store):
    first, _, first_profile = await store()
    second, _, _ = await store()
    a = await draft(api, first, name="Robe", price="50")
    assert (await add_photo(api, first, a["id"], seed=7)).status_code == 201
    b = await draft(api, second, name="Robe copiée", price="40")
    r = await add_photo(api, second, b["id"], seed=7)  # the very same picture
    assert r.status_code == 201, r.text  # never blocked
    fact = r.json()["photos"][0]["facts"]["seen_earlier_on"]
    assert fact["handle"] == first_profile.current_handle and fact["platform"] == "instagram"
    # the first store's own view of its photo carries no fact against itself
    assert (await get_product(api, first, a["id"]))["photos"][0]["facts"] is None
    # the same store using the same picture on a second product is not "another store"
    c = await draft(api, first, name="Robe bis", price="55")
    r = await add_photo(api, first, c["id"], seed=7)
    assert r.status_code == 201 and r.json()["photos"][0]["facts"] is None


async def test_only_my_finished_unused_pictures_can_join(api, store):
    headers, _, _ = await store()
    other, _, _ = await store()
    p = await draft(api, headers, name="Robe", price="50")
    q = await draft(api, headers, name="Jupe", price="50")
    theirs = await upload_picture(api, other, seed=3)
    r = await attach(api, headers, p["id"], theirs)  # not mine
    assert r.status_code == 422 and err(r)["code"] == "media_invalid"
    assert (await attach(api, headers, p["id"], new_id())).status_code == 422  # not a picture
    unfinished = await api.post(
        "/api/v1/media/uploads", json={"mime": "image/jpeg", "size_bytes": 1000}, headers=headers
    )
    r = await attach(api, headers, p["id"], unfinished.json()["media"]["id"])  # no PUT, no complete
    assert r.status_code == 422 and err(r)["code"] == "media_invalid"
    mine = await upload_picture(api, headers, seed=4)
    assert (await attach(api, headers, p["id"], mine)).status_code == 201
    for target in (p["id"], q["id"]):  # a picture joins one thing only
        r = await attach(api, headers, target, mine)
        assert r.status_code == 422 and err(r)["code"] == "media_invalid"
    assert (
        await api.post(f"{PRODUCTS}/{p['id']}/photos", json={}, headers=headers)
    ).status_code == 422


async def test_a_number_visible_on_a_photo_blocks_it_until_it_is_masked(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers, name="Robe", price="50")
    media_id = await upload_picture(api, headers, seed=5)
    media = await session.get(Media, uuid.UUID(media_id))
    media.facts = {
        "check": {"checked": True, "phones": [[0.1, 0.1, 0.4, 0.1]], "faces": [], "masked": []}
    }
    await session.commit()
    r = await attach(api, headers, p["id"], media_id)
    assert r.status_code == 422 and err(r)["code"] == "media_flagged"
    assert err(r)["media_ids"] == [media_id]
    media.facts = {
        "check": {
            "checked": True,
            "phones": [[0.1, 0.1, 0.4, 0.1]],
            "faces": [],
            "masked": ["phone"],
        }
    }
    await session.commit()
    assert (await attach(api, headers, p["id"], media_id)).status_code == 201


async def test_the_number_of_photos_is_limited(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers, name="Robe", price="50")
    await set_setting(session, "product_photos_max", 2)
    for seed in (1, 2):
        assert (await add_photo(api, headers, p["id"], seed=seed)).status_code == 201
    r = await add_photo(api, headers, p["id"], seed=3)
    assert r.status_code == 422 and err(r)["code"] == "too_many_photos"
    assert len(await photo_ids(api, headers, p["id"])) == 2


async def test_photos_keep_their_order_and_can_be_put_in_another(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, name="Robe", price="50")
    for seed in (1, 2, 3):
        await add_photo(api, headers, p["id"], seed=seed)
    one, two, three = await photo_ids(api, headers, p["id"])  # in the order they came
    r = await api.put(
        f"{PRODUCTS}/{p['id']}/photos/order", json={"media_ids": [three, one, two]}, headers=headers
    )
    assert r.status_code == 200, r.text
    assert [x["id"] for x in r.json()["photos"]] == [three, one, two]
    assert await photo_ids(api, headers, p["id"]) == [three, one, two]
    for bad in (
        [one, two],  # one is missing
        [one, two, three, three],  # twice
        [one, two, new_id()],  # not a photo of this product
        [],
    ):
        r = await api.put(
            f"{PRODUCTS}/{p['id']}/photos/order", json={"media_ids": bad}, headers=headers
        )
        assert r.status_code == 422 and err(r)["code"] == "photos_invalid", bad
    assert await photo_ids(api, headers, p["id"]) == [three, one, two]
    # a new photo goes last
    await add_photo(api, headers, p["id"], seed=4)
    assert (await photo_ids(api, headers, p["id"]))[:3] == [three, one, two]


async def test_removing_a_photo_detaches_it(api, store, session):
    headers, _, _ = await store()
    p = await draft(api, headers, name="Robe", price="50")
    for seed in (1, 2, 3):
        await add_photo(api, headers, p["id"], seed=seed)
    one, two, three = await photo_ids(api, headers, p["id"])
    r = await api.delete(f"{PRODUCTS}/{p['id']}/photos/{two}", headers=headers)
    assert r.status_code == 200 and [x["id"] for x in r.json()["photos"]] == [one, three]
    media = await session.scalar(select(Media).where(Media.id == uuid.UUID(two)))
    await session.refresh(media)
    assert media.product_id is None  # detached, and the image index keeps what the store showed
    assert media.image_id is not None
    positions = list(
        await session.scalars(
            select(Media.position)
            .where(Media.product_id == uuid.UUID(p["id"]))
            .order_by(Media.position)
        )
    )
    assert positions == [0, 1]
    r = await api.delete(f"{PRODUCTS}/{p['id']}/photos/{two}", headers=headers)  # no more there
    assert r.status_code == 404 and err(r)["code"] == "media_not_found"
    assert (
        await api.delete(f"{PRODUCTS}/{p['id']}/photos/{new_id()}", headers=headers)
    ).status_code == 404
    # the detached picture is free again
    assert (await attach(api, headers, p["id"], two)).status_code == 201


async def test_a_product_that_is_sent_keeps_one_photo(api, store):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    only = (await photo_ids(api, headers, p["id"]))[0]
    assert (await publish(api, headers, p["id"])).status_code == 200
    r = await api.delete(f"{PRODUCTS}/{p['id']}/photos/{only}", headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "product_incomplete"
    assert err(r)["missing"] == ["photo"]
    await add_photo(api, headers, p["id"], seed=2)
    assert (
        await api.delete(f"{PRODUCTS}/{p['id']}/photos/{only}", headers=headers)
    ).status_code == 200
    # a draft may lose its last one
    d = await ready_product(api, headers, name="Jupe", seed=9)
    last = (await photo_ids(api, headers, d["id"]))[0]
    r = await api.delete(f"{PRODUCTS}/{d['id']}/photos/{last}", headers=headers)
    assert r.status_code == 200 and "photo" in r.json()["missing"]


async def test_a_removed_product_takes_no_photo(api, store):
    headers, _, _ = await store()
    p = await draft(api, headers, name="Robe", price="50")
    await api.delete(f"{PRODUCTS}/{p['id']}", headers=headers)
    r = await add_photo(api, headers, p["id"], seed=1)
    assert r.status_code == 409 and err(r)["code"] == "product_state_invalid"


async def test_photos_of_a_product_of_another_store_are_off_limits(api, store):
    headers, _, _ = await store()
    other, _, _ = await store()
    p = await ready_product(api, headers)
    only = (await photo_ids(api, headers, p["id"]))[0]
    for r in (
        await api.delete(f"{PRODUCTS}/{p['id']}/photos/{only}", headers=other),
        await api.put(
            f"{PRODUCTS}/{p['id']}/photos/order", json={"media_ids": [only]}, headers=other
        ),
        await put_grid(api, other, p["id"], []),
    ):
        assert r.status_code == 404
    assert await photo_ids(api, headers, p["id"]) == [only]
