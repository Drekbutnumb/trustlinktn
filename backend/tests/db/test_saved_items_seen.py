"""What changed since the member last looked (SAV-2): "Depuis votre dernière visite", each item's
`unseen`, `POST /me/saved/seen`, the menu badge `saved_unseen` of `GET /me/counters`, and the saved
searches' "new results". One rule, so the badge, the strip and the items always agree."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models.claims import Claim
from app.models.saved import SavedDetail, SavedSearch
from app.services.catalogue.search import load_vocab
from app.services.saved import unseen
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, code
from tests.db.saved_items_world import (
    ITEMS,
    add_event,
    age_save,
    build,
    change_price,
    hours_ago,
    item,
    page,
    put,
    save_post,
    save_product,
    set_seen,
)

pytestmark = pytest.mark.integration
SEEN = f"{API}/me/saved/seen"
COUNTERS = f"{API}/me/counters"


@pytest.fixture
async def w(session, signup, verified_stores):
    return await build(session, signup, verified_stores)


async def badge(api, headers) -> int:
    r = await api.get(COUNTERS, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["saved_unseen"]


async def two_changes(api, w, session) -> None:
    """The dress dropped its price, the basket came back: two changes since they were saved."""
    from tests.db.saved_items_world import set_stock

    await save_product(api, w.member, w.robe)
    await save_product(api, w.member, w.panier)
    await save_product(api, w.member, w.jupe)  # nothing happens to this one
    for product in (w.robe, w.panier, w.jupe):
        await age_save(session, w.member_id, "product", product.id, 48)
    await change_price(session, w.robe, "79.000", hours=3)
    await set_stock(session, w.panier, 5, event="back_in_stock", hours=2)


# ---------- the badge, the strip and the items agree ----------


async def test_the_badge_counts_what_changed(api, w, session):
    assert await badge(api, w.member) == 0
    await two_changes(api, w, session)
    assert await badge(api, w.member) == 2
    out = await page(api, w.member)
    assert out["counts"]["unseen"] == 2
    assert sorted(i["key"] for i in out["items"] if i["unseen"]) == sorted(
        [f"product:{w.robe.id}", f"product:{w.panier.id}"]
    )
    assert await badge(api, w.other) == 0  # nobody else's


async def test_seen_without_keys_marks_everything(api, w, session):
    await two_changes(api, w, session)
    r = await api.post(SEEN, json={}, headers=w.member)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["marked"] == 3 and out["unseen"] == 0 and out["seen_at"]
    assert await badge(api, w.member) == 0
    assert (await page(api, w.member))["counts"]["unseen"] == 0
    # the facts stay: it still dropped by 10, only the "news" is cleared
    got = await item(api, w.member, f"product:{w.robe.id}")
    assert got["unseen"] is False and got["changes"]["dropped_by"] == "10.000"
    # a body is not even needed to say "everything"
    assert (await api.post(SEEN, json={"keys": []}, headers=w.member)).json()["marked"] == 3


async def test_seen_by_keys_marks_only_those_and_new_news_counts_again(api, w, session):
    await two_changes(api, w, session)
    r = await api.post(SEEN, json={"keys": [f"product:{w.robe.id}"]}, headers=w.member)
    assert r.json()["marked"] == 1 and r.json()["unseen"] == 1
    assert await badge(api, w.member) == 1
    assert (await item(api, w.member, f"product:{w.panier.id}"))["unseen"] is True
    # something new happens after the look: unseen again
    await change_price(session, w.robe, "75.000", hours=0)
    assert await badge(api, w.member) == 2
    got = await item(api, w.member, f"product:{w.robe.id}")
    assert got["unseen"] is True and got["changes"]["dropped_by"] == "14.000"


async def test_seen_ignores_what_is_not_saved_and_refuses_a_bad_key(api, w, session):
    await two_changes(api, w, session)
    keys = [f"product:{uuid.uuid4()}", f"post:{w.post.id}", f"product:{w.robe.id.hex}"]
    r = await api.post(SEEN, json={"keys": keys}, headers=w.member)
    assert r.status_code == 200 and r.json()["marked"] == 0 and r.json()["unseen"] == 2
    for bad in ("robe", "person:123", "product:", ":x", ""):
        r = await api.post(SEEN, json={"keys": [bad]}, headers=w.member)
        assert r.status_code == 422 and code(r) == "invalid_key", bad
    # another member's seen never touches mine
    await api.post(SEEN, json={}, headers=w.other)
    assert await badge(api, w.member) == 2
    assert (await api.post(SEEN, json={})).status_code == 401


async def test_a_last_look_after_the_news_clears_it_a_last_look_before_does_not(api, w, session):
    await save_product(api, w.member, w.robe)
    await age_save(session, w.member_id, "product", w.robe.id, 48)
    await change_price(session, w.robe, "79.000", hours=10)
    await set_seen(session, w.member_id, "product", w.robe.id, None)
    # no detail row to move yet: the baseline is the save, 48 hours ago
    assert await badge(api, w.member) == 1
    await api.post(SEEN, json={"keys": [f"product:{w.robe.id}"]}, headers=w.member)
    assert await badge(api, w.member) == 0
    await set_seen(
        session, w.member_id, "product", w.robe.id, 20
    )  # looked 20 h ago: before the news
    assert await badge(api, w.member) == 1
    await set_seen(session, w.member_id, "product", w.robe.id, 5)  # looked 5 h ago: after it
    assert await badge(api, w.member) == 0


# ---------- the rule per kind ----------


async def test_a_product_taken_off_sale_is_news_until_it_is_looked_at(api, w, session):
    await save_product(api, w.member, w.robe)
    await add_event(session, w.robe, "paused", hours=0)
    w.robe.status = "paused"
    await session.commit()
    assert await badge(api, w.member) == 1
    await api.post(SEEN, json={}, headers=w.member)
    assert await badge(api, w.member) == 0  # it is still there, off sale, but seen


async def test_a_new_comment_on_a_saved_post_is_news(api, w, session):
    from app.models.community import Comment

    await save_post(api, w.member, w.post)
    await age_save(session, w.member_id, "post", w.post.id, 5)
    assert await badge(api, w.member) == 0
    session.add(Comment(post_id=w.post.id, author_user_id=w.member_id, body="my own"))
    await session.commit()
    assert await badge(api, w.member) == 0  # not mine
    session.add(Comment(post_id=w.post.id, author_user_id=w.other_id, body="an answer"))
    await session.commit()
    assert await badge(api, w.member) == 1


async def test_a_store_followed_with_a_new_product_is_news(api, w, session):
    from tests.db.saved_items_world import follow_store

    await follow_store(api, w.member, w.shop)
    assert await badge(api, w.member) == 0
    await make_product(session, w.shop.profile.id, w.shop.user_id, name="Sac", hashtags=["sac"])
    assert await badge(api, w.member) == 1
    await api.post(SEEN, json={"keys": [f"store:{w.shop.profile.id}"]}, headers=w.member)
    assert await badge(api, w.member) == 0


async def test_a_dispute_that_moved_is_news(api, signup, session, verified_stores):
    from tests.db.test_dispute_follows import follow_url
    from tests.db.test_dispute_follows import world as dispute_world
    from tests.db.test_threads import reply

    d = await dispute_world(api, signup, session, verified_stores)
    await api.put(follow_url(d.case), headers=d.reader)
    assert await badge(api, d.reader) == 0
    assert (await reply(api, d.owner, d.claim_id, "response")).status_code == 201
    assert await badge(api, d.reader) == 1
    await api.post(SEEN, json={"keys": [f"dispute:{d.case}"]}, headers=d.reader)
    assert await badge(api, d.reader) == 0
    # an outcome recorded after the look is news too
    claim = await session.get(Claim, uuid.UUID(d.claim_id))
    claim.outcome_set_at = datetime.now(UTC) + timedelta(seconds=5)
    await session.commit()
    assert await badge(api, d.reader) == 1
    got = await item(api, d.reader, f"dispute:{d.case}")
    assert got["changes"]["outcome_set"] is True


# ---------- saved searches (rows of helper B's table, read directly) ----------


async def search(session, w, **fields) -> SavedSearch:
    row = SavedSearch(
        user_id=w.member_id,
        name=fields.pop("name", "robe lin"),
        query=fields.pop("query", {"q": "lin"}),
        created_at=fields.pop("created_at", hours_ago(48)),
        **fields,
    )
    session.add(row)
    await session.commit()
    return row


async def test_a_saved_search_says_how_many_new_results(api, w, session):
    row = await search(session, w)  # saved 48 h ago: the dress (#lin) was published after
    got = await item(api, w.member, f"search:{row.id}")
    assert got["type"] == "search" and got["available"] is True
    assert got["item"] == {
        "id": str(row.id),
        "name": "robe lin",
        "query": {"q": "lin"},
        "last_count": 0,
    }
    assert got["changes"] == {"new_results": 1} and got["unseen"] is True
    assert await badge(api, w.member) == 1
    out = await page(api, w.member, kind="search")
    assert [i["key"] for i in out["items"]] == [f"search:{row.id}"]
    assert out["counts"]["search"] == 1 and out["counts"]["all"] == 1 and out["lists"] == []


async def test_seen_resets_a_search_and_counts_its_results_now(api, w, session):
    row = await search(session, w, note="pour l'été")
    r = await api.post(SEEN, json={"keys": [f"search:{row.id}"]}, headers=w.member)
    assert r.json()["marked"] == 1 and r.json()["unseen"] == 0
    await session.refresh(row)
    assert row.last_seen_at is not None and row.last_count == 1  # the dress matches "lin"
    got = await item(api, w.member, f"search:{row.id}")
    assert got["changes"] == {"new_results": 0} and got["unseen"] is False
    assert got["note"] == "pour l'été" and got["list_id"] is None
    # a product published after the look matches: news again
    await make_product(session, w.shop.profile.id, w.shop.user_id, name="Chemise", hashtags=["lin"])
    assert (await item(api, w.member, f"search:{row.id}"))["changes"] == {"new_results": 1}


async def test_a_search_reads_words_and_filters_like_the_marche(api, w, session):
    vocab = await load_vocab(session)
    since = hours_ago(48)
    count = unseen.count_results
    assert await count(session, vocab, {"q": "lin"}, since) == 1  # the dress
    assert await count(session, vocab, {"q": "lin"}) == 1
    assert await count(session, vocab, {"q": "jupe"}, since) == 1
    assert await count(session, vocab, {"q": "lin jupe"}, since) == 0  # every word must match
    assert await count(session, vocab, {"q": "moins de 60"}, since) == 2  # the skirt and the basket
    assert await count(session, vocab, {"q": "", "price_min": "50", "price_max": "70"}) == 1
    assert await count(session, vocab, {"q": "", "category": "home"}) == 1  # the basket
    assert await count(session, vocab, {"q": "lin"}, datetime.now(UTC) + timedelta(hours=1)) == 0
    assert await count(session, vocab, {}) == 3  # no words, no filters: the whole Marché
    # a store's products that are not on the Marché are never counted
    w.jupe.status = "paused"
    await session.commit()
    assert await count(session, vocab, {"q": "jupe"}) == 0


async def test_a_removed_search_is_gone_from_the_page(api, w, session):
    row = await search(session, w)
    row.removed_at = datetime.now(UTC)
    await session.commit()
    assert (await page(api, w.member))["items"] == []
    assert await badge(api, w.member) == 0
    assert await unseen.searches(session, w.member_id) == {}


# ---------- the service functions ----------


async def test_unseen_compute_and_count(session, w, api):
    await two_changes(api, w, session)
    news = await unseen.compute(session, w.member_id)
    assert news.ids["product"] == {w.robe.id, w.panier.id}
    assert news.ids["post"] == set() and news.ids["dispute"] == set() and news.ids["store"] == set()
    assert news.has("product", w.robe.id) and not news.has("product", w.jupe.id)
    assert news.total == 2 and await unseen.count(session, w.member_id) == 2
    assert (await unseen.products(session, w.member_id)) == news.ids["product"]
    assert await unseen.posts(session, w.member_id) == set()
    assert await unseen.disputes(session, w.member_id) == set()
    assert await unseen.stores(session, w.member_id) == set()


async def test_a_row_of_an_earlier_save_is_ignored_then_reset(api, w, session):
    """A post saved, looked at, unsaved and saved again (the reaction routes know nothing of the
    page): the old row, even one that says "looked in the future", must not hide the news of the new
    save, and the next write starts it again."""
    from app.models.community import Comment

    await save_post(api, w.member, w.post)
    await put(api, w.member, "post", w.post.id, note="old note")
    await api.post(SEEN, json={}, headers=w.member)
    await set_seen(session, w.member_id, "post", w.post.id, -1)  # a look an hour from now
    await api.delete(f"{API}/posts/{w.post.id}/reactions/save", headers=w.member)
    await save_post(api, w.member, w.post)
    session.add(Comment(post_id=w.post.id, author_user_id=w.other_id, body="an answer"))
    await session.commit()
    assert await badge(api, w.member) == 1
    got = await item(api, w.member, f"post:{w.post.id}")
    assert got["unseen"] is True and got["note"] is None  # the old note is not read either
    old = await session.scalar(select(SavedDetail))
    assert old.note == "old note"  # the row is still there, ignored
    r = await put(api, w.member, "post", w.post.id, note="new note")
    assert r.json()["note"] == "new note" and r.json()["unseen"] is True
    rows = (await session.scalars(select(SavedDetail))).all()
    assert len(rows) == 1 and rows[0].seen_at is None  # reset, not stacked


async def test_counters_for_a_member_with_nothing_saved(api, w):
    r = await api.get(COUNTERS, headers=w.member)
    assert r.json()["saved_unseen"] == 0
    assert (await api.get(ITEMS, headers=w.member)).json()["counts"]["unseen"] == 0
