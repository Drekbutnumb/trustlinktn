"""Community discovery: feed tabs, filters, cursors, "for you", not interested, explain,
suggestions, verified-store directory, store pages, follows, search."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.commerce import TrustCard
from app.models.community import Comment, Community, CommunityFollow, Media, Post, PostView
from app.models.identity import Profile
from app.models.users import User
from app.services.community.feed import (
    MIN_AFFINITY,
    FeedService,
    compute_affinity,
    saturate,
)
from app.services.community.ranking import hot_score
from app.services.community.search import lookup_hint, terms, tsquery_text
from app.services.identity.service import IdentityService

ALICE, BOB, CAROL, DAN = "22100001", "22100002", "22100003", "22100004"
NOW = datetime.now(UTC)


# ---------- data helpers ----------


async def community(session, slug: str, name: str | None = None, **extra) -> Community:
    c = Community(slug=slug, name=name or slug.replace("-", " ").title(), **extra)
    session.add(c)
    await session.flush()
    return c


async def post(
    session,
    c: Community,
    author_id,
    title: str,
    *,
    body: str = "",
    kind: str = "discussion",
    age: timedelta = timedelta(0),
    score: float = 0.0,
    comments: int = 0,
    **extra,
) -> Post:
    created = NOW - age
    p = Post(
        community_id=c.id,
        author_user_id=uuid.UUID(str(author_id)),
        kind=kind,
        title=title,
        body=body,
        created_at=created,
        last_activity_at=created,
        score=score,
        comment_count=comments,
        hot_score=hot_score(score, created),
        **extra,
    )
    session.add(p)
    await session.flush()
    return p


async def store_profile(session, url: str) -> Profile:
    ident, _ = await IdentityService(session, get_crypto()).add("profile", url)
    return await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))


async def list_card(session, profile: Profile, owner_id) -> None:
    """The owner opts in: an active trust card = listed in the directory."""
    session.add(
        TrustCard(
            slug=uuid.uuid4().hex[:10], profile_id=profile.id, owner_user_id=uuid.UUID(owner_id)
        )
    )
    await session.flush()


async def all_pages(api, url: str, headers=None, **params) -> list[dict]:
    items, cursor, seen = [], None, 0
    while True:
        q = dict(params)
        if cursor:
            q["cursor"] = cursor
        r = await api.get(url, params=q, headers=headers or {})
        assert r.status_code == 200, r.text
        body = r.json()
        items += body["items"]
        cursor = body["next_cursor"]
        seen += 1
        assert seen < 50
        if not cursor:
            return items


def titles(items: list[dict]) -> list[str]:
    return [i["title"] for i in items]


@pytest.fixture
async def people(signup):
    out = {}
    for name, phone in (("alice", ALICE), ("bob", BOB), ("carol", CAROL), ("dan", DAN)):
        out[name] = await signup(phone)
    return out


# ---------- pure helpers ----------


def test_search_terms_and_hints():
    assert terms("Nike  AIR, max!!") == ["nike", "air", "max"]
    assert tsquery_text(["nike", "air"]) == "nike:* & air:*"
    assert terms("حذاء نايك") == ["حذاء", "نايك"]
    assert terms("'); drop table posts; --") == ["drop", "table", "posts"]
    assert lookup_hint("22 123 456") == ("lookup_phone", None)
    assert lookup_hint("+216 22-123-456") == ("lookup_phone", None)
    assert lookup_hint("https://wa.me/21622123456") == ("lookup_phone", None)
    assert lookup_hint("instagram.com/some.shop") == ("lookup_store", "some.shop")
    assert lookup_hint("robe soirée 2024") == (None, None)


def test_saturate():
    assert saturate(0, 8, 2) == 0
    assert 0 < saturate(8, 8, 2) < 2
    assert saturate(1000, 8, 2) == pytest.approx(2)
    assert MIN_AFFINITY <= saturate(-1000, 8, 2) < 0


# ---------- feed tabs ----------


async def test_latest_and_hot_pages_are_complete_and_ordered(api, session, people):
    _, alice = people["alice"]
    c = await community(session, "fashion")
    for i in range(5):
        await post(session, c, alice, f"p{i}", age=timedelta(hours=i), score=[0, 9, 2, 30, 1][i])
    await session.commit()

    latest = await all_pages(api, "/api/v1/feed", tab="latest", limit=2)
    assert titles(latest) == ["p0", "p1", "p2", "p3", "p4"]

    hot = await all_pages(api, "/api/v1/feed", tab="hot", limit=2)
    hot_scores = {p.title: p.hot_score for p in await session.scalars(select(Post))}
    assert titles(hot) == sorted(hot_scores, key=lambda t: -hot_scores[t])
    assert titles(hot)[0] == "p3"

    # Signed out: "for you" is plain hot, and says so.
    r = await api.get("/api/v1/feed")
    body = r.json()
    assert body["tab"] == "hot" and body["personalized"] is False
    card = body["items"][0]
    assert card["community"]["slug"] == "fashion"
    assert card["author"]["kind"] == "user"
    assert "phone" not in str(card).lower()


async def test_only_visible_posts_of_live_communities(api, session, people):
    _, alice = people["alice"]
    live = await community(session, "live")
    old = await community(session, "old", archived_at=NOW)
    await post(session, live, alice, "shown")
    await post(session, live, alice, "removed", status="removed")
    await post(session, live, alice, "hidden", status="hidden")
    await post(session, old, alice, "archived")
    await session.commit()
    items = await all_pages(api, "/api/v1/feed", tab="latest")
    assert titles(items) == ["shown"]
    # An archived community stays readable: its own list still shows its posts.
    items = await all_pages(api, "/api/v1/feed", tab="latest", community="old")
    assert titles(items) == ["archived"]
    r = await api.get("/api/v1/feed", params={"community": "gone"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "community_not_found"


async def test_top_and_most_discussed_use_the_period(api, session, people):
    _, alice = people["alice"]
    c = await community(session, "deals")
    await post(session, c, alice, "old-big", age=timedelta(days=10), score=100, comments=50)
    await post(session, c, alice, "new-mid", age=timedelta(days=2), score=10, comments=1)
    await post(session, c, alice, "new-small", age=timedelta(hours=2), score=3, comments=7)
    await session.commit()

    week = await all_pages(api, "/api/v1/feed", tab="top", period="week", limit=1)
    assert titles(week) == ["new-mid", "new-small"]
    everything = await all_pages(api, "/api/v1/feed", tab="top", period="all", limit=1)
    assert titles(everything) == ["old-big", "new-mid", "new-small"]
    discussed = await all_pages(api, "/api/v1/feed", tab="most_discussed", limit=1)
    assert titles(discussed) == ["new-small", "new-mid"]  # default period: week
    day = await all_pages(api, "/api/v1/feed", tab="top", period="day")
    assert titles(day) == ["new-small"]


async def test_unanswered_questions_order(api, session, people):
    (_, alice), (_, bob) = people["alice"], people["bob"]
    c = await community(session, "ask")
    for name, days in (("q2", 2), ("q5", 5), ("q10", 10), ("q20", 20), ("q1", 1)):
        await post(session, c, alice, name, kind="question", age=timedelta(days=days))
    answered = await post(session, c, alice, "answered", kind="question", age=timedelta(days=3))
    removed_only = await post(
        session, c, alice, "removed-answer", kind="question", age=timedelta(days=4)
    )
    await post(session, c, alice, "not-a-question", age=timedelta(days=3))
    session.add(Comment(post_id=answered.id, author_user_id=uuid.UUID(bob), body="yes"))
    session.add(
        Comment(post_id=removed_only.id, author_user_id=uuid.UUID(bob), body="x", status="removed")
    )
    await session.commit()

    items = await all_pages(api, "/api/v1/feed", tab="unanswered", limit=2)
    # Last 7 days: oldest first (waited longest); older: newest first.
    assert titles(items) == ["q5", "removed-answer", "q2", "q1", "q10", "q20"]


async def test_following_tab(api, session, people, verified_stores):
    (alice_h, alice), (_, bob) = people["alice"], people["bob"]
    fashion = await community(session, "fashion")
    tech = await community(session, "tech")
    store = await verified_stores.add(bob)
    await post(session, fashion, bob, "in-fashion", age=timedelta(hours=1))
    await post(session, tech, bob, "in-tech", age=timedelta(hours=2))
    await post(session, tech, bob, "store-post", kind="store_post", store_profile_id=store.id)
    session.add(CommunityFollow(user_id=uuid.UUID(alice), community_id=fashion.id))
    await session.commit()

    r = await api.get("/api/v1/feed", params={"tab": "following"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "auth_required"

    items = await all_pages(api, "/api/v1/feed", alice_h, tab="following")
    assert titles(items) == ["in-fashion"]
    r = await api.put(f"/api/v1/stores/{store.id}/follow", headers=alice_h)
    assert r.status_code == 200, r.text
    items = await all_pages(api, "/api/v1/feed", alice_h, tab="following")
    assert titles(items) == ["store-post", "in-fashion"]


async def test_filters(api, session, people, verified_stores):
    (_, alice), (_, bob) = people["alice"], people["bob"]
    c = await community(session, "market")
    store = await verified_stores.add(bob)  # instagram
    tiktok = await store_profile(session, "https://www.tiktok.com/@tt.shop")
    await post(
        session,
        c,
        bob,
        "ig-store",
        kind="store_post",
        store_profile_id=store.id,
        price=Decimal("45"),
        language="fr",
    )
    mention = [
        {"profile_id": str(tiktok.id), "platform": "tiktok", "handle": "tt.shop", "url": tiktok.url}
    ]
    await post(session, c, alice, "talks-tiktok", mentions=mention, language="ar")
    photo = await post(session, c, alice, "with-photo", price=Decimal("120"))
    await post(session, c, alice, "question", kind="question")
    session.add(
        Media(
            uploader_user_id=uuid.UUID(alice),
            post_id=photo.id,
            storage_key="media/x.jpg",
            mime="image/jpeg",
            size_bytes=10,
            status="ready",
        )
    )
    await session.commit()

    async def feed(**params):
        return set(titles(await all_pages(api, "/api/v1/feed", tab="latest", **params)))

    assert await feed(kind="question") == {"question"}
    assert await feed(kind="store_post") == {"ig-store"}
    assert await feed(platform="tiktok") == {"talks-tiktok"}
    assert await feed(platform="instagram") == {"ig-store"}
    assert await feed(verified_only="true") == {"ig-store"}
    assert await feed(min_price="50") == {"with-photo"}
    assert await feed(max_price="50") == {"ig-store"}
    assert await feed(min_price="10", max_price="200") == {"ig-store", "with-photo"}
    assert await feed(has_media="true") == {"with-photo"}
    assert "with-photo" not in await feed(has_media="false")
    assert await feed(language="ar") == {"talks-tiktok"}
    assert await feed(community="market", kind="discussion") == {"talks-tiktok", "with-photo"}


async def test_cursors_are_bound_to_their_list(api, session, people):
    _, alice = people["alice"]
    c = await community(session, "misc")
    for i in range(3):
        await post(session, c, alice, f"p{i}", age=timedelta(minutes=i))
    await session.commit()
    r = await api.get("/api/v1/feed", params={"tab": "latest", "limit": 1})
    cursor = r.json()["next_cursor"]
    assert cursor
    for params in (
        {"tab": "hot", "cursor": cursor},  # another tab
        {"tab": "latest", "cursor": cursor, "kind": "question"},  # other filters
        {"tab": "latest", "cursor": "not-a-cursor"},
        {"tab": "latest", "cursor": cursor[:-4]},
    ):
        r = await api.get("/api/v1/feed", params=params)
        assert r.status_code == 422, params
        assert r.json()["error"]["code"] in ("invalid_cursor", "invalid_input")
    r = await api.get("/api/v1/feed", params={"tab": "nope"})
    assert r.status_code == 422


# ---------- for you: learns, not interested, explain ----------


async def test_for_you_learns_and_explains(api, session, people, redis):
    (alice_h, alice), (_, bob) = people["alice"], people["bob"]
    fashion = await community(session, "fashion", "Fashion")
    tech = await community(session, "tech", "Tech")
    a = await post(session, tech, bob, "tech-post", score=1)
    b = await post(session, fashion, bob, "fashion-post", score=0)
    await session.commit()

    hot = titles(await all_pages(api, "/api/v1/feed", alice_h, tab="hot"))
    assert hot == ["tech-post", "fashion-post"]
    body = (await api.get("/api/v1/feed", headers=alice_h)).json()
    assert body["tab"] == "for_you" and body["personalized"] is True
    assert titles(body["items"]) == hot  # no signals yet

    session.add(CommunityFollow(user_id=uuid.UUID(alice), community_id=fashion.id))
    session.add(PostView(post_id=b.id, user_id=uuid.UUID(alice)))
    await session.commit()
    body = (await api.get("/api/v1/feed", headers=alice_h)).json()
    assert titles(body["items"]) == ["fashion-post", "tech-post"]

    r = await api.get(f"/api/v1/feed/explain/{b.id}", headers=alice_h)
    assert r.status_code == 200, r.text
    codes = [x["code"] for x in r.json()["reasons"]]
    assert "follow_community" in codes and "interest_community" in codes
    assert "new_in_community" in codes
    follow = next(x for x in r.json()["reasons"] if x["code"] == "follow_community")
    assert follow["params"]["community"] == "Fashion" and "Fashion" in follow["message"]
    r = await api.get(f"/api/v1/feed/explain/{a.id}")  # signed out: facts about the post only
    assert r.status_code == 200 and r.json()["personalized"] is False
    assert {x["code"] for x in r.json()["reasons"]} <= {
        "popular_in_community",
        "new_in_community",
        "trending",
    }

    # Not interested: gone from every feed tab, pushes its community down; undo restores.
    r = await api.post("/api/v1/feed/not-interested", json={"post_id": str(a.id)}, headers=alice_h)
    assert r.status_code == 200 and r.json() == {"post_id": str(a.id), "hidden": True}
    r = await api.post("/api/v1/feed/not-interested", json={"post_id": str(a.id)}, headers=alice_h)
    assert r.json()["hidden"] is True  # idempotent
    for tab in ("for_you", "hot", "latest"):
        assert "tech-post" not in titles(await all_pages(api, "/api/v1/feed", alice_h, tab=tab))
    assert "tech-post" in titles(await all_pages(api, "/api/v1/feed", tab="latest"))  # others
    user = await session.get(User, uuid.UUID(alice))
    aff = await compute_affinity(session, user)
    assert aff.communities[tech.id] < 0 < aff.communities[fashion.id]
    r = await api.get(f"/api/v1/feed/explain/{a.id}", headers=alice_h)
    assert {"not_interested", "less_from_community"} <= {x["code"] for x in r.json()["reasons"]}
    r = await api.delete(f"/api/v1/feed/not-interested/{a.id}", headers=alice_h)
    assert r.json()["hidden"] is False
    assert "tech-post" in titles(await all_pages(api, "/api/v1/feed", alice_h, tab="latest"))

    # Personalization off: plain hot.
    await session.execute(
        update(User)
        .where(User.id == uuid.UUID(alice))
        .values(preferences={"personalization": False})
    )
    await session.commit()
    body = (await api.get("/api/v1/feed", headers=alice_h)).json()
    assert body["tab"] == "hot" and body["personalized"] is False
    assert titles(body["items"]) == hot
    r = await api.get(f"/api/v1/feed/explain/{b.id}", headers=alice_h)
    assert "personalization_off" in {x["code"] for x in r.json()["reasons"]}

    r = await api.post(
        "/api/v1/feed/not-interested", json={"post_id": str(uuid.uuid4())}, headers=alice_h
    )
    assert r.status_code == 404
    r = await api.post("/api/v1/feed/not-interested", json={"post_id": str(a.id)})
    assert r.status_code == 401


async def test_for_you_pages_stay_stable_while_you_browse(api, session, people):
    (alice_h, alice), (_, bob) = people["alice"], people["bob"]
    cs = [await community(session, f"c{i}") for i in range(4)]
    # hot (same age): p3 3.0 > p2 1.0 > p1 0.58 > p0 0
    for i, (c, score) in enumerate(zip(cs, (0, 0.5, 1, 7), strict=True)):
        await post(session, c, bob, f"p{i}", score=score)
    await session.commit()
    r = await api.get("/api/v1/feed", params={"limit": 2}, headers=alice_h)
    first = r.json()
    assert titles(first["items"]) == ["p3", "p2"]
    # Following c0 now would lift p0 above p2 (1.26 > 1.0) and page 2 would skip it:
    # the next pages keep the affinity snapshot of page 1 instead.
    session.add(CommunityFollow(user_id=uuid.UUID(alice), community_id=cs[0].id))
    await session.commit()
    rest = await all_pages(api, "/api/v1/feed", alice_h, cursor=first["next_cursor"], limit=2)
    got = titles(first["items"]) + titles(rest)
    assert sorted(got) == ["p0", "p1", "p2", "p3"]


async def test_affinity_service(session, people):
    (_, alice), (_, bob) = people["alice"], people["bob"]
    c1 = await community(session, "one")
    c2 = await community(session, "two")
    p = await post(session, c1, bob, "x")
    session.add(PostView(post_id=p.id, user_id=uuid.UUID(alice)))
    session.add(Comment(post_id=p.id, author_user_id=uuid.UUID(alice), body="hi"))
    await post(session, c2, alice, "mine")
    await session.commit()
    user = await session.get(User, uuid.UUID(alice))
    aff = await compute_affinity(session, user)
    assert aff.signals[("c", c1.id)] == {"view": 1, "comment": 1}
    assert aff.signals[("c", c2.id)] == {"post": 1}
    assert aff.communities[c1.id] > 0 and aff.communities[c2.id] > 0
    assert aff.stores == {}
    page = await FeedService(session).feed(user, "for_you")
    assert page.personalized and {x.title for x in page.posts} == {"x", "mine"}


# ---------- directory, store pages, follows, suggestions ----------


async def test_directory_store_page_and_follows(api, session, people, verified_stores):
    (alice_h, _), (bob_h, bob), (_, carol), (dan_h, _) = (
        people["alice"],
        people["bob"],
        people["carol"],
        people["dan"],
    )
    fashion = await community(session, "fashion", "Fashion")
    listed = await verified_stores.add(bob)
    await list_card(session, listed, bob)
    unlisted = await verified_stores.add(carol)  # verified, no trust card: not in the directory
    reported = await store_profile(session, "https://www.instagram.com/some.random.shop/")
    await post(session, fashion, bob, "new arrivals", kind="store_post", store_profile_id=listed.id)
    await session.commit()

    items = await all_pages(api, "/api/v1/directory/stores")
    assert [i["profile_id"] for i in items] == [str(listed.id)]
    card = items[0]
    assert card["verified"] is True and card["verified_since"]
    assert card["posts"] == 1 and card["communities"][0]["community"]["slug"] == "fashion"
    assert card["trust_card_url"] and card["facts"]["claims_tier"] == "no_reports"
    assert card["facts"]["ratings"] == {"count": 0, "averages": None, "average": None}
    assert card["viewer"] == {"following": False, "is_owner": False}
    handle = listed.current_handle
    found = await all_pages(api, "/api/v1/directory/stores", q=f"@{handle[:8]}")
    assert [i["profile_id"] for i in found] == [str(listed.id)]
    assert await all_pages(api, "/api/v1/directory/stores", q="zzz") == []
    assert await all_pages(api, "/api/v1/directory/stores", platform="tiktok") == []
    assert len(await all_pages(api, "/api/v1/directory/stores", community="fashion")) == 1
    for sort in ("followers", "active"):
        assert len(await all_pages(api, "/api/v1/directory/stores", sort=sort)) == 1

    # Store page (public), and 404 for stores not public on the site.
    r = await api.get(f"/api/v1/stores/{listed.id}/page")
    assert r.status_code == 200, r.text
    page = r.json()
    assert page["store"]["handle"] == handle and page["can_follow"] is False
    assert page["claims_by_buyers"]["tier"] == "no_reports"
    assert page["facts"]["owner_verified"] is True
    assert [p["title"] for p in page["posts"]["items"]] == ["new arrivals"]
    assert page["posts"]["items"][0]["author"]["kind"] == "store"
    for pid in (unlisted.id, reported.id, uuid.uuid4()):
        r = await api.get(f"/api/v1/stores/{pid}/page")
        assert r.status_code == 404 and r.json()["error"]["code"] == "store_page_not_found"
    r = await api.get(f"/api/v1/stores/{unlisted.id}/page", headers=people["carol"][0])
    assert r.status_code == 200  # its owner still sees it

    # Follow / unfollow (idempotent), own store refused.
    r = await api.get(f"/api/v1/stores/{listed.id}/page", headers=alice_h)
    assert r.json()["can_follow"] is True
    for _ in range(2):
        r = await api.put(f"/api/v1/stores/{listed.id}/follow", headers=alice_h)
        assert r.status_code == 200 and r.json() == {
            "profile_id": str(listed.id),
            "following": True,
            "followers": 1,
            "notify_products": False,
        }
    r = await api.put(f"/api/v1/stores/{listed.id}/follow", headers=dan_h)
    assert r.json()["followers"] == 2
    r = await api.put(f"/api/v1/stores/{listed.id}/follow", headers=bob_h)
    assert r.status_code == 422 and r.json()["error"]["code"] == "own_store"
    # A store whose owner is not verified cannot be followed (a page here is not needed).
    r = await api.put(f"/api/v1/stores/{reported.id}/follow", headers=alice_h)
    assert r.status_code == 422 and r.json()["error"]["code"] == "store_not_verified"
    r = await api.put(f"/api/v1/stores/{listed.id}/follow")
    assert r.status_code == 401
    mine = await all_pages(api, "/api/v1/me/following/stores", alice_h)
    assert [m["profile_id"] for m in mine] == [str(listed.id)]
    assert mine[0]["viewer"]["following"] is True
    r = await api.get(f"/api/v1/stores/{listed.id}/page", headers=bob_h)
    assert r.json()["store"]["viewer"]["is_owner"] is True and r.json()["can_follow"] is False
    r = await api.delete(f"/api/v1/stores/{listed.id}/follow", headers=alice_h)
    assert r.json() == {
        "profile_id": str(listed.id),
        "following": False,
        "followers": 1,
        "notify_products": False,
    }
    assert await all_pages(api, "/api/v1/me/following/stores", alice_h) == []

    # Revoking the trust card unlists the store (its posts keep the page reachable).
    await session.execute(update(TrustCard).values(revoked_at=NOW))
    await session.commit()
    assert await all_pages(api, "/api/v1/directory/stores") == []
    r = await api.get(f"/api/v1/stores/{listed.id}/posts")
    assert r.status_code == 200 and len(r.json()["items"]) == 1


async def test_suggestions(api, session, people, verified_stores):
    (alice_h, alice), (_, bob), (_, carol), (_, dan) = (
        people["alice"],
        people["bob"],
        people["carol"],
        people["dan"],
    )
    fashion = await community(session, "fashion", "Fashion")
    shoes = await community(session, "shoes", "Shoes", member_count=2)
    tech = await community(session, "tech", "Tech", member_count=50)
    for user in (alice, bob):
        session.add(CommunityFollow(user_id=uuid.UUID(user), community_id=fashion.id))
    session.add(CommunityFollow(user_id=uuid.UUID(bob), community_id=shoes.id))
    store_b = await verified_stores.add(bob)
    store_c = await verified_stores.add(carol)
    store_d = await verified_stores.add(dan)
    for store, owner in ((store_b, bob), (store_c, carol), (store_d, dan)):
        await list_card(session, store, owner)
    await post(
        session, fashion, carol, "carol's dress", kind="store_post", store_profile_id=store_c.id
    )
    await post(session, tech, dan, "dan's phone", kind="store_post", store_profile_id=store_d.id)
    await post(session, tech, bob, "tech talk")
    await session.commit()

    r = await api.get("/api/v1/suggestions/communities")  # signed out: popularity
    assert r.status_code == 200
    assert r.json()[0]["community"]["slug"] == "tech"
    assert r.json()[0]["reason"]["code"] == "popular_community"

    r = await api.get("/api/v1/suggestions/communities", headers=alice_h)
    got = {s["community"]["slug"]: s["reason"]["code"] for s in r.json()}
    assert "fashion" not in got  # already followed
    assert got["shoes"] == "followed_by_similar"
    assert all(s["community"]["viewer"]["following"] is False for s in r.json())

    r = await api.get("/api/v1/suggestions/stores", headers=alice_h)
    stores = r.json()
    assert r.status_code == 200 and len(stores) == 3
    assert stores[0]["store"]["profile_id"] == str(store_c.id)  # posts where alice is into
    assert stores[0]["reason"]["code"] == "posts_in_community"
    assert stores[0]["reason"]["params"]["community"] == "Fashion"

    await api.put(f"/api/v1/stores/{store_c.id}/follow", headers=alice_h)
    r = await api.get("/api/v1/suggestions/stores", headers=alice_h)
    assert str(store_c.id) not in {s["store"]["profile_id"] for s in r.json()}
    r = await api.get("/api/v1/suggestions/stores", headers=people["bob"][0])
    assert str(store_b.id) not in {s["store"]["profile_id"] for s in r.json()}  # own store
    r = await api.get("/api/v1/suggestions/stores")
    assert len(r.json()) == 3


# ---------- search ----------


async def test_search(api, session, people, verified_stores):
    (alice_h, alice), (_, bob) = people["alice"], people["bob"]
    fashion = await community(session, "fashion", "Fashion", description="Clothes and shoes")
    await community(session, "tech", "Tech talk", description="Phones")
    store = await verified_stores.add(bob)
    await list_card(session, store, bob)
    await post(session, fashion, alice, "Nike Air Max 42", body="Is this price normal?", score=5)
    await post(session, fashion, alice, "Robe de soirée", body="Livraison à Sfax en 48h")
    await post(session, fashion, alice, "سؤال على الحذاء", body="وصلني حذاء مختلف")
    await post(session, fashion, alice, "hidden nike", status="hidden")
    await session.commit()

    async def search(**params):
        r = await api.get("/api/v1/search", params=params, headers=alice_h)
        assert r.status_code == 200, r.text
        return r.json()

    body = await search(q="nike")
    assert body["hint"] is None
    assert titles(body["posts"]["items"]) == ["Nike Air Max 42"]
    assert body["communities"]["items"] == [] and body["stores"]["items"] == []
    assert titles((await search(q="liv sfax", type="posts"))["posts"]["items"]) == [
        "Robe de soirée"
    ]
    assert titles((await search(q="الحذاء", type="posts"))["posts"]["items"]) == ["سؤال على الحذاء"]
    assert (await search(q="shoes", type="communities"))["communities"]["items"][0][
        "slug"
    ] == "fashion"
    assert (await search(q="nike", type="posts"))["communities"] is None
    stores = (await search(q=store.current_handle[:6], type="stores"))["stores"]["items"]
    assert [s["profile_id"] for s in stores] == [str(store.id)]
    assert (await search(q="nike", type="posts", community="tech"))["posts"]["items"] == []

    phone = await search(q="22 123 456")
    assert phone["hint"] == "lookup_phone"
    assert phone["posts"]["items"] == [] and phone["stores"]["items"] == []
    link = await search(q=store.url)
    assert link["hint"] == "lookup_store"
    assert [s["profile_id"] for s in link["stores"]["items"]] == [str(store.id)]

    r = await api.get("/api/v1/search", params={"q": "a"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "query_too_short"
    r = await api.get("/api/v1/search", params={"q": "nike", "cursor": "abc"})
    assert r.status_code == 422


async def test_search_pagination_by_section(api, session, people):
    _, alice = people["alice"]
    c = await community(session, "fashion")
    for i in range(3):
        await post(session, c, alice, f"dress {i}", score=i)
    await session.commit()
    got, cursor = [], None
    for _ in range(5):
        params = {"q": "dress", "type": "posts", "limit": 1}
        if cursor:
            params["cursor"] = cursor
        section = (await api.get("/api/v1/search", params=params)).json()["posts"]
        got += titles(section["items"])
        cursor = section["next_cursor"]
        if not cursor:
            break
    assert got == ["dress 2", "dress 1", "dress 0"]
