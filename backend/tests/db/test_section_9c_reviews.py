"""Reviews as drawn (section 9c, REV-1, parts E1 to E5): a review after a finished Marché order
(stars, "comme annoncé", a text of facts, photos), its shape next to the older four-criteria ratings
in every list, "Utile", the store's single answer, and the moderator's check of the photos.

Hard rules under test: the text goes through the guard of comments; a buyer's photo is public only
once a moderator checked it (a hidden one never); "utile" never touches the store's average or
facts; the store never edits or hides a review; both shapes live together. Invented people only.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.commerce import StoreRating, StoreRatingVote
from app.models.community import Media
from app.models.images import Notification
from app.models.system import AuditLog, Setting
from app.models.users import User
from app.services.account_data.export_common import ExportContext
from app.services.account_data.export_market import _ratings as export_ratings
from app.services.community.media import cleanup_orphans
from tests.db.market_world import API, buyer, code, open_store, relax_limits
from tests.db.store_page_world import finished_order, moderator, rate

PAGE = f"{API}/public/stores/chic-store"
TEXT = "Robe conforme aux photos, emballage soigné."


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@dataclass
class World:
    shop: object
    headers: dict[str, str]  # the buyer
    user_id: uuid.UUID
    order: object
    mod: dict[str, str]


@pytest.fixture
async def w(session, signup, verified_stores) -> World:
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    headers, user_id = await buyer(session, signup)
    order = await finished_order(session, shop, user_id)
    return World(shop, headers, user_id, order, await moderator(signup, session))


async def photo(session, owner_id: uuid.UUID, **fields) -> Media:
    """A ready picture of the buyer (as the upload leaves it)."""
    row = dict(
        uploader_user_id=owner_id,
        storage_key=f"media/{uuid.uuid4()}.jpg",
        thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
        mime="image/jpeg",
        size_bytes=1000,
        width=800,
        height=600,
        status="ready",
    )
    media = Media(**{**row, **fields})
    session.add(media)
    await session.commit()
    return media


def body(**over) -> dict:
    return {"stars": 4, "as_described": True, "text": TEXT, "photo_media_ids": [], **over}


async def write(api, headers, order, **over):
    return await api.post(f"{API}/me/orders/{order.id}/review", json=body(**over), headers=headers)


async def reviews(api, headers=None) -> dict:
    r = await api.get(f"{PAGE}/reviews", headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()


async def kinds(session, user_id: uuid.UUID) -> list[str]:
    return list(
        await session.scalars(select(Notification.kind).where(Notification.user_id == user_id))
    )


async def decide(api, mod, rating_id, media_id, decision="show", reason=None):
    return await api.post(
        f"{API}/moderation/review-photos/{rating_id}/{media_id}",
        json={"decision": decision, "reason": reason},
        headers=mod,
    )


# ---------- E1: write a review ----------


async def test_a_buyer_reviews_a_finished_order_and_reads_it_back(api, session, w):
    # the order page asks for the review only when the order says it has one (`rated`)
    detail = (await api.get(f"{API}/me/orders/{w.order.id}", headers=w.headers)).json()
    assert detail["rated"] is False
    none = await api.get(f"{API}/me/orders/{w.order.id}/review", headers=w.headers)
    assert none.status_code == 404
    pic = await photo(session, w.user_id)
    r = await write(api, w.headers, w.order, photo_media_ids=[str(pic.id)])
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["stars"] == 4 and out["as_described"] is True and out["text"] == TEXT
    assert out["order_id"] == str(w.order.id) and out["order_reference"] == w.order.reference
    assert out["store"] == {"name": "Chic Store", "slug": "chic-store"}
    [shown] = out["photos"]  # hers: she sees it before a moderator did
    assert shown["media_id"] == str(pic.id) and shown["state"] == "waiting" and shown["url"]

    # published at once with its proof, the photo waits; the store is told
    rating = await session.get(StoreRating, uuid.UUID(out["id"]))
    assert rating.status == "published" and rating.proof_type == "order"
    assert rating.stars == 4 and rating.matches_photos is None and rating.useful_count == 0
    assert rating.photos == [{"media_id": str(pic.id), "checked": False, "hidden": False}]
    assert "rating.new" in await kinds(session, w.shop.user_id)

    again = await api.get(f"{API}/me/orders/{w.order.id}/review", headers=w.headers)
    assert again.status_code == 200 and again.json()["id"] == out["id"]
    listed = (await api.get(f"{API}/me/orders", headers=w.headers)).json()
    assert [o["rated"] for o in listed if o["id"] == str(w.order.id)] == [True]
    detail = (await api.get(f"{API}/me/orders/{w.order.id}", headers=w.headers)).json()
    assert detail["rated"] is True


async def test_one_review_per_order_and_never_a_second_shape(api, session, signup, w):
    assert (await write(api, w.headers, w.order)).status_code == 201
    r = await write(api, w.headers, w.order, stars=1)
    assert r.status_code == 409 and code(r) == "already_reviewed"
    # an older four-criteria rating of an order counts as its review
    other = await finished_order(session, w.shop, w.user_id)
    await rate(session, w.shop, w.user_id, order=other)
    r = await write(api, w.headers, other)
    assert r.status_code == 409 and code(r) == "already_reviewed"
    # and the older route refuses an order that has a review
    r = await api.post(
        f"{API}/ratings",
        json={
            "order_id": str(w.order.id),
            "matches_photos": 5,
            "delivery_time": 5,
            "communication": 5,
            "packaging": 5,
        },
        headers=w.headers,
    )
    assert r.status_code == 409 and code(r) == "already_rated"


async def test_only_her_own_received_marche_order_within_the_window(api, session, signup, w):
    not_received = await finished_order(session, w.shop, w.user_id, buyer_received_at=None)
    r = await write(api, w.headers, not_received)
    assert r.status_code == 409 and code(r) == "not_received_yet"
    # an order typed by the store (its order book) gets the same review as a Marché order
    book = await finished_order(session, w.shop, w.user_id, source="book")
    r = await write(api, w.headers, book)
    assert r.status_code == 201, r.text
    old = await finished_order(session, w.shop, w.user_id, received_ago=timedelta(days=31))
    r = await write(api, w.headers, old)
    assert r.status_code == 409 and code(r) == "review_window_closed"
    recent = await finished_order(session, w.shop, w.user_id, received_ago=timedelta(days=29))
    assert (await write(api, w.headers, recent)).status_code == 201
    # someone else's order is not found, nor is a review of it
    stranger, _ = await buyer(session, signup)
    assert (await write(api, stranger, w.order)).status_code == 404
    assert (
        await api.get(f"{API}/me/orders/{w.order.id}/review", headers=w.headers)
    ).status_code == 404
    # a store never reviews itself
    own = await finished_order(session, w.shop, w.shop.user_id)
    r = await write(api, w.shop.headers, own)
    assert r.status_code == 403 and code(r) == "own_store"
    assert (await api.post(f"{API}/me/orders/{w.order.id}/review", json=body())).status_code == 401


async def test_the_window_is_a_setting(api, session, w):
    session.add(Setting(key="review_window_days", value=1))
    await session.commit()
    r = await write(api, w.headers, w.order)  # received two days ago
    assert r.status_code == 409 and code(r) == "review_window_closed"


async def test_stars_and_the_answer_are_required(api, w):
    for bad in ({"stars": 0}, {"stars": 6}, {"as_described": None}):
        r = await write(api, w.headers, w.order, **bad)
        assert r.status_code == 422, bad
    r = await api.post(f"{API}/me/orders/{w.order.id}/review", json={"stars": 3}, headers=w.headers)
    assert r.status_code == 422
    # the text and the photos are optional
    r = await api.post(
        f"{API}/me/orders/{w.order.id}/review",
        json={"stars": 3, "as_described": False},
        headers=w.headers,
    )
    assert r.status_code == 201 and r.json()["text"] is None and r.json()["photos"] == []


async def test_the_text_goes_through_the_guard_of_comments(api, session, w):
    r = await write(api, w.headers, w.order, text="Appelez-moi au 22 123 456 pour en parler")
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"
    r = await write(api, w.headers, w.order, text="C'est un scammer, attention")
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    r = await write(api, w.headers, w.order, text="x" * 1001)
    assert r.status_code == 422 and code(r) == "invalid_text"
    assert await session.scalar(select(StoreRating.id)) is None  # nothing was written


async def test_photos_are_her_own_finished_unused_pictures_up_to_three(api, session, signup, w):
    pics = [await photo(session, w.user_id) for _ in range(4)]
    r = await write(api, w.headers, w.order, photo_media_ids=[str(p.id) for p in pics])
    assert r.status_code == 422 and code(r) == "too_many_media"
    _, stranger_id = await buyer(session, signup)
    theirs = await photo(session, stranger_id)
    r = await write(api, w.headers, w.order, photo_media_ids=[str(theirs.id)])
    assert r.status_code == 422 and code(r) == "media_invalid"
    pending = await photo(session, w.user_id, status="pending_upload")
    r = await write(api, w.headers, w.order, photo_media_ids=[str(pending.id)])
    assert r.status_code == 422 and code(r) == "media_invalid"
    flagged = await photo(
        session, w.user_id, facts={"check": {"checked": True, "phones": [[0, 0, 0.5, 0.1]]}}
    )
    r = await write(api, w.headers, w.order, photo_media_ids=[str(flagged.id)])
    assert r.status_code == 422 and code(r) == "media_flagged"
    pdf = await photo(session, w.user_id, mime="application/pdf")
    r = await write(api, w.headers, w.order, photo_media_ids=[str(pdf.id)])
    assert r.status_code == 422
    ok = [str(p.id) for p in pics[:3]]
    r = await write(api, w.headers, w.order, photo_media_ids=ok)
    assert r.status_code == 201 and [p["media_id"] for p in r.json()["photos"]] == ok
    # a picture of a review joins no second review
    other = await finished_order(session, w.shop, w.user_id)
    r = await write(api, w.headers, other, photo_media_ids=[ok[0]])
    assert r.status_code == 422 and code(r) == "media_invalid"


async def test_a_picture_can_be_masked_then_sent_and_the_real_upload_works(api, session, w):
    """The whole path: upload, complete, review (the clean copy is the one that is kept)."""
    import httpx

    from tests.images import make_image

    data = make_image(seed=5)
    r = await api.post(
        f"{API}/media/uploads",
        json={"mime": "image/jpeg", "size_bytes": len(data)},
        headers=w.headers,
    )
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
    media_id = ticket["media"]["id"]
    assert (
        await api.post(f"{API}/media/{media_id}/complete", headers=w.headers)
    ).status_code == 200
    r = await write(api, w.headers, w.order, photo_media_ids=[media_id])
    assert r.status_code == 201, r.text
    assert r.json()["photos"][0]["state"] == "waiting" and r.json()["photos"][0]["thumb_url"]


# ---------- E5 + public rule: a photo shows once a moderator checked it ----------


async def test_a_photo_is_public_only_once_a_moderator_showed_it(api, session, signup, w):
    pic = await photo(session, w.user_id)
    rating_id = (await write(api, w.headers, w.order, photo_media_ids=[str(pic.id)])).json()["id"]
    [item] = (await reviews(api))["items"]
    assert item["id"] == rating_id and item["photos"] == []  # waiting: nobody else sees it
    queue = (await api.get(f"{API}/moderation/review-photos", headers=w.mod)).json()
    assert [(q["rating_id"], q["media_id"]) for q in queue] == [(rating_id, str(pic.id))]
    q = queue[0]
    assert q["store"] == {"name": "Chic Store", "slug": "chic-store"} and q["stars"] == 4
    assert q["order_reference"] == w.order.reference and q["url"] and q["thumb_url"]
    assert q["check"] is not None and set(q["check"]) == {"state", "phones", "faces"}
    assert q["rater_user_id"] == str(w.user_id) and q["text"] == TEXT

    r = await decide(api, w.mod, rating_id, pic.id, "show")
    assert r.status_code == 200 and r.json()["state"] == "shown"
    [item] = (await reviews(api))["items"]
    assert len(item["photos"]) == 1 and item["photos"][0]["url"]
    assert (await api.get(f"{API}/moderation/review-photos", headers=w.mod)).json() == []
    mine = (await api.get(f"{API}/me/orders/{w.order.id}/review", headers=w.headers)).json()
    assert mine["photos"][0]["state"] == "shown"
    # the dashboard's reviews (Réputation) and her profile show the same checked photo
    rep = (await api.get(f"{API}/me/store/reputation", headers=w.shop.headers)).json()
    assert len(rep["reviews"][0]["photos"]) == 1
    nick = (await session.get(User, w.user_id)).nickname
    prof = (await api.get(f"{API}/public/profiles/{nick}/reviews")).json()
    assert len(prof["items"][0]["photos"]) == 1
    audit = await session.scalars(
        select(AuditLog.action).where(AuditLog.action.like("review_photo%"))
    )
    assert list(audit) == ["review_photo.show"]


async def test_a_hidden_photo_never_shows_and_the_buyer_is_told_why(api, session, w):
    pic = await photo(session, w.user_id)
    keep = await photo(session, w.user_id)
    rating_id = (
        await write(api, w.headers, w.order, photo_media_ids=[str(pic.id), str(keep.id)])
    ).json()["id"]
    r = await decide(api, w.mod, rating_id, pic.id, "hide")
    assert r.status_code == 422 and code(r) == "reason_required"
    r = await decide(api, w.mod, rating_id, pic.id, "hide", "  ")
    assert r.status_code == 422 and code(r) == "reason_required"
    r = await decide(api, w.mod, rating_id, pic.id, "hide", "Visage visible, non masqué")
    assert r.status_code == 200 and r.json()["state"] == "hidden"
    assert r.json()["reason"] == "Visage visible, non masqué"
    r = await decide(api, w.mod, rating_id, keep.id, "show")
    assert r.status_code == 200
    [item] = (await reviews(api))["items"]
    assert len(item["photos"]) == 1  # only the shown one
    mine = (await api.get(f"{API}/me/orders/{w.order.id}/review", headers=w.headers)).json()
    states = {p["media_id"]: (p["state"], p["reason"], p["url"]) for p in mine["photos"]}
    assert states[str(pic.id)] == ("hidden", "Visage visible, non masqué", None)
    assert states[str(keep.id)][0] == "shown"
    assert "review.photo_hidden" in await kinds(session, w.user_id)
    # a decision is final
    r = await decide(api, w.mod, rating_id, pic.id, "show")
    assert r.status_code == 409 and code(r) == "already_decided"
    r = await decide(api, w.mod, rating_id, keep.id, "hide", "Autre avis")
    assert r.status_code == 409 and code(r) == "already_decided"


async def test_the_photo_queue_is_for_staff_oldest_first(api, session, signup, verified_stores, w):
    plain, _ = await buyer(session, signup)
    assert (await api.get(f"{API}/moderation/review-photos", headers=plain)).status_code == 403
    assert (await api.get(f"{API}/moderation/review-photos")).status_code == 401
    r = await decide(api, plain, uuid.uuid4(), uuid.uuid4(), "show")
    assert r.status_code == 403
    second_buyer, second_id = await buyer(session, signup)
    second_order = await finished_order(session, w.shop, second_id)
    first = await photo(session, w.user_id)
    later = await photo(session, second_id)
    a = (await write(api, w.headers, w.order, photo_media_ids=[str(first.id)])).json()["id"]
    b = (await write(api, second_buyer, second_order, photo_media_ids=[str(later.id)])).json()["id"]
    await session.execute(
        update(StoreRating)
        .where(StoreRating.id == uuid.UUID(a))
        .values(created_at=datetime.now(UTC) - timedelta(hours=5))
    )
    await session.commit()
    queue = (await api.get(f"{API}/moderation/review-photos", headers=w.mod)).json()
    assert [q["rating_id"] for q in queue] == [a, b]
    assert (
        len((await api.get(f"{API}/moderation/review-photos?limit=1", headers=w.mod)).json()) == 1
    )
    # an unknown photo, and a photo of another review, are not found
    assert (await decide(api, w.mod, a, uuid.uuid4())).status_code == 404
    assert (await decide(api, w.mod, a, later.id)).status_code == 404
    assert (await decide(api, w.mod, uuid.uuid4(), first.id)).status_code == 404


async def test_a_moderator_never_checks_the_photos_of_their_own_review(api, session, signup, w):
    mod_headers = w.mod
    mod_id = (await api.get(f"{API}/me", headers=mod_headers)).json()["id"]
    order = await finished_order(session, w.shop, uuid.UUID(mod_id))
    pic = await photo(session, uuid.UUID(mod_id))
    r = await write(api, mod_headers, order, photo_media_ids=[str(pic.id)])
    assert r.status_code == 201, r.text
    r = await decide(api, mod_headers, r.json()["id"], pic.id, "show")
    assert r.status_code == 403 and code(r) == "conflict_of_interest"


async def test_a_review_photo_is_never_swept_as_an_orphan(api, session, w, test_bucket):
    from app.main import app

    pic = await photo(session, w.user_id)
    await write(api, w.headers, w.order, photo_media_ids=[str(pic.id)])
    stray = await photo(session, w.user_id)
    old = datetime.now(UTC) - timedelta(days=400)
    await session.execute(
        update(Media).where(Media.id.in_([pic.id, stray.id])).values(created_at=old)
    )
    await session.commit()
    assert await cleanup_orphans(session, app.state.s3, test_bucket) == 1  # only the stray one
    await session.commit()
    assert await session.get(Media, pic.id) is not None
    assert await session.get(Media, stray.id, populate_existing=True) is None


# ---------- E2: every list says its shape ----------


@pytest.fixture
async def both(api, session, signup, w):
    """One review as drawn (5 stars, comme annoncé: oui) and one older rating (3, 3, 3, 3)."""
    r = await write(api, w.headers, w.order, stars=5)
    assert r.status_code == 201
    _, second_id = await buyer(session, signup)
    order = await finished_order(session, w.shop, second_id)
    await rate(session, w.shop, second_id, order=order, marks=(3, 3, 3, 3), comment="Correct.")
    await session.execute(  # the older rating is the older row
        update(StoreRating)
        .where(StoreRating.rater_user_id == second_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=3))
    )
    await session.commit()
    return r.json()["id"], second_id


async def test_the_store_page_lists_both_shapes_and_the_summary_reads_both(api, w, both):
    page = await reviews(api)
    new, old = page["items"]
    assert new["shape"] == "review" and new["stars"] == 5 and new["criteria"] is None
    assert new["as_described"] is True and new["text"] == TEXT and new["photos"] == []
    assert new["useful_count"] == 0 and new["viewer_useful"] is False and new["replied_at"] is None
    assert old["shape"] == "criteria" and old["stars"] == 3 and old["as_described"] is None
    assert old["criteria"] == {
        "matches_photos": 3,
        "delivery_time": 3,
        "communication": 3,
        "packaging": 3,
    }
    ratings = page["summary"]["ratings"]
    assert ratings["count"] == 2 and ratings["average"] == 4.0  # (5 + 3) / 2
    assert ratings["spread"] == {"1": 0, "2": 0, "3": 1, "4": 0, "5": 1}
    assert ratings["as_described"] == {"yes": 1, "answered": 1}  # an older rating has no answer
    facts = (await api.get(PAGE)).json()["facts"]["ratings"]
    assert facts["average"] == 4.0 and facts["count"] == 2
    assert facts["as_described"] == {"yes": 1, "answered": 1}


async def test_pas_comme_annonce_is_a_fact_next_to_the_average(api, session, signup, w, both):
    third, third_id = await buyer(session, signup)
    order = await finished_order(session, w.shop, third_id)
    assert (await write(api, third, order, as_described=False, stars=2)).status_code == 201
    ratings = (await reviews(api))["summary"]["ratings"]
    assert ratings["count"] == 3 and ratings["average"] == 3.3  # (5 + 3 + 2) / 3
    assert ratings["as_described"] == {"yes": 1, "answered": 2}


async def test_the_other_lists_say_their_shape_too(api, session, w, both):
    review_id, _ = both
    # public ratings list (and a store's recent ratings)
    items = (
        await api.get(f"{API}/public/stores/ratings", params={"url": w.shop.profile.url})
    ).json()["items"]
    by_shape = {i["shape"]: i for i in items}
    assert by_shape["review"]["stars"] == 5 and by_shape["review"]["scores"] == {}
    assert by_shape["review"]["as_described"] is True and by_shape["review"]["photos"] == []
    assert by_shape["criteria"]["stars"] == 3 and by_shape["criteria"]["scores"]["packaging"] == 3
    # the owner's list of ratings to answer, and the answer's response
    mine = (await api.get(f"{API}/stores/ratings", headers=w.shop.headers)).json()
    assert {m["shape"] for m in mine} == {"review", "criteria"}
    review = next(m for m in mine if m["shape"] == "review")
    assert review["stars"] == 5 and review["scores"] == {} and review["as_described"] is True
    # Réputation: both, with the shape fields
    rep = (await api.get(f"{API}/me/store/reputation", headers=w.shop.headers)).json()["reviews"]
    assert {r["shape"] for r in rep} == {"review", "criteria"}
    new = next(r for r in rep if r["rating_id"] == review_id)
    assert new["criteria"] is None and new["stars"] == 5 and new["as_described"] is True
    # Aujourd'hui: both wait for an answer
    today = (await api.get(f"{API}/me/store/today", headers=w.shop.headers)).json()
    tasks = [t for g in today["groups"] for t in g["tasks"] if t["kind"] == "review_to_answer"]
    assert {t["review"]["shape"] for t in tasks} == {"review", "criteria"}
    assert next(t for t in tasks if t["review"]["shape"] == "review")["review"]["criteria"] is None
    # her profile
    nick = (await session.get(User, w.user_id)).nickname
    prof = (await api.get(f"{API}/public/profiles/{nick}/reviews")).json()["items"]
    assert prof[0]["shape"] == "review" and prof[0]["criteria"] is None and prof[0]["stars"] == 5.0
    assert prof[0]["as_described"] is True and prof[0]["store"]["slug"] == "chic-store"
    # the lookup: the count is both, the mean is the one mark, the criteria means are the older's
    ratings = (await api.post(f"{API}/lookup/store", json={"url": w.shop.profile.url})).json()[
        "commerce"
    ]["ratings"]
    assert ratings["count"] == 2 and ratings["average"] == 4.0
    assert ratings["averages"] == {
        "matches_photos": 3.0,
        "delivery_time": 3.0,
        "communication": 3.0,
        "packaging": 3.0,
    }


async def test_a_store_with_only_reviews_as_drawn_has_no_criteria_means(api, session, w):
    assert (await write(api, w.headers, w.order, stars=4)).status_code == 201
    ratings = (await api.post(f"{API}/lookup/store", json={"url": w.shop.profile.url})).json()[
        "commerce"
    ]["ratings"]
    assert ratings == {"count": 1, "averages": None, "average": 4.0}


async def test_her_export_lists_a_review_with_its_photos(session, w):
    pic = await photo(session, w.user_id)
    rating = StoreRating(
        profile_id=w.shop.profile.id,
        rater_user_id=w.user_id,
        proof_type="order",
        order_id=w.order.id,
        stars=4,
        as_described=False,
        comment=TEXT,
        status="published",
        photos=[{"media_id": str(pic.id), "checked": False, "hidden": True, "reason": "Visage"}],
        useful_count=2,
    )
    session.add(rating)
    await session.commit()
    user = await session.get_one(User, w.user_id)
    ctx = ExportContext(s=session, crypto=get_crypto(), user=user, rows_max=100)
    [line] = await export_ratings(ctx)
    assert line["shape"] == "review" and line["stars"] == 4 and line["as_described"] is False
    assert line["matches_photos"] is None and line["useful_count"] == 2
    assert line["photos"] == [{"media_id": str(pic.id), "state": "hidden", "reason": "Visage"}]


# ---------- E3: "Utile" ----------


async def test_useful_one_vote_per_reader_idempotent_and_never_a_mark(
    api, session, signup, w, both
):
    review_id, _ = both
    reader, _ = await buyer(session, signup)
    before = (await api.get(PAGE)).json()["facts"]["ratings"]
    r = await api.put(f"{API}/reviews/{review_id}/useful", headers=reader)
    assert r.status_code == 200 and r.json() == {"useful_count": 1, "viewer_useful": True}
    r = await api.put(f"{API}/reviews/{review_id}/useful", headers=reader)
    assert r.json() == {"useful_count": 1, "viewer_useful": True}  # idempotent
    other, _ = await buyer(session, signup)
    r = await api.put(f"{API}/reviews/{review_id}/useful", headers=other)
    assert r.json() == {"useful_count": 2, "viewer_useful": True}
    # the reader sees her own vote on the store page, a visitor does not
    mine = next(i for i in (await reviews(api, reader))["items"] if i["id"] == review_id)
    anon = next(i for i in (await reviews(api))["items"] if i["id"] == review_id)
    assert mine["useful_count"] == 2 and mine["viewer_useful"] is True
    assert anon["useful_count"] == 2 and anon["viewer_useful"] is False
    r = await api.delete(f"{API}/reviews/{review_id}/useful", headers=reader)
    assert r.status_code == 200 and r.json() == {"useful_count": 1, "viewer_useful": False}
    r = await api.delete(f"{API}/reviews/{review_id}/useful", headers=reader)
    assert r.json() == {"useful_count": 1, "viewer_useful": False}  # idempotent
    # it never touches the store's average, spread or facts
    assert (await api.get(PAGE)).json()["facts"]["ratings"] == before
    assert len(list(await session.scalars(select(StoreRatingVote)))) == 1


async def test_useful_not_by_the_author_nor_the_store_nor_signed_out(api, session, signup, w, both):
    review_id, _ = both
    r = await api.put(f"{API}/reviews/{review_id}/useful", headers=w.headers)
    assert r.status_code == 403 and code(r) == "own_review"
    r = await api.put(f"{API}/reviews/{review_id}/useful", headers=w.shop.headers)
    assert r.status_code == 403 and code(r) == "own_store"
    assert (await api.put(f"{API}/reviews/{review_id}/useful")).status_code == 401
    reader, _ = await buyer(session, signup)
    assert (
        await api.put(f"{API}/reviews/{uuid.uuid4()}/useful", headers=reader)
    ).status_code == 404
    # only a published rating takes a vote
    await session.execute(
        update(StoreRating).where(StoreRating.id == uuid.UUID(review_id)).values(status="rejected")
    )
    await session.commit()
    r = await api.put(f"{API}/reviews/{review_id}/useful", headers=reader)
    assert r.status_code == 404 and code(r) == "review_not_found"


async def test_useful_works_on_an_older_rating_too(api, session, signup, w, both):
    _, second_id = both
    old_id = await session.scalar(
        select(StoreRating.id).where(StoreRating.rater_user_id == second_id)
    )
    reader, _ = await buyer(session, signup)
    r = await api.put(f"{API}/reviews/{old_id}/useful", headers=reader)
    assert r.status_code == 200 and r.json()["useful_count"] == 1
    old = next(i for i in (await reviews(api, reader))["items"] if i["shape"] == "criteria")
    assert old["useful_count"] == 1 and old["viewer_useful"] is True


# ---------- E4: the store's one answer works on both shapes ----------


async def test_the_store_answers_a_review_once_and_can_never_remove_it(api, session, w, both):
    review_id, second_id = both
    old_id = await session.scalar(
        select(StoreRating.id).where(StoreRating.rater_user_id == second_id)
    )
    for rating_id in (review_id, str(old_id)):
        r = await api.post(
            f"{API}/ratings/{rating_id}/reply",
            json={"text": "Merci pour votre avis."},
            headers=w.shop.headers,
        )
        assert r.status_code == 200, r.text
        r = await api.post(
            f"{API}/ratings/{rating_id}/reply", json={"text": "Encore"}, headers=w.shop.headers
        )
        assert r.status_code == 409 and code(r) == "already_replied"
    page = await reviews(api)
    assert all(i["store_reply"] == "Merci pour votre avis." for i in page["items"])
    assert all(i["replied_at"] is not None for i in page["items"])
    assert "rating.replied" in await kinds(session, w.user_id)
    # the store has no route to edit, hide or delete a review
    for method in ("delete", "patch", "put"):
        r = await getattr(api, method)(f"{API}/ratings/{review_id}", headers=w.shop.headers)
        assert r.status_code in (404, 405)
    # and its answer leaves the Aujourd'hui queue
    today = (await api.get(f"{API}/me/store/today", headers=w.shop.headers)).json()
    assert [t for g in today["groups"] for t in g["tasks"] if t["kind"] == "review_to_answer"] == []
