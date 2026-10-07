"""The Avis tab as drawn (section 9c, part I): filters (all / with photos / not as described) and
the sort "les plus utiles" on the store page and in the store's Réputation, the count of each
filter, the product each review is about, and a review's photo that joins nothing else.

Hard rules under test: only photos a moderator checked count as photos (a waiting or a hidden one
does not); "utile" only orders the list; a product that is not public never shows its name; a
picture on a review is never reused. Invented people and stores only.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from functools import partial

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.commerce import OrderLine, StoreRating
from app.models.community import Media
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, open_store, relax_limits
from tests.db.store_page_world import community, finished_order, moderator, rate

PAGE = f"{API}/public/stores/chic-store/reviews"
MINE = f"{API}/me/store/reputation"
TEXT = "Robe conforme aux photos, emballage soigné."


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


async def photo(session, owner_id: uuid.UUID) -> Media:
    """A ready picture of the buyer (as the upload leaves it)."""
    media = Media(
        uploader_user_id=owner_id,
        storage_key=f"media/{uuid.uuid4()}.jpg",
        thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
        mime="image/jpeg",
        size_bytes=1000,
        width=800,
        height=600,
        status="ready",
    )
    session.add(media)
    await session.commit()
    return media


async def decide(api, mod, rating_id, media_id, decision="show", reason=None):
    return await api.post(
        f"{API}/moderation/review-photos/{rating_id}/{media_id}",
        json={"decision": decision, "reason": reason},
        headers=mod,
    )


@dataclass
class World:
    shop: object
    mod: dict[str, str]
    dress: Product
    bag: Product
    ids: dict[str, str]  # the reviews by letter, oldest first: a, b, c, d, e
    readers: list[dict[str, str]]


async def review(
    api, session, w_shop, mod, buyers, *, product, stars, described, photo_as=None, text=TEXT
) -> str:
    """A finished order of the shop, reviewed through the API. `photo_as`: waiting | shown |
    hidden (what the moderator did with the review's one photo)."""
    headers, user_id = await buyer(session, buyers)
    order = await finished_order(session, w_shop, user_id, product)
    pics = [await photo(session, user_id)] if photo_as else []
    r = await api.post(
        f"{API}/me/orders/{order.id}/review",
        json={
            "stars": stars,
            "as_described": described,
            "text": text,
            "photo_media_ids": [str(p.id) for p in pics],
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    rating_id = r.json()["id"]
    if photo_as == "shown":
        assert (await decide(api, mod, rating_id, pics[0].id, "show")).status_code == 200
    if photo_as == "hidden":
        done = await decide(api, mod, rating_id, pics[0].id, "hide", "visage visible")
        assert done.status_code == 200
    return rating_id


@pytest.fixture
async def w(api, session, signup, verified_stores) -> World:
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    mod = await moderator(signup, session)
    dress = await make_product(session, shop.profile.id, shop.user_id, name="Robe lin beige")
    bag = await make_product(
        session, shop.profile.id, shop.user_id, name="Sac cuir", hashtags=["cuir"]
    )
    mk = partial(review, api, session, shop, mod, signup)
    ids = {
        "a": await mk(product=dress, stars=5, described=True, photo_as="shown"),
        "b": await mk(product=bag, stars=2, described=False),
        "c": await mk(product=dress, stars=4, described=True, photo_as="waiting"),
        "d": await mk(product=bag, stars=1, described=False, photo_as="hidden"),
    }
    # an older rating of the four criteria, without an order
    _, rater = await buyer(session, signup)
    old = await rate(session, shop, rater, order=None, proof_type="receipt_photo")
    ids["e"] = str(old.id)
    readers = [(await buyer(session, signup))[0] for _ in range(3)]
    return World(shop, mod, dress, bag, ids, readers)


async def vote(api, headers, rating_id: str):
    r = await api.put(f"{API}/reviews/{rating_id}/useful", headers=headers)
    assert r.status_code == 200, r.text


async def listed(api, **params) -> dict:
    r = await api.get(PAGE, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def order_of(page: dict, w: World, key: str = "id") -> str:
    """The letters of the reviews in a page, in the order shown (`key`: the id field of a row)."""
    letter = {v: k for k, v in w.ids.items()}
    return "".join(letter[i[key]] for i in page["items"])


# ---------- I1: filters and counts ----------


async def test_the_filters_narrow_the_list_and_the_summary_counts_each_one(api, w):
    everything = await listed(api)
    assert order_of(everything, w) == "edcba"  # newest first, as before
    counts = {"all": 5, "photos": 1, "not_as_described": 2}
    assert everything["summary"]["counts"] == counts

    page = await listed(api, filter="photos")  # only a photo a moderator checked
    assert order_of(page, w) == "a" and len(page["items"][0]["photos"]) == 1
    page = await listed(api, filter="not_as_described")
    assert order_of(page, w) == "db"
    assert {i["as_described"] for i in page["items"]} == {False}
    assert order_of(await listed(api, filter="all"), w) == "edcba"
    # the counts do not move with the filter that is on
    for name in ("all", "photos", "not_as_described"):
        assert (await listed(api, filter=name))["summary"]["counts"] == counts


async def test_a_photo_with_no_hidden_mark_still_counts_and_waiting_or_hidden_ones_do_not(
    api, session, w
):
    # an older row may have no `hidden` key at all
    shown = await session.get(StoreRating, uuid.UUID(w.ids["a"]))
    media_id = shown.photos[0]["media_id"]
    await session.execute(
        update(StoreRating)
        .where(StoreRating.id == shown.id)
        .values(photos=[{"media_id": media_id, "checked": True}])
    )
    await session.commit()
    page = await listed(api, filter="photos")
    assert order_of(page, w) == "a" and page["summary"]["counts"]["photos"] == 1
    # the moderator hides it afterwards
    await session.execute(
        update(StoreRating)
        .where(StoreRating.id == shown.id)
        .values(photos=[{"media_id": media_id, "checked": False, "hidden": True}])
    )
    await session.commit()
    page = await listed(api, filter="photos")
    assert page["items"] == [] and page["summary"]["counts"]["photos"] == 0


async def test_an_unknown_filter_or_sort_is_refused(api, w):
    for bad in ({"filter": "scammers"}, {"sort": "popular"}):
        r = await api.get(PAGE, params=bad)
        assert r.status_code == 422 and code(r) == "invalid_input", bad
    r = await api.get(f"{API}/public/stores/nobody/reviews", params={"filter": "photos"})
    assert r.status_code == 404 and code(r) == "store_not_found"


async def test_a_pending_rating_is_in_no_filter(api, session, signup, w):
    _, rater = await buyer(session, signup)
    await rate(session, w.shop, rater, status="pending", order=None, proof_type="receipt_photo")
    page = await listed(api, filter="all")
    assert page["summary"]["counts"]["all"] == 5 and len(page["items"]) == 5


# ---------- I1: the sort "les plus utiles" ----------


async def test_the_most_useful_come_first_then_the_newest(api, w):
    await vote(api, w.readers[0], w.ids["b"])
    await vote(api, w.readers[1], w.ids["b"])
    await vote(api, w.readers[0], w.ids["a"])
    page = await listed(api, sort="useful")
    assert order_of(page, w) == "baedc"  # b (2), a (1), then the newest: e, d, c
    assert [i["useful_count"] for i in page["items"]] == [2, 1, 0, 0, 0]
    assert order_of(await listed(api, sort="newest"), w) == "edcba"
    assert order_of(await listed(api), w) == "edcba"  # newest is the default
    # filter and sort go together
    assert order_of(await listed(api, sort="useful", filter="not_as_described"), w) == "bd"
    assert order_of(await listed(api, sort="useful", filter="photos"), w) == "a"


async def test_useful_only_orders_the_list_it_never_touches_the_average_or_the_facts(api, w):
    before = await listed(api)
    for reader in w.readers:
        await vote(api, reader, w.ids["d"])
    after = await listed(api, sort="useful")
    assert order_of(after, w)[0] == "d"
    assert after["summary"]["ratings"] == before["summary"]["ratings"]
    assert after["summary"]["how_it_went"] == before["summary"]["how_it_went"]
    assert after["summary"]["counts"] == before["summary"]["counts"]


async def test_pages_follow_the_sort_and_a_cursor_belongs_to_its_sort(api, w):
    await vote(api, w.readers[0], w.ids["b"])
    await vote(api, w.readers[1], w.ids["b"])
    await vote(api, w.readers[0], w.ids["a"])
    for sort, expected in (("useful", "baedc"), ("newest", "edcba")):
        seen, cursor, pages = "", None, 0
        while True:
            params = {"sort": sort, "limit": 2, **({"cursor": cursor} if cursor else {})}
            page = await listed(api, **params)
            seen += order_of(page, w)
            pages += 1
            cursor = page["next_cursor"]
            if cursor is None:
                break
        assert seen == expected and pages == 3, sort  # each review once, in order
    newest_cursor = (await listed(api, sort="newest", limit=2))["next_cursor"]
    useful_cursor = (await listed(api, sort="useful", limit=2))["next_cursor"]
    for sort, cursor in (("useful", newest_cursor), ("newest", useful_cursor)):
        r = await api.get(PAGE, params={"sort": sort, "cursor": cursor})
        assert r.status_code == 422 and code(r) == "invalid_cursor"
    r = await api.get(PAGE, params={"cursor": "not-a-cursor"})
    assert r.status_code == 422 and code(r) == "invalid_cursor"
    # a filtered page has its own end
    page = await listed(api, filter="not_as_described", limit=1, sort="useful")
    assert order_of(page, w) == "b" and page["next_cursor"]
    after = {"filter": "not_as_described", "limit": 1, "sort": "useful"}
    last = await listed(api, cursor=page["next_cursor"], **after)
    assert order_of(last, w) == "d" and last["next_cursor"] is None


# ---------- I1: Réputation, Avis ----------


async def test_reputation_has_the_same_filters_sorts_and_counts(api, w):
    await vote(api, w.readers[0], w.ids["b"])
    await vote(api, w.readers[1], w.ids["b"])
    await vote(api, w.readers[0], w.ids["a"])
    me = w.shop.headers
    r = await api.get(f"{MINE}/reviews", headers=me)
    assert r.status_code == 200, r.text
    page = r.json()
    assert order_of(page, w, "rating_id") == "edcba" and page["next_cursor"] is None
    assert page["counts"] == {"all": 5, "photos": 1, "not_as_described": 2}
    letter = {v: k for k, v in w.ids.items()}

    async def mine(**params) -> list[str]:
        r = await api.get(f"{MINE}/reviews", params=params, headers=me)
        assert r.status_code == 200, r.text
        return [letter[i["rating_id"]] for i in r.json()["items"]]

    assert await mine(sort="useful") == list("baedc")
    assert await mine(filter="photos") == ["a"]
    assert await mine(filter="not_as_described", sort="useful") == list("bd")
    # the owner pages too, and a cursor belongs to its sort
    first = (await api.get(f"{MINE}/reviews", params={"limit": 2}, headers=me)).json()
    assert len(first["items"]) == 2 and first["next_cursor"]
    r = await api.get(
        f"{MINE}/reviews", params={"sort": "useful", "cursor": first["next_cursor"]}, headers=me
    )
    assert r.status_code == 422 and code(r) == "invalid_cursor"
    r = await api.get(f"{MINE}/reviews", params={"filter": "photos", "sort": "oldest"}, headers=me)
    assert r.status_code == 422 and code(r) == "invalid_input"

    # the whole page of Réputation says the same, in the order asked
    whole = (
        await api.get(MINE, params={"reviews_sort": "useful", "reviews_filter": "all"}, headers=me)
    ).json()
    assert [letter[x["rating_id"]] for x in whole["reviews"]] == list("baedc")
    assert whole["review_counts"] == {"all": 5, "photos": 1, "not_as_described": 2}
    none_yet = (await api.get(MINE, params={"reviews_filter": "photos"}, headers=me)).json()
    assert [letter[x["rating_id"]] for x in none_yet["reviews"]] == ["a"]
    plain = (await api.get(MINE, headers=me)).json()
    assert [letter[x["rating_id"]] for x in plain["reviews"]] == list("edcba")


async def test_reputation_reviews_are_the_stores_own_and_need_a_signed_in_owner(
    api, session, signup, verified_stores, w
):
    r = await api.get(f"{MINE}/reviews")
    assert r.status_code == 401
    stranger, _ = await buyer(session, signup)  # no store: a buyer's rights only
    r = await api.get(f"{MINE}/reviews", headers=stranger)
    assert r.status_code == 404 and code(r) == "no_store"
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    page = (await api.get(f"{MINE}/reviews", headers=other.headers)).json()
    assert page["items"] == [] and page["counts"] == {"all": 0, "photos": 0, "not_as_described": 0}


# ---------- I2: the product of a review ----------


async def test_each_review_names_its_product_by_its_public_name(api, session, w):
    page = await listed(api)
    by_id = {i["id"]: i["product"] for i in page["items"]}
    assert by_id[w.ids["a"]] == {"id": str(w.dress.id), "name": "Robe lin beige"}
    assert by_id[w.ids["b"]] == {"id": str(w.bag.id), "name": "Sac cuir"}
    assert by_id[w.ids["e"]] is None  # an older rating without an order
    mine = (await api.get(f"{MINE}/reviews", headers=w.shop.headers)).json()
    assert {i["rating_id"]: i["product"] for i in mine["items"]} == by_id
    whole = (await api.get(MINE, headers=w.shop.headers)).json()
    assert {i["rating_id"]: i["product"] for i in whole["reviews"]} == by_id


async def test_the_product_is_the_first_line_of_the_order(api, session, signup, w):
    headers, user_id = await buyer(session, signup)
    order = await finished_order(session, w.shop, user_id, w.bag)
    session.add(  # a second line, added after the first
        OrderLine(
            order_id=order.id,
            product_id=w.dress.id,
            name=w.dress.name,
            unit_price=Decimal("89.000"),
            quantity=1,
        )
    )
    await session.commit()
    r = await api.post(
        f"{API}/me/orders/{order.id}/review",
        json={"stars": 3, "as_described": True, "text": "", "photo_media_ids": []},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    item = next(i for i in (await listed(api))["items"] if i["id"] == r.json()["id"])
    assert item["product"] == {"id": str(w.bag.id), "name": "Sac cuir"}


async def test_a_product_the_marche_no_longer_shows_has_no_name_here(api, session, w):
    gone = (("paused", None), ("published", datetime.now(UTC)))  # paused, then removed
    for status, removed_at in gone:
        await session.execute(
            update(Product)
            .where(Product.id == w.bag.id)
            .values(status=status, removed_at=removed_at)
        )
        await session.commit()
        by_id = {i["id"]: i["product"] for i in (await listed(api))["items"]}
        assert by_id[w.ids["b"]] is None and by_id[w.ids["d"]] is None, status
        assert by_id[w.ids["a"]]["name"] == "Robe lin beige"  # the other product still shows
        mine = (await api.get(f"{MINE}/reviews", headers=w.shop.headers)).json()
        assert {i["rating_id"]: i["product"] for i in mine["items"]}[w.ids["b"]] is None
    await session.execute(
        update(Product).where(Product.id == w.bag.id).values(status="published", removed_at=None)
    )
    await session.commit()
    by_id = {i["id"]: i["product"] for i in (await listed(api))["items"]}
    assert by_id[w.ids["b"]]["name"] == "Sac cuir"


# ---------- I3: a review's photo joins nothing else ----------


async def test_a_picture_on_a_review_cannot_join_a_post_a_comment_or_a_product_question(
    api, session, signup, w
):
    await community(session)
    headers, user_id = await buyer(session, signup)
    order = await finished_order(session, w.shop, user_id, w.dress)
    used = await photo(session, user_id)
    r = await api.post(
        f"{API}/me/orders/{order.id}/review",
        json={"stars": 5, "as_described": True, "text": "", "photo_media_ids": [str(used.id)]},
        headers=headers,
    )
    assert r.status_code == 201, r.text

    # a post
    post = {"community": "fashion", "title": "Ma robe", "body": "Reçue hier."}
    r = await api.post(f"{API}/posts", json={**post, "media_ids": [str(used.id)]}, headers=headers)
    assert r.status_code == 409 and code(r) == "media_in_use"
    fresh = await photo(session, user_id)
    r = await api.post(f"{API}/posts", json={**post, "media_ids": [str(fresh.id)]}, headers=headers)
    assert r.status_code == 201, r.text  # a picture that is on no review joins as before
    post_id = r.json()["id"]

    # a comment under a post
    r = await api.post(
        f"{API}/posts/{post_id}/comments",
        json={"body": "Merci", "media_ids": [str(used.id)]},
        headers=headers,
    )
    assert r.status_code == 409 and code(r) == "media_in_use"
    fresh = await photo(session, user_id)
    r = await api.post(
        f"{API}/posts/{post_id}/comments",
        json={"body": "Merci", "media_ids": [str(fresh.id)]},
        headers=headers,
    )
    assert r.status_code == 201, r.text

    # a comment under a product
    r = await api.post(
        f"{API}/market/products/{w.dress.id}/comments",
        json={"body": "Taille normale ?", "media_ids": [str(used.id)]},
        headers=headers,
    )
    assert r.status_code == 409 and code(r) == "media_in_use"
    fresh = await photo(session, user_id)
    r = await api.post(
        f"{API}/market/products/{w.dress.id}/comments",
        json={"body": "Taille normale ?", "media_ids": [str(fresh.id)]},
        headers=headers,
    )
    assert r.status_code == 201, r.text

    # nothing was attached to the review's picture, and the review still shows it as it was
    await session.refresh(used)
    assert used.post_id is None and used.comment_id is None and used.product_comment_id is None
    mine = (await api.get(f"{API}/me/orders/{order.id}/review", headers=headers)).json()
    assert [p["media_id"] for p in mine["photos"]] == [str(used.id)]


async def test_a_stranger_sees_media_invalid_before_media_in_use(api, session, signup, w):
    """Someone else's picture is `media_invalid`: it never says that it is on a review."""
    await community(session)
    headers, user_id = await buyer(session, signup)
    order = await finished_order(session, w.shop, user_id, w.dress)
    used = await photo(session, user_id)
    r = await api.post(
        f"{API}/me/orders/{order.id}/review",
        json={"stars": 5, "as_described": True, "text": "", "photo_media_ids": [str(used.id)]},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    stranger, _ = await buyer(session, signup)
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Ma robe", "media_ids": [str(used.id)]},
        headers=stranger,
    )
    assert r.status_code == 422 and code(r) == "media_invalid"
    # and a review still cannot take a picture of another review (its own rule, unchanged)
    other = await finished_order(session, w.shop, user_id, w.bag)
    r = await api.post(
        f"{API}/me/orders/{other.id}/review",
        json={"stars": 4, "as_described": True, "text": "", "photo_media_ids": [str(used.id)]},
        headers=headers,
    )
    assert r.status_code == 422 and code(r) == "media_invalid"


async def test_a_store_owner_cannot_put_a_review_picture_on_her_own_product(
    api, session, signup, verified_stores, w
):
    """A store that bought from another store and reviewed it keeps that photo on the review."""
    mine = await open_store(session, signup, verified_stores, name="Autre Boutique")
    order = await finished_order(session, w.shop, mine.user_id, w.dress)
    used = await photo(session, mine.user_id)
    r = await api.post(
        f"{API}/me/orders/{order.id}/review",
        json={"stars": 4, "as_described": True, "text": "", "photo_media_ids": [str(used.id)]},
        headers=mine.headers,
    )
    assert r.status_code == 201, r.text
    product = await make_product(
        session, mine.profile.id, mine.user_id, name="Foulard soie", status="draft"
    )
    r = await api.post(
        f"{API}/me/store/products/{product.id}/photos",
        json={"media_id": str(used.id)},
        headers=mine.headers,
    )
    assert r.status_code == 409 and code(r) == "media_in_use"
    assert await session.scalar(select(Media.product_id).where(Media.id == used.id)) is None
