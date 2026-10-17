"""A store page's products, Vitrine, reviews and disputes (SPG-1 showcase, SPG-5): the store's own
Marché cards, search inside the store, categories, neutral sorts, the timeline by month, reviews of
verified purchases only, and the public (masked) disputes only."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update

from app.models.catalogue import Product, ProductVariant
from app.models.stores import StoreDetails
from app.models.system import Setting
from tests.db.catalogue_factory import make_product
from tests.db.market_world import code, names, relax_limits
from tests.db.store_page_world import (
    API,
    buyer,
    comment_on,
    community,
    finished_order,
    make_post,
    moderator,
    open_store,
    public_dispute,
    rate,
    react,
    read,
    store_reply,
)

pytestmark = pytest.mark.integration

PAGE = f"{API}/public/stores"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def products(api, slug="chic-store", **params):
    r = await api.get(f"{PAGE}/{slug}/products", params=params)
    assert r.status_code == 200, r.text
    return r.json()


async def catalogue(session, shop):
    """Four published products: two robes, a bag (price 120) and a face cream (a category apart)."""
    out = {}
    for key, kw in {
        "robe": dict(name="Robe lin beige", price="89.000", hashtags=["lin", "robes"]),
        "robe2": dict(
            name="Robe soie noire",
            description="Robe en soie sauvage, coupe droite.",
            price="150.000",
            hashtags=["soie", "robes"],
        ),
        "sac": dict(
            name="Sac cabas",
            description="Grand sac en cuir, fermeture zip.",
            price="120.000",
            hashtags=["cuir"],
            category="home",
            type_code=None,
        ),
        "creme": dict(
            name="Crème visage",
            description="Soin hydratant au karité.",
            price="35.000",
            hashtags=["beaute"],
            category="beauty",
            type_code=None,
        ),
    }.items():
        out[key] = await make_product(session, shop.profile.id, shop.user_id, **kw)
    return out


# ---------- what the list shows ----------


async def test_the_list_is_the_store_s_own_products_as_marche_cards(
    api, session, signup, verified_stores, chic
):
    mine = await catalogue(session, chic)
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    await make_product(session, other.profile.id, other.user_id, name="Robe d'une autre")
    await make_product(session, chic.profile.id, chic.user_id, name="Brouillon", status="draft")
    await make_product(session, chic.profile.id, chic.user_id, name="En pause", status="paused")
    page = await products(api)
    assert sorted(names(page)) == sorted(p.name for p in mine.values())
    card = page["items"][0]
    # The Marché's card shape, with the store's page link.
    assert card["store"]["slug"] == "chic-store" and card["currency"] == "TND"
    assert {"price", "promo_price", "photos", "colours", "sizes", "sold_out", "delivery"} <= set(
        card
    )
    assert "owner_user_id" not in str(page)
    assert page["next_cursor"] is None and page["groups"] is None


async def test_the_list_shows_what_the_marche_shows_the_same_way(api, session, chic):
    p = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    market = (await api.get(f"{API}/market/products")).json()["items"][0]
    mine = (await products(api))["items"][0]
    assert mine == market and mine["id"] == str(p.id)


async def test_a_phone_number_is_not_searched(api, chic):
    r = await api.get(f"{PAGE}/chic-store/products", params={"q": "98 765 432"})
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"


# ---------- search inside the store ----------


async def test_search_inside_the_store_by_name_by_hashtag_and_by_words(api, session, chic):
    await catalogue(session, chic)
    assert sorted(names(await products(api, q="robe"))) == ["Robe lin beige", "Robe soie noire"]
    # The box filters as one types: the start of a word is enough.
    assert sorted(names(await products(api, q="rob"))) == ["Robe lin beige", "Robe soie noire"]
    assert names(await products(api, q="CABAS")) == ["Sac cabas"]  # case does not matter
    # Every word must match.
    assert names(await products(api, q="robe soie")) == ["Robe soie noire"]
    assert (await products(api, q="robe cabas"))["items"] == []
    # A hashtag the product carries, any spelling: "kattan" and "كتان" are the hashtag "lin".
    assert names(await products(api, q="lin")) == ["Robe lin beige"]
    assert names(await products(api, q="kattan")) == ["Robe lin beige"]
    assert names(await products(api, q="كتان")) == ["Robe lin beige"]
    assert names(await products(api, hashtag="#LIN")) == ["Robe lin beige"]
    # The description counts as words.
    assert sorted(names(await products(api, q="coupe"))) == ["Robe lin beige", "Robe soie noire"]
    assert (await products(api, q="introuvable"))["items"] == []


async def test_categories_count_what_the_search_finds_and_filter_the_list(api, session, chic):
    await catalogue(session, chic)
    page = await products(api)
    cats = {c["code"]: c["count"] for c in page["categories"]}
    assert cats == {"fashion": 2, "home": 1, "beauty": 1}
    assert all(set(c["name"]) == {"fr", "ar", "en"} for c in page["categories"])
    assert page["categories"][0]["code"] == "fashion"  # the most products first
    filtered = await products(api, category="beauty")
    assert names(filtered) == ["Crème visage"]
    # The chips keep counting everything the search finds, so they can be switched.
    assert {c["code"]: c["count"] for c in filtered["categories"]} == cats
    searched = await products(api, q="robe")
    assert {c["code"]: c["count"] for c in searched["categories"]} == {"fashion": 2}
    assert (await products(api, category="nothing"))["items"] == []


async def test_price_stock_filters(api, session, chic):
    c = await catalogue(session, chic)
    assert sorted(names(await products(api, price_max="100"))) == ["Crème visage", "Robe lin beige"]
    assert names(await products(api, price_min="140")) == ["Robe soie noire"]
    await session.execute(
        update(ProductVariant).where(ProductVariant.product_id == c["sac"].id).values(stock=0)
    )
    await session.commit()
    assert "Sac cabas" not in names(await products(api, in_stock="true"))
    assert "Sac cabas" in names(await products(api))  # sold out is shown as sold out


# ---------- sorts, pages, the timeline ----------


async def test_sorts_are_neutral_and_cursors_page_through_each_one(api, session, signup, chic):
    c = await catalogue(session, chic)
    _, buyer_id = await buyer(session, signup)
    # The store took 3 orders of the bag, 1 of the cream; a cancelled and a pending one do not
    # count.
    for _ in range(3):
        await finished_order(session, chic, buyer_id, c["sac"])
    await finished_order(session, chic, buyer_id, c["creme"])
    await finished_order(session, chic, buyer_id, c["robe"], status="cancelled")
    await finished_order(
        session, chic, buyer_id, c["robe"], status="pending_confirmation", buyer_received_at=None
    )
    newest_first = ["Crème visage", "Sac cabas", "Robe soie noire", "Robe lin beige"]
    order = {
        "new": newest_first,
        "price_asc": ["Crème visage", "Robe lin beige", "Sac cabas", "Robe soie noire"],
        "price_desc": ["Robe soie noire", "Sac cabas", "Robe lin beige", "Crème visage"],
        "most_ordered": ["Sac cabas", "Crème visage", *newest_first[2:]],
    }
    for sort, expected in order.items():
        assert names(await products(api, sort=sort)) == expected, sort
        seen, cursor = [], None
        while True:  # two at a time, to the end
            params = {"sort": sort, "limit": 2, **({"cursor": cursor} if cursor else {})}
            page = await products(api, **params)
            seen += names(page)
            cursor = page["next_cursor"]
            if cursor is None:
                break
        assert seen == expected, sort
    r = await api.get(f"{PAGE}/chic-store/products", params={"sort": "recommended"})
    assert r.status_code == 422  # nothing is "recommended"
    r = await api.get(f"{PAGE}/chic-store/products", params={"cursor": "garbage"})
    assert r.status_code == 422 and code(r) == "invalid_cursor"


async def test_the_timeline_groups_products_by_month_newest_first(api, session, chic):
    c = await catalogue(session, chic)
    for key, days in {"robe": 5, "robe2": 6, "sac": 70, "creme": 200}.items():
        await session.execute(
            update(Product)
            .where(Product.id == c[key].id)
            .values(published_at=datetime.now(UTC) - timedelta(days=days))
        )
    await session.commit()
    page = await products(api, group="month", limit=1)
    groups = page["groups"]
    assert [g["month"] for g in groups] == sorted((g["month"] for g in groups), reverse=True)
    assert sum(g["count"] for g in groups) == 4  # over every product found, not the page
    assert len(page["items"]) == 1
    assert (
        await api.get(f"{PAGE}/chic-store/products", params={"group": "week"})
    ).status_code == 422
    # A search narrows the timeline too.
    assert sum(g["count"] for g in (await products(api, group="month", q="robe"))["groups"]) == 2


# ---------- the Vitrine ----------


async def showcase(api, headers=None):
    r = await api.get(f"{PAGE}/chic-store", headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()["showcase"]


async def test_the_vitrine_has_pinned_new_most_ordered_and_latest_posts(api, session, signup, chic):
    c = await catalogue(session, chic)
    _, buyer_id = await buyer(session, signup)
    await finished_order(session, chic, buyer_id, c["robe2"])
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(pinned_product_ids=[c["sac"].id, c["robe"].id])
    )
    await session.commit()
    comm = await community(session)
    older = await make_post(
        session, chic.user_id, comm, shop=chic, title="Ancien", ago=timedelta(days=2)
    )
    newer = await make_post(
        session, chic.user_id, comm, shop=chic, title="Récent", ago=timedelta(hours=1)
    )
    await make_post(session, chic.user_id, comm, shop=chic, title="Masqué", status="hidden")
    # A member's post (not as the store) is not the store's.
    await make_post(session, buyer_id, comm, kind="discussion", title="Question d'une cliente")
    v = await showcase(api)
    assert v["blocks"] == ["pinned", "new", "most_ordered", "latest_posts"]  # the default order
    assert names({"items": v["pinned"]}) == ["Sac cabas", "Robe lin beige"]  # the store's order
    assert names({"items": v["new"]})[0] == "Crème visage"  # newest first
    assert names({"items": v["most_ordered"]}) == ["Robe soie noire"]  # the only one it took
    assert [p["title"] for p in v["latest_posts"]] == ["Récent", "Ancien"]
    assert {p["id"] for p in v["latest_posts"]} == {str(newer.id), str(older.id)}
    assert all(p["author"]["kind"] == "store" for p in v["latest_posts"])


async def test_pinned_products_that_are_no_longer_shown_leave_the_page(api, session, chic):
    c = await catalogue(session, chic)
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(pinned_product_ids=[c["sac"].id, c["robe"].id, uuid.uuid4()])
    )
    await session.execute(update(Product).where(Product.id == c["sac"].id).values(status="paused"))
    await session.commit()
    assert names({"items": (await showcase(api))["pinned"]}) == ["Robe lin beige"]


async def test_the_store_s_block_order_and_the_size_of_each_strip(api, session, chic):
    await catalogue(session, chic)
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(showcase_blocks=["latest_posts", "shop", "bogus", "new", "latest_posts"])
    )
    session.add(Setting(key="store_page_new_count", value=2))
    await session.commit()
    v = await showcase(api)
    # The store's order and choice (a block removed from the code never breaks a page).
    assert v["blocks"] == ["latest_posts", "shop", "new"]
    assert len(v["new"]) == 2  # the setting
    assert v["most_ordered"] == [] and v["pinned"] == []


# ---------- reviews ----------


async def reviews(api, slug="chic-store", **params):
    r = await api.get(f"{PAGE}/{slug}/reviews", params=params)
    assert r.status_code == 200, r.text
    return r.json()


async def test_reviews_are_verified_purchases_only_with_the_store_s_single_answer(
    api, session, signup, chic
):
    people = [await buyer(session, signup) for _ in range(5)]
    order = await finished_order(session, chic, people[0][1], as_pictured=True, shown=True)
    first = await rate(session, chic, people[0][1], order=order, marks=(5, 4, 5, 4))
    second = await rate(
        session,
        chic,
        people[1][1],
        marks=(3, 3, 3, 3),
        proof_type="receipt_photo",
        comment="Correct.",
    )
    await rate(session, chic, people[2][1], status="pending")  # waiting for a moderator
    await rate(session, chic, people[3][1], status="rejected")  # refused
    await store_reply(session, first, "Merci beaucoup !")
    page = await reviews(api)
    assert [r["id"] for r in page["items"]] == [str(second.id), str(first.id)]  # newest first
    one = page["items"][1]
    assert one["verified_purchase"] is True and one["stars"] == 5 and one["text_hidden"] is False
    assert one["criteria"] == {
        "matches_photos": 5,
        "delivery_time": 4,
        "communication": 5,
        "packaging": 4,
    }
    assert one["store_reply"] == "Merci beaucoup !" and page["items"][0]["store_reply"] is None
    assert one["author"]["nickname"] and set(one["author"]) == {"nickname"}
    assert all(r["verified_purchase"] for r in page["items"])
    s = page["summary"]
    assert s["ratings"]["average"] == 3.8 and s["ratings"]["count"] == 2  # (4.5 + 3) / 2 = 3.75
    assert s["ratings"]["spread"] == {"1": 0, "2": 0, "3": 1, "4": 0, "5": 1}  # 4.5 rounds up
    assert s["ratings"]["as_described"] == {"yes": 0, "answered": 0}  # older ratings: no answer
    assert s["as_pictured"] == {"yes": 1, "answered": 1, "min_answers": 5}
    # Nobody but the reviewer's nickname: no user id, no phone.
    assert str(people[0][1]) not in str(page) and "phone" not in str(page)


async def test_a_label_word_hides_the_text_not_the_marks(api, session, signup, chic):
    _, rater = await buyer(session, signup)
    session.add(Setting(key="label_words", value=["arnaqueur"]))
    await session.commit()
    rating = await rate(
        session, chic, rater, comment="Un arnaqueur, ne commandez pas", marks=(1, 1, 1, 1)
    )
    await store_reply(session, rating, "Ce n'est pas vrai, arnaqueur toi-même")
    item = (await reviews(api))["items"][0]
    assert item["text"] is None and item["text_hidden"] is True
    assert item["store_reply"] is None and item["store_reply_hidden"] is True
    assert item["stars"] == 1 and item["criteria"]["packaging"] == 1  # the marks stay


async def test_how_it_went_counts_shown_answers_only(api, session, signup, chic):
    _, buyer_id = await buyer(session, signup)
    await finished_order(session, chic, buyer_id, as_pictured=True, shown=True)
    await finished_order(session, chic, buyer_id, as_pictured=True, shown=True)
    await finished_order(session, chic, buyer_id, as_pictured=False, shown=True)
    await finished_order(session, chic, buyer_id, as_pictured=True, shown=False)  # not shown yet
    await finished_order(session, chic, buyer_id, shown=True, not_received=True)  # "pas reçue"
    s = (await reviews(api))["summary"]
    assert s["how_it_went"] == {"good": 2, "problem": 2}
    assert s["as_pictured"] == {"yes": 2, "answered": 3, "min_answers": 5}


async def test_reviews_page_with_a_cursor(api, session, signup, chic):
    for i in range(5):
        _, rater = await buyer(session, signup)
        await rate(session, chic, rater, comment=f"Avis {i}")
    seen, cursor = [], None
    while True:
        page = await reviews(api, limit=2, **({"cursor": cursor} if cursor else {}))
        seen += [r["text"] for r in page["items"]]
        cursor = page["next_cursor"]
        if not cursor:
            break
    assert seen == [f"Avis {i}" for i in (4, 3, 2, 1, 0)]
    r = await api.get(f"{PAGE}/chic-store/reviews", params={"cursor": "x"})
    assert r.status_code == 422 and code(r) == "invalid_cursor"


# ---------- disputes ----------


async def test_disputes_are_the_public_masked_ones_only(api, session, signup, chic):
    mod = await moderator(signup, session)
    d = await public_dispute(api, signup, session, chic, mod, title="Robe reçue en marron")
    # A claim nobody approved is private: it is not here.
    from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

    headers, _ = await buyer(session, signup, age_days=40)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.post(
        f"{API}/claims",
        json=claim_body(
            ids, title="Pas encore examiné", target={"type": "profile", "value": chic.profile.url}
        ),
        headers=headers,
    )
    assert r.status_code == 201
    r = await api.get(f"{PAGE}/chic-store/disputes")
    assert r.status_code == 200
    page = r.json()
    assert len(page["items"]) == 1 and page["next_cursor"] is None
    card = page["items"][0]
    assert card["case_number"].startswith("TL-") and card["public_state"] == "verified"
    assert card["claimant"]["kind"] == "buyer" and card["respondent"]["kind"] == "store"
    assert card["respondent"]["slug"] == "chic-store"
    # The buyer is the anonymous "Acheteur": no id, no nickname; the claim id is not public.
    text = r.text
    assert str(d["user_id"]) not in text and d["claim_id"] not in text
    # The same cards as the older route by profile id.
    old = await api.get(f"{PAGE}/{chic.profile.id}/disputes")
    assert old.json() == page


async def test_a_store_s_disputes_page_through(api, session, signup, chic):
    mod = await moderator(signup, session)
    for i in range(3):
        await public_dispute(api, signup, session, chic, mod, title=f"Dispute {i}")
    first = (await api.get(f"{PAGE}/chic-store/disputes", params={"limit": 2})).json()
    assert len(first["items"]) == 2 and first["next_cursor"]
    rest = (
        await api.get(
            f"{PAGE}/chic-store/disputes", params={"limit": 2, "cursor": first["next_cursor"]}
        )
    ).json()
    assert len(rest["items"]) == 1 and rest["next_cursor"] is None
    r = await api.get(f"{PAGE}/chic-store/disputes", params={"cursor": "bad"})
    assert r.status_code == 422 and code(r) == "invalid_cursor"


# ---------- posts: the owner's numbers ----------


async def test_the_owner_alone_sees_the_numbers_under_her_posts(api, session, signup, chic):
    comm = await community(session)
    post = await make_post(session, chic.user_id, comm, shop=chic)
    readers = [await buyer(session, signup) for _ in range(3)]
    for _, uid in readers:
        await read(session, uid, post)
    await react(session, readers[0][1], post, "upvote")
    await react(session, readers[1][1], post, "upvote", counted=False)  # not counted publicly
    await react(session, readers[1][1], post, "save")
    await comment_on(session, readers[2][1], post)
    await comment_on(session, readers[2][1], post, status="hidden")  # hidden: not counted
    url = f"{API}/stores/{chic.profile.id}/posts"
    mine = (await api.get(url, headers=chic.headers)).json()["items"][0]
    assert mine["owner_numbers"] == {
        "views": 3,
        "reactions": 3,
        "reactions_by_kind": {"upvote": 2, "save": 1},
        "comments": 1,
        "saves": 1,
        "shares": 0,
    }
    for headers in ({}, readers[0][0]):  # signed out, or another reader
        item = (await api.get(url, headers=headers)).json()["items"][0]
        assert item["owner_numbers"] is None and item["id"] == str(post.id)
