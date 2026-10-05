"""The saved page (build map 8c, SAV-1): everything a member kept, in one list, newest saved first,
with the card of each thing and facts about it. Products, posts, public disputes, followed stores.
Hard rules: private to the member, never a person, facts only, nothing ranked."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.claims import Claim, DisputeFollow
from app.models.community import Post, Reaction, StoreFollow
from app.models.saved import SavedDetail
from tests.db.market_world import API, code
from tests.db.saved_items_world import (
    ITEMS,
    age_save,
    build,
    follow_store,
    hours_ago,
    item,
    keys,
    page,
    put,
    save_post,
    save_product,
)
from tests.db.test_dispute_follows import follow_url
from tests.db.test_dispute_follows import world as dispute_world

pytestmark = pytest.mark.integration


@pytest.fixture
async def w(session, signup, verified_stores):
    return await build(session, signup, verified_stores)


# ---------- the empty page, who may read ----------


async def test_signed_out_gets_401(api):
    for method, url in (("get", ITEMS), ("get", f"{API}/me/saved/lists")):
        r = await getattr(api, method)(url)
        assert r.status_code == 401 and code(r) == "unauthorized"


async def test_an_empty_page(api, w):
    out = await page(api, w.member)
    assert out["items"] == [] and out["next_cursor"] is None and out["lists"] == []
    assert out["counts"] == {
        "all": 0,
        "product": 0,
        "post": 0,
        "dispute": 0,
        "store": 0,
        "search": 0,
        "unseen": 0,
    }


# ---------- a product ----------


async def test_a_saved_product_is_its_marche_card_with_the_price_it_had(api, w, session):
    await save_product(api, w.member, w.robe)
    out = await page(api, w.member)
    assert out["counts"]["all"] == 1 and out["counts"]["product"] == 1
    [got] = out["items"]
    assert got["key"] == f"product:{w.robe.id}" and got["type"] == "product"
    assert got["available"] is True and got["list_id"] is None and got["note"] is None
    assert got["item"]["id"] == str(w.robe.id) and got["item"]["name"] == "Robe lin beige"
    assert got["item"]["store"]["name"] == "Chic Store"
    assert got["item"]["viewer"]["saved"] is True
    assert got["alert_price"] is False and got["unseen"] is False
    assert got["changes"] == {
        "price_now": "89.000",
        "price_at_save": "89.000",
        "dropped_by": None,
        "back_in_stock": False,
        "sold_out": False,
        "low_stock": False,
        "off_sale": False,
    }
    detail = await session.scalar(select(SavedDetail).where(SavedDetail.user_id == w.member_id))
    assert detail.target_type == "product" and detail.price_at_save == w.robe.price


async def test_the_price_kept_is_the_promotion_price_while_it_lasts(api, w, session):
    w.jupe.promo_price = 45
    w.jupe.promo_ends_at = datetime.now(UTC) + timedelta(days=2)
    await session.commit()
    await save_product(api, w.member, w.jupe)
    got = await item(api, w.member, f"product:{w.jupe.id}")
    assert got["changes"]["price_at_save"] == "45.000" and got["changes"]["price_now"] == "45.000"


async def test_a_price_drop_is_a_fact_never_a_deal(api, w, session):
    from tests.db.saved_items_world import change_price

    await save_product(api, w.member, w.robe)
    await age_save(session, w.member_id, "product", w.robe.id, 48)
    await change_price(session, w.robe, "79.000", hours=2)
    got = await item(api, w.member, f"product:{w.robe.id}")
    assert got["changes"]["price_now"] == "79.000"
    assert got["changes"]["price_at_save"] == "89.000"
    assert got["changes"]["dropped_by"] == "10.000"
    assert got["unseen"] is True and got["item"]["price_drop"]["to"] == "79.000"
    text = str(got["changes"]).lower()
    assert "deal" not in text and "bargain" not in text and "scam" not in text


async def test_a_price_rise_is_news_but_no_drop(api, w, session):
    from tests.db.saved_items_world import change_price

    await save_product(api, w.member, w.robe)
    await age_save(session, w.member_id, "product", w.robe.id, 48)
    await change_price(session, w.robe, "99.000", hours=2)
    got = await item(api, w.member, f"product:{w.robe.id}")
    assert got["changes"]["dropped_by"] is None and got["changes"]["price_now"] == "99.000"
    assert got["unseen"] is True


async def test_back_in_stock_and_sold_out_and_low_stock(api, w, session):
    from tests.db.saved_items_world import set_stock

    await save_product(api, w.member, w.robe)
    await save_product(api, w.member, w.panier)
    await age_save(session, w.member_id, "product", w.robe.id, 72)
    await age_save(session, w.member_id, "product", w.panier.id, 72)
    # the basket is sold out: nothing came back
    sold = (await item(api, w.member, f"product:{w.panier.id}"))["changes"]
    assert (
        sold["sold_out"] is True and sold["back_in_stock"] is False and sold["low_stock"] is False
    )
    # it comes back with two left: back in stock since the save, and the last few
    await set_stock(session, w.panier, 2, event="back_in_stock", hours=1)
    back = await item(api, w.member, f"product:{w.panier.id}")
    assert back["changes"]["back_in_stock"] is True and back["changes"]["sold_out"] is False
    assert back["changes"]["low_stock"] is True and back["unseen"] is True
    # the dress sells out later: sold out now, and "back in stock" is not claimed
    await set_stock(session, w.robe, 0, event="sold_out", hours=1)
    gone = (await item(api, w.member, f"product:{w.robe.id}"))["changes"]
    assert gone["sold_out"] is True and gone["back_in_stock"] is False


async def test_a_product_off_sale_keeps_its_place_without_a_card(api, w, session):
    await save_product(api, w.member, w.robe)
    await session.execute(update(Product).where(Product.id == w.robe.id).values(status="paused"))
    await session.commit()
    got = await item(api, w.member, f"product:{w.robe.id}")
    assert got["available"] is False and got["item"] is None and got["unseen"] is True
    assert got["changes"]["off_sale"] is True and got["changes"]["price_now"] is None
    assert got["changes"]["price_at_save"] == "89.000"
    # she can still take it off
    r = await api.delete(f"{ITEMS}/product/{w.robe.id}", headers=w.member)
    assert r.status_code == 200 and r.json() == {"key": f"product:{w.robe.id}", "saved": False}
    assert (await page(api, w.member))["items"] == []


async def test_saving_again_starts_clean(api, w, session):
    """Unsave through the product page, save again later: the old list, note and price are gone."""
    from tests.db.saved_items_world import change_price

    lst = (
        await api.post(f"{API}/me/saved/lists", json={"name": "Cadeaux"}, headers=w.member)
    ).json()
    await save_product(api, w.member, w.robe)
    r = await put(api, w.member, "product", w.robe.id, note="Pour maman", list_id=lst["id"])
    assert r.status_code == 200
    await api.delete(f"{API}/market/products/{w.robe.id}/save", headers=w.member)
    assert (await page(api, w.member))["items"] == []
    await change_price(session, w.robe, "79.000", hours=0)
    await save_product(api, w.member, w.robe)
    got = await item(api, w.member, f"product:{w.robe.id}")
    assert got["note"] is None and got["list_id"] is None
    assert got["changes"]["price_at_save"] == "79.000" and got["changes"]["dropped_by"] is None


# ---------- a post ----------


async def test_a_saved_post_is_its_card_with_new_comments(api, w, session):
    from app.models.community import Comment

    await save_post(api, w.member, w.post)
    await age_save(session, w.member_id, "post", w.post.id, 24)
    got = await item(api, w.member, f"post:{w.post.id}")
    assert got["type"] == "post" and got["item"]["title"] == "Quelle taille pour le lin ?"
    assert got["changes"] == {"new_comments": 0} and got["unseen"] is False
    # the member's own comment is not news; another one's is; a hidden one is not
    session.add_all(
        [
            Comment(post_id=w.post.id, author_user_id=w.member_id, body="Moi aussi du M"),
            Comment(post_id=w.post.id, author_user_id=w.other_id, body="Prenez L"),
            Comment(post_id=w.post.id, author_user_id=w.other_id, body="x", status="hidden"),
        ]
    )
    await session.commit()
    got = await item(api, w.member, f"post:{w.post.id}")
    assert got["changes"] == {"new_comments": 1} and got["unseen"] is True


async def test_a_hidden_post_has_no_card_and_can_be_taken_off(api, w, session):
    await save_post(api, w.member, w.post)
    await session.execute(update(Post).where(Post.id == w.post.id).values(status="hidden"))
    await session.commit()
    got = await item(api, w.member, f"post:{w.post.id}")
    assert got["available"] is False and got["item"] is None
    assert (await api.delete(f"{ITEMS}/post/{w.post.id}", headers=w.member)).status_code == 200
    assert (await page(api, w.member))["items"] == []


async def test_removing_a_post_updates_its_save_count(api, w, session):
    await save_post(api, w.member, w.post)
    await session.refresh(w.post)
    assert w.post.save_count == 1  # an account old enough: the save counts
    r = await api.delete(f"{ITEMS}/post/{w.post.id}", headers=w.member)
    assert r.status_code == 200
    await session.refresh(w.post)
    assert w.post.save_count == 0
    assert await session.scalar(select(Reaction.id)) is None


# ---------- a followed store ----------


async def test_a_followed_store_is_a_line_with_what_is_new(api, w, session):
    await follow_store(api, w.member, w.shop)
    got = await item(api, w.member, f"store:{w.shop.profile.id}")
    assert got["type"] == "store" and got["available"] is True
    assert got["item"] == {
        "profile_id": str(w.shop.profile.id),
        "name": "Chic Store",
        "slug": "chic-store",
        "verification_kind": "social",
    }
    # the products published before the follow are not news
    assert got["changes"] == {"new_products": 0, "new_posts": 0} and got["unseen"] is False
    from tests.db.catalogue_factory import make_product

    await make_product(
        session, w.shop.profile.id, w.shop.user_id, name="Sac cuir", hashtags=["sac"]
    )
    session.add(
        Post(
            community_id=w.community.id,
            author_user_id=w.shop.user_id,
            store_profile_id=w.shop.profile.id,
            kind="store_post",
            title="Nouvelle collection",
        )
    )
    await session.commit()
    got = await item(api, w.member, f"store:{w.shop.profile.id}")
    assert got["changes"] == {"new_products": 1, "new_posts": 1} and got["unseen"] is True


# ---------- a followed public dispute ----------


async def test_a_followed_dispute_is_its_public_card_with_what_moved(
    api, signup, session, verified_stores
):
    from tests.db.test_threads import reply

    d = await dispute_world(api, signup, session, verified_stores)
    assert (await api.put(follow_url(d.case), headers=d.reader)).status_code == 200
    got = await item(api, d.reader, f"dispute:{d.case}")
    assert got["type"] == "dispute" and got["available"] is True
    assert got["item"]["case_number"] == d.case and got["item"]["respondent"]["kind"] == "store"
    assert got["item"]["claimant"]["kind"] == "buyer" and "claim_id" not in got["item"]
    assert got["changes"]["state_changed"] is None and got["changes"]["new_turns"] == 0
    assert got["unseen"] is False
    # the store answers: one new turn
    assert (await reply(api, d.owner, d.claim_id, "response")).status_code == 201
    got = await item(api, d.reader, f"dispute:{d.case}")
    assert got["changes"]["new_turns"] == 1 and got["unseen"] is True
    # the case number is its id: the claim's uuid never appears
    assert d.claim_id not in str(got)


async def test_a_dispute_that_was_not_verified_when_followed_says_from_and_to(
    api, signup, session, verified_stores
):
    d = await dispute_world(api, signup, session, verified_stores)
    claim_id = uuid.UUID(d.claim_id)
    moderator = (await session.get(Claim, claim_id)).reviewed_by
    # published as "Non vérifié" two days ago, followed yesterday, confirmed by a moderator since
    await session.execute(
        update(Claim)
        .where(Claim.id == claim_id)
        .values(
            unverified_published_at=hours_ago(48),
            reviewed_by=moderator,
            reviewed_at=hours_ago(1),
        )
    )
    assert (await api.put(follow_url(d.case), headers=d.reader)).status_code == 200
    await session.execute(
        update(DisputeFollow)
        .where(DisputeFollow.claim_id == claim_id)
        .values(created_at=hours_ago(24))
    )
    await session.commit()
    got = await item(api, d.reader, f"dispute:{d.case}")
    assert got["changes"]["state_changed"] == {"from": "unverified", "to": "verified"}
    assert got["unseen"] is True


async def test_a_dispute_that_left_the_public_list_can_still_be_unfollowed(
    api, signup, session, verified_stores
):
    d = await dispute_world(api, signup, session, verified_stores)
    await api.put(follow_url(d.case), headers=d.reader)
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(d.claim_id)).values(visibility="private")
    )
    await session.commit()
    got = await item(api, d.reader, f"dispute:{d.case}")
    assert got["available"] is False and got["item"] is None
    assert got["changes"] == {"state_changed": None, "new_turns": 0, "outcome_set": False}
    r = await api.delete(f"{ITEMS}/dispute/{d.case.lower()}", headers=d.reader)  # any case
    assert r.status_code == 200 and r.json()["key"] == f"dispute:{d.case}"
    assert (await page(api, d.reader))["items"] == []
    follow = await session.scalar(select(DisputeFollow))
    assert follow.removed_at is not None  # the history stays


# ---------- the page: kinds, order, search, paging ----------


async def test_newest_saved_first_and_the_counts_cover_everything(api, w, session):
    await save_product(api, w.member, w.robe)
    await save_post(api, w.member, w.post)
    await follow_store(api, w.member, w.shop)
    await save_product(api, w.member, w.jupe)
    for hours, kind, target in (
        (4, "product", w.robe.id),
        (3, "post", w.post.id),
        (1, "product", w.jupe.id),
    ):
        await age_save(session, w.member_id, kind, target, hours)
    await session.execute(update(StoreFollow).values(created_at=hours_ago(2)))
    await session.commit()
    assert await keys(api, w.member) == [
        f"product:{w.jupe.id}",
        f"store:{w.shop.profile.id}",
        f"post:{w.post.id}",
        f"product:{w.robe.id}",
    ]
    only = await page(api, w.member, kind="product")
    assert [i["type"] for i in only["items"]] == ["product", "product"]
    assert only["counts"]["all"] == 4 and only["counts"]["product"] == 2  # not narrowed
    assert only["counts"]["post"] == 1 and only["counts"]["store"] == 1
    assert await keys(api, w.member, kind="store") == [f"store:{w.shop.profile.id}"]
    assert await keys(api, w.member, kind="search") == []
    r = await api.get(ITEMS, params={"kind": "person"}, headers=w.member)
    assert r.status_code == 422  # never a person


async def test_search_inside_by_name_note_and_without_accents(api, w):
    await save_product(api, w.member, w.robe)
    await save_product(api, w.member, w.jupe)
    await put(api, w.member, "product", w.jupe.id, note="cadeau pour Salma")
    assert await keys(api, w.member, q="ROBE") == [f"product:{w.robe.id}"]
    assert await keys(api, w.member, q="plissee noire") == [f"product:{w.jupe.id}"]  # accents
    assert await keys(api, w.member, q="salma") == [f"product:{w.jupe.id}"]  # the note
    assert await keys(api, w.member, q="lin") == [f"product:{w.robe.id}"]  # a hashtag
    assert await keys(api, w.member, q="osier") == []
    assert len(await keys(api, w.member, q="  ")) == 2  # a blank search is no search


async def test_paging_by_cursor_without_gaps_or_repeats(api, w, session):
    await save_product(api, w.member, w.robe)
    await save_product(api, w.member, w.jupe)
    await save_product(api, w.member, w.panier)
    await save_post(api, w.member, w.post)
    for i, (kind, target) in enumerate(
        (
            ("product", w.robe.id),
            ("product", w.jupe.id),
            ("product", w.panier.id),
            ("post", w.post.id),
        )
    ):
        await age_save(session, w.member_id, kind, target, 10 - i)
    first = await page(api, w.member, limit=3)
    assert len(first["items"]) == 3 and first["next_cursor"]
    second = await page(api, w.member, limit=3, cursor=first["next_cursor"])
    assert len(second["items"]) == 1 and second["next_cursor"] is None
    seen = [i["key"] for i in first["items"] + second["items"]]
    assert len(set(seen)) == 4
    assert seen == await keys(api, w.member)
    bad = await api.get(ITEMS, params={"cursor": "not-a-cursor"}, headers=w.member)
    assert bad.status_code == 422 and code(bad) == "invalid_cursor"


# ---------- change a saved thing ----------


async def test_put_sets_note_list_and_price_alert(api, w, session):
    await save_product(api, w.member, w.robe)
    lst = (
        await api.post(f"{API}/me/saved/lists", json={"name": "Cadeaux"}, headers=w.member)
    ).json()
    r = await put(api, w.member, "product", w.robe.id, note="  Pour maman  ", list_id=lst["id"])
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["key"] == f"product:{w.robe.id}" and out["note"] == "Pour maman"
    assert out["list_id"] == lst["id"] and out["alert_price"] is False
    r = await put(api, w.member, "product", w.robe.id, alert_price=True)
    assert r.json()["alert_price"] is True and r.json()["note"] == "Pour maman"  # untouched
    r = await put(api, w.member, "product", w.robe.id, note="", list_id=None, alert_price=False)
    out = r.json()
    assert out["note"] is None and out["list_id"] is None and out["alert_price"] is False
    rows = (await session.scalars(select(SavedDetail))).all()
    assert len(rows) == 1  # one row around the product, however often it is changed


async def test_a_note_and_a_list_on_a_post_and_a_store(api, w):
    lst = (
        await api.post(f"{API}/me/saved/lists", json={"name": "Pour la maison"}, headers=w.member)
    ).json()
    await save_post(api, w.member, w.post)
    await follow_store(api, w.member, w.shop)
    for type_, ident in (("post", w.post.id), ("store", w.shop.profile.id)):
        r = await put(api, w.member, type_, ident, note="à relire", list_id=lst["id"])
        assert r.status_code == 200 and r.json()["note"] == "à relire", r.text
        assert r.json()["list_id"] == lst["id"]
    assert (await page(api, w.member, list=lst["id"]))["lists"][0]["count"] == 2


async def test_only_a_thing_you_saved_can_be_changed(api, w):
    await save_product(api, w.member, w.robe)
    # not saved at all, saved by someone else, unknown, malformed
    for who, type_, ident in (
        (w.member, "product", w.jupe.id),
        (w.other, "product", w.robe.id),
        (w.member, "post", w.post.id),
        (w.member, "store", w.shop.profile.id),
        (w.member, "product", uuid.uuid4()),
        (w.member, "product", "not-a-uuid"),
        (w.member, "dispute", "TL-2026-9999"),
    ):
        r = await put(api, who, type_, ident, note="x")
        assert r.status_code == 404 and code(r) == "not_saved", (type_, ident)
        r = await api.delete(f"{ITEMS}/{type_}/{ident}", headers=who)
        assert r.status_code == 404 and code(r) == "not_saved"


async def test_put_refuses_what_it_cannot_do(api, w):
    await save_product(api, w.member, w.robe)
    await save_post(api, w.member, w.post)
    r = await put(api, w.member, "product", w.robe.id, list_id=str(uuid.uuid4()))
    assert r.status_code == 404 and code(r) == "list_not_found"
    r = await put(api, w.member, "post", w.post.id, alert_price=True)
    assert r.status_code == 422 and code(r) == "alert_price_only_products"
    r = await put(api, w.member, "product", w.robe.id, note="x" * 201)
    assert r.status_code == 422 and code(r) == "invalid_input"
    for type_ in ("person", "buyer", "search", "phone"):  # people are never saved
        r = await put(api, w.member, type_, w.robe.id, note="x")
        assert r.status_code == 422, type_


async def test_another_members_list_is_not_yours_to_use(api, w):
    mine = (
        await api.post(f"{API}/me/saved/lists", json={"name": "Cadeaux"}, headers=w.other)
    ).json()
    await save_product(api, w.member, w.robe)
    r = await put(api, w.member, "product", w.robe.id, list_id=mine["id"])
    assert r.status_code == 404 and code(r) == "list_not_found"
    r = await api.get(ITEMS, params={"list": mine["id"]}, headers=w.member)
    assert r.status_code == 404 and code(r) == "list_not_found"


# ---------- take off ----------


async def test_delete_takes_it_off_through_each_kinds_own_path(api, w, session):
    await save_product(api, w.member, w.robe)
    await save_post(api, w.member, w.post)
    await follow_store(api, w.member, w.shop)
    await put(api, w.member, "product", w.robe.id, note="x")
    for type_, ident in (
        ("product", w.robe.id),
        ("post", w.post.id),
        ("store", w.shop.profile.id),
    ):
        r = await api.delete(f"{ITEMS}/{type_}/{ident}", headers=w.member)
        assert r.status_code == 200, r.text
        assert r.json() == {"key": f"{type_}:{ident}", "saved": False}
    assert (await page(api, w.member))["items"] == []
    assert await session.scalar(select(Reaction.id)) is None
    assert await session.scalar(select(StoreFollow.id)) is None
    assert await session.scalar(select(SavedDetail.id)) is None  # the note went with it
    # the product card agrees
    card = (await api.get(f"{API}/market/products/{w.robe.id}", headers=w.member)).json()
    assert card["viewer"]["saved"] is False


# ---------- private to the member ----------


async def test_nobody_sees_another_members_saves(api, w):
    await save_product(api, w.member, w.robe)
    await save_post(api, w.member, w.post)
    await follow_store(api, w.member, w.shop)
    await put(api, w.member, "product", w.robe.id, note="secret")
    out = await page(api, w.other)
    assert out["items"] == [] and out["counts"]["all"] == 0
    assert "secret" not in str(await page(api, w.other, q="secret"))


# ---------- the saves keep their own routes (the page reads them) ----------


async def test_the_old_saved_posts_list_still_works(api, w):
    await save_post(api, w.member, w.post)
    r = await api.get(f"{API}/me/saved", headers=w.member)
    assert r.status_code == 200 and [p["id"] for p in r.json()["items"]] == [str(w.post.id)]


async def test_products_and_posts_saved_only_by_reaction_rows_appear_too(api, w, session):
    """A save made any other way (the seed, an old row) has no detail row: it still shows."""
    session.add(
        Reaction(user_id=w.member_id, target_type="product", target_id=w.jupe.id, kind="save")
    )
    await session.commit()
    got = await item(api, w.member, f"product:{w.jupe.id}")
    assert got["changes"]["price_at_save"] is None and got["changes"]["dropped_by"] is None
    assert got["changes"]["price_now"] == "58.000"


async def test_search_inside_reaches_stores_disputes_and_saved_searches(
    api, w, session, signup, verified_stores
):
    """The words are read in the names the public sees: a store's name, a dispute's case number and
    its store, a saved search's name and words, a post's title."""
    from app.models.saved import SavedSearch

    d = await dispute_world(api, signup, session, verified_stores)
    member = d.reader  # one member for everything: the dispute world's reader
    reader_id = uuid.UUID(d.reader_id)
    await api.put(follow_url(d.case), headers=member)
    await follow_store(api, member, w.shop)
    await save_post(api, member, w.post)
    session.add(
        SavedSearch(
            user_id=reader_id, name="robe d'été", query={"q": "kaftan", "category": "fashion"}
        )
    )
    await session.commit()
    assert await keys(api, member, q="chic") == [f"store:{w.shop.profile.id}"]
    assert await keys(api, member, q=d.case.lower()) == [f"dispute:{d.case}"]
    assert await keys(api, member, q=d.case[-4:]) == [f"dispute:{d.case}"]
    assert await keys(api, member, q="TAILLE lin") == [f"post:{w.post.id}"]  # the post's title
    found = await keys(api, member, q="ete")  # the saved search's name, without accents
    assert len(found) == 1 and found[0].startswith("search:")
    assert (await keys(api, member, q="kaftan"))[0].startswith("search:")  # its words
    assert await keys(api, member, q="introuvable") == []
    assert await keys(api, member, kind="dispute") == [f"dispute:{d.case}"]
    assert len(await keys(api, member)) == 4
    # a search is never in a list: it is in "none"
    assert len(await keys(api, member, list="none")) == 4


async def test_the_page_does_not_run_more_queries_for_more_items(api, w, session, engine):
    """One query per kind of data, never one per item (the cards are built in batch)."""
    from tests.db.catalogue_factory import make_product
    from tests.db.test_community_api import queries_for

    await save_product(api, w.member, w.robe)
    await save_post(api, w.member, w.post)
    await follow_store(api, w.member, w.shop)
    few, _ = await queries_for(api, session, engine, ITEMS, w.member)
    for i in range(8):
        product = await make_product(
            session, w.shop.profile.id, w.shop.user_id, name=f"Article {i}", hashtags=["lot"]
        )
        await save_product(api, w.member, product)
    many, body = await queries_for(api, session, engine, ITEMS, w.member, limit=60)
    assert len(body["items"]) == 11
    assert many == few, (few, many)
