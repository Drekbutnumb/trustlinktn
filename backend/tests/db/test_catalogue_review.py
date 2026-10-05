"""CAT-10: sensitive categories wait for a moderator before they go online; the moderator
approves, refuses (with words) or removes; the store is told; everything is in the history."""

import uuid

import pytest
from sqlalchemy import select, update

from app.models.images import Notification
from app.models.system import AuditLog
from app.models.users import User
from tests.db.catalogue_api import (
    PRODUCTS,
    add_photo,
    err,
    event_kinds,
    get_product,
    in_days,
    new_id,
    patch,
    publish,
    ready_product,
)

REVIEW = "/api/v1/admin/products/review"
ADMIN = "/api/v1/admin/products"
PHONES = iter(f"2{n:07d}" for n in range(5700000, 5800000))
MOD = "22400001"


@pytest.fixture
def store(signup, verified_stores):
    """A verified store account: (headers, user id, profile)."""

    async def _store():
        headers, user_id = await signup(next(PHONES))
        profile = await verified_stores.add(uuid.UUID(user_id))
        return headers, user_id, profile

    return _store


@pytest.fixture
def moderator(signup, session):
    async def _moderator(role: str = "moderator"):
        headers, user_id = await signup(MOD)
        await session.execute(
            update(User).where(User.id == uuid.UUID(user_id)).values(role_code=role)
        )
        await session.commit()
        return headers

    return _moderator


async def sent_for_review(api, headers, name: str = "Sérum vitamine C", seed: int = 1, **fields):
    """A beauty product (a sensitive category) sent for review."""
    p = await ready_product(
        api,
        headers,
        category="beauty",
        name=name,
        seed=seed,
        facts=[{"field": "origin", "value": "Tunisie"}],
        **fields,
    )
    r = await publish(api, headers, p["id"])
    assert r.status_code == 200 and r.json()["status"] == "review", r.text
    return r.json()


async def notices(session, user_id: str, kind: str) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == uuid.UUID(user_id), Notification.kind == kind
            )
        )
    )


async def test_a_sensitive_category_is_sent_to_review_not_published(api, store):
    headers, _, _ = await store()
    p = await sent_for_review(api, headers)
    assert p["status"] == "review" and p["published_at"] is None
    assert event_kinds(p) == ["added", "submitted"]
    # food and crafts are the other sensitive category; fashion is not
    food = await ready_product(api, headers, category="food_craft", name="Huile d'olive", seed=2)
    assert (await publish(api, headers, food["id"])).json()["status"] == "review"
    plain = await ready_product(api, headers, name="Robe", seed=3)
    assert (await publish(api, headers, plain["id"])).json()["status"] == "published"


async def test_the_queue_is_for_staff_only(api, store, moderator):
    headers, _, _ = await store()
    await sent_for_review(api, headers)
    for r in (
        await api.get(REVIEW, headers=headers),
        await api.post(
            f"{ADMIN}/{new_id()}/decision", json={"decision": "approve"}, headers=headers
        ),
        await api.post(f"{ADMIN}/{new_id()}/remove", json={"reason": "no"}, headers=headers),
    ):
        assert r.status_code == 403, r.text
    assert (await api.get(REVIEW)).status_code == 401
    mod = await moderator()
    assert (await api.get(REVIEW, headers=mod)).status_code == 200


async def test_the_queue_shows_the_sheet_and_the_photos_oldest_first(api, store, moderator):
    headers, _, profile = await store()
    mod = await moderator()
    assert (await api.get(REVIEW, headers=mod)).json() == {"items": [], "total": 0}
    older = await sent_for_review(api, headers, name="Sérum", seed=1)
    await ready_product(api, headers, name="Robe (en ligne)", seed=2)  # not sensitive: not here
    newer = await sent_for_review(
        api, headers, name="Crème de jour", seed=3, description="Hydratante, sans parfum."
    )
    page = (await api.get(REVIEW, headers=mod)).json()
    assert page["total"] == 2
    assert [i["id"] for i in page["items"]] == [older["id"], newer["id"]]  # oldest first
    item = page["items"][1]
    assert item["name"] == "Crème de jour" and item["description"] == "Hydratante, sans parfum."
    assert item["category_code"] == "beauty" and item["price"] == "89.000"
    assert (
        item["store"]["profile_id"] == str(profile.id) and item["store"]["platform"] == "instagram"
    )
    assert item["store"]["handle"] == profile.current_handle
    assert item["facts"] == [{"field": "origin", "label": "Origine", "value": "Tunisie"}]
    assert item["stock_total"] == 5 and len(item["photos"]) == 1 and item["photos"][0]["url"]
    assert item["submitted_at"] and item["review_note"] is None and item["release_at"] is None
    assert len((await api.get(f"{REVIEW}?limit=1", headers=mod)).json()["items"]) == 1
    assert (await api.get(f"{REVIEW}?limit=0", headers=mod)).status_code == 422


async def test_approving_puts_the_product_online_and_tells_the_store(
    api, store, moderator, session
):
    headers, user_id, _ = await store()
    mod = await moderator("admin")
    p = await sent_for_review(api, headers)
    r = await api.post(f"{ADMIN}/{p['id']}/decision", json={"decision": "approve"}, headers=mod)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["id"] == p["id"] and out["status"] == "published" and out["published_at"]
    mine = await get_product(api, headers, p["id"])
    assert mine["status"] == "published" and mine["review_note"] is None
    assert event_kinds(mine) == ["added", "submitted", "approved", "published"]
    [notice] = await notices(session, user_id, "product.approved")
    assert notice.payload == {"product_id": p["id"]}
    audit = await session.scalar(select(AuditLog).where(AuditLog.action == "product.approved"))
    assert audit.target_type == "product" and audit.target_id == p["id"]
    assert (await api.get(REVIEW, headers=mod)).json()["total"] == 0
    # approved once: pausing and resuming does not send it back to review
    assert (await api.post(f"{PRODUCTS}/{p['id']}/pause", headers=headers)).status_code == 200
    r = await api.post(f"{PRODUCTS}/{p['id']}/resume", headers=headers)
    assert r.json()["status"] == "published"
    # nothing to decide any more
    r = await api.post(f"{ADMIN}/{p['id']}/decision", json={"decision": "approve"}, headers=mod)
    assert r.status_code == 409 and err(r)["code"] == "product_state_invalid"


async def test_an_approved_product_with_a_day_chosen_is_scheduled(api, store, moderator):
    headers, _, _ = await store()
    mod = await moderator()
    p = await ready_product(
        api,
        headers,
        category="beauty",
        name="Sérum",
        facts=[{"field": "origin", "value": "Tunisie"}],
    )
    r = await publish(api, headers, p["id"], release_at=in_days(3))
    assert r.json()["status"] == "review" and r.json()["release_at"]  # the day waits for the check
    r = await api.post(
        f"{ADMIN}/{p['id']}/decision",
        json={"decision": "approve", "reason": "Étiquette vue, conforme"},
        headers=mod,
    )
    assert r.json()["status"] == "scheduled" and r.json()["published_at"] is None
    mine = await get_product(api, headers, p["id"])
    assert mine["status"] == "scheduled" and mine["review_note"] == "Étiquette vue, conforme"
    assert mine["events"][0]["kind"] == "approved"  # no `published` yet: it waits for its day
    assert mine["events"][0]["data"] == {"reason": "Étiquette vue, conforme"}


async def test_refusing_needs_words_and_the_store_can_send_it_again(api, store, moderator, session):
    headers, user_id, _ = await store()
    mod = await moderator()
    p = await sent_for_review(api, headers)
    for reason in (None, "", "  ", "no"):
        r = await api.post(
            f"{ADMIN}/{p['id']}/decision",
            json={"decision": "refuse", "reason": reason},
            headers=mod,
        )
        assert r.status_code == 422 and err(r)["code"] == "reason_required", reason
    assert (await get_product(api, headers, p["id"]))["status"] == "review"  # still waiting
    assert (
        await api.post(f"{ADMIN}/{p['id']}/decision", json={"decision": "maybe"}, headers=mod)
    ).status_code == 422

    words = "La liste des ingrédients n'est pas lisible sur les photos."
    r = await api.post(
        f"{ADMIN}/{p['id']}/decision", json={"decision": "refuse", "reason": words}, headers=mod
    )
    assert r.status_code == 200 and r.json()["status"] == "refused"
    mine = await get_product(api, headers, p["id"])
    assert mine["status"] == "refused" and mine["review_note"] == words
    assert mine["events"][0]["kind"] == "refused" and mine["events"][0]["data"] == {"reason": words}
    [notice] = await notices(session, user_id, "product.refused")
    assert notice.payload == {"product_id": p["id"]}
    assert (await api.get(REVIEW, headers=mod)).json()["total"] == 0

    # the store edits it and sends it again: back in the queue, with the last words shown
    assert (
        await patch(api, headers, p["id"], description="Ingrédients : huile, cire.")
    ).status_code == 200
    r = await publish(api, headers, p["id"])
    assert r.json()["status"] == "review"
    item = (await api.get(REVIEW, headers=mod)).json()["items"][0]
    assert item["id"] == p["id"] and item["review_note"] == words
    r = await api.post(f"{ADMIN}/{p['id']}/decision", json={"decision": "approve"}, headers=mod)
    assert r.json()["status"] == "published"
    kinds = event_kinds(await get_product(api, headers, p["id"]))
    assert kinds == ["added", "submitted", "refused", "submitted", "approved", "published"]
    assert (await get_product(api, headers, p["id"]))["review_note"] is None


async def test_a_moderator_can_take_any_product_down(api, store, moderator, session):
    headers, user_id, _ = await store()
    mod = await moderator()
    p = await ready_product(api, headers)
    await publish(api, headers, p["id"])
    for body in ({}, {"reason": ""}, {"reason": "x"}):
        r = await api.post(f"{ADMIN}/{p['id']}/remove", json=body, headers=mod)
        assert r.status_code == 422, body
    reason = "Photos copiées d'un autre site."
    r = await api.post(f"{ADMIN}/{p['id']}/remove", json={"reason": reason}, headers=mod)
    assert r.status_code == 200 and r.json()["status"] == "removed"
    mine = await get_product(api, headers, p["id"])
    assert mine["status"] == "removed" and mine["review_note"] == reason
    assert mine["events"][0]["kind"] == "removed"
    assert mine["events"][0]["data"] == {"by": "moderator", "reason": reason}
    [notice] = await notices(session, user_id, "product.removed")
    assert notice.payload == {"product_id": p["id"]}
    audit = await session.scalar(select(AuditLog).where(AuditLog.action == "product.removed"))
    assert audit.target_id == p["id"] and audit.detail["reason"] == reason
    # nothing more to remove; the store cannot bring it back
    r = await api.post(f"{ADMIN}/{p['id']}/remove", json={"reason": reason}, headers=mod)
    assert r.status_code == 409 and err(r)["code"] == "product_state_invalid"
    assert (await patch(api, headers, p["id"], name="Encore")).status_code == 409
    assert (await api.get(f"{PRODUCTS}?status=removed", headers=headers)).json()["counts"][
        "all"
    ] == 0
    # a product in review can be removed too, and leaves the queue
    q = await sent_for_review(api, headers, name="Sérum", seed=4)
    assert (
        await api.post(f"{ADMIN}/{q['id']}/remove", json={"reason": "Interdit"}, headers=mod)
    ).status_code == 200
    assert (await api.get(REVIEW, headers=mod)).json()["total"] == 0


async def test_unknown_products_and_a_product_that_is_not_in_review(api, store, moderator):
    headers, _, _ = await store()
    mod = await moderator()
    r = await api.post(f"{ADMIN}/{new_id()}/decision", json={"decision": "approve"}, headers=mod)
    assert r.status_code == 404 and err(r)["code"] == "not_found"
    r = await api.post(f"{ADMIN}/{new_id()}/remove", json={"reason": "Interdit"}, headers=mod)
    assert r.status_code == 404
    p = await ready_product(api, headers)  # a draft is not waiting for anything
    r = await api.post(f"{ADMIN}/{p['id']}/decision", json={"decision": "approve"}, headers=mod)
    assert r.status_code == 409 and err(r)["code"] == "product_state_invalid"
    assert err(r)["status"] == "draft"
    await publish(api, headers, p["id"])
    r = await api.post(
        f"{ADMIN}/{p['id']}/decision", json={"decision": "refuse", "reason": "Non"}, headers=mod
    )
    assert r.status_code == 409  # a published product is taken down with `remove`


async def test_changing_a_published_product_to_a_sensitive_category_goes_back_through_review(
    api, store
):
    headers, _, _ = await store()
    p = await ready_product(api, headers)
    await publish(api, headers, p["id"])
    await api.post(f"{PRODUCTS}/{p['id']}/pause", headers=headers)
    assert (await patch(api, headers, p["id"], category_code="beauty")).status_code == 200
    r = await api.post(f"{PRODUCTS}/{p['id']}/resume", headers=headers)
    assert r.json()["status"] == "review"  # a new category, a new check
    assert (await add_photo(api, headers, p["id"], seed=8)).status_code == 201  # still editable
