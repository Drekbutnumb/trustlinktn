"""Community API contract: OpenAPI (names, summaries, who may call, errors), no N+1
queries on the feed / post / comment paths, and never a phone number in a response."""

import re
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.routing import APIRoute
from sqlalchemy import event, update

from app.models.commerce import TrustCard
from app.models.community import Comment, Community, Media, Post, Reaction
from app.models.identity import Profile
from app.models.system import Setting
from app.models.users import User
from app.services.community.ranking import hot_score
from app.services.settings import drop_settings_cache

API = "/api/v1"
# Every route says who may call it first (the typed client shows it as the doc).
WHO = re.compile(r"^(Public|Signed-in|Admin only|Moderator or admin|The author|The uploader)")


def community_routes() -> list[APIRoute]:
    from app.api.v1 import community, community_feed, community_moderation

    return [
        r
        for module in (community, community_feed, community_moderation)
        for r in module.router.routes
        if isinstance(r, APIRoute)
    ]


# ---------- OpenAPI ----------


def test_openapi_names_summaries_and_errors():
    from app.main import app

    spec = app.openapi()
    routes = community_routes()
    assert len(routes) >= 50
    ops = {}
    for route in routes:
        method = next(iter(route.methods)).lower()
        op = spec["paths"][route.path][method]
        ops[op["operationId"]] = op
        auto = route.name.replace("_", " ").title()
        assert route.summary and route.summary != auto, f"{route.name}: explicit summary"
        assert WHO.match(route.description or ""), f"{route.name}: who can call it"
        if route.status_code != 204:
            assert route.response_model is not None, f"{route.name}: response_model"
    assert len(ops) == len(routes)  # unique operation ids
    for name in (
        "listCommunities",
        "getCommunity",
        "createPost",
        "getPost",
        "listPostComments",
        "createComment",
        "reactToPost",
        "removePostReaction",
        "reactToComment",
        "createMediaUpload",
        "completeMediaUpload",
        "listFeed",
        "markNotInterested",
        "explainFeedPost",
        "listSuggestedCommunities",
        "listStoreDirectory",
        "getStorePage",
        "followStore",
        "searchCommunity",
        "listMySavedPosts",
        "reportContent",
        "checkContentText",
        "listContentQueue",
        "decideContent",
        "getCommunityReference",
    ):
        assert name in ops, name
    # The text rules' errors are documented where text is published.
    for name in ("createPost", "editPost", "createComment", "editComment"):
        text = ops[name]["description"]
        assert "phone_number_not_allowed" in text and "accusation_not_allowed" in text
    assert "file_claim" in ops["createPost"]["description"]
    # One schema per model name (no module-prefixed duplicates like ReasonOut).
    schemas = spec["components"]["schemas"]
    assert not [n for n in schemas if n.startswith("app__")]
    assert {"FeedReasonOut", "ReportReasonOut"} <= set(schemas)
    assert "POST /api/v1/lookup/store" in schemas["MentionOut"]["description"]


# ---------- helpers ----------


@pytest.fixture(autouse=True)
async def relaxed_limits(session):
    for key, value in {
        "community_posts_per_hour": 1000,
        "community_posts_per_day": 1000,
        "community_comments_per_hour": 1000,
        "community_comments_per_day": 1000,
        "community_reactions_per_hour": 1000,
        "community_reactions_per_day": 1000,
        "community_new_account_limit_factor": 1.0,
    }.items():
        session.add(Setting(key=key, value=value))
    await session.commit()


async def member(signup, session, phone: str, role: str | None = None):
    headers, uid = await signup(phone)
    values: dict = {"created_at": datetime.now(UTC) - timedelta(days=30)}
    if role:
        values["role_code"] = role
    await session.execute(update(User).where(User.id == uuid.UUID(uid)).values(**values))
    await session.commit()
    return headers, uuid.UUID(uid)


@contextmanager
def count_queries(engine):
    statements: list[str] = []

    def before(conn, cursor, statement, params, context, executemany):
        statements.append(statement)

    event.listen(engine.sync_engine, "before_cursor_execute", before)
    try:
        yield statements
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", before)


async def queries_for(api, session, engine, url: str, headers, **params) -> tuple[int, dict]:
    """SQL statements one request runs, from a cold session (nothing cached)."""
    session.expunge_all()
    drop_settings_cache(session)  # a request has its own session in production
    with count_queries(engine) as statements:
        r = await api.get(url, params=params, headers=headers)
    assert r.status_code == 200, r.text
    return len(statements), r.json()


OWNERS: dict[uuid.UUID, uuid.UUID] = {}  # store profile id -> owner user id


def media_for(uploader: uuid.UUID, **target) -> list[Media]:
    rows = []
    for position in range(2):
        mid = uuid.uuid4()
        rows.append(
            Media(
                id=mid,
                uploader_user_id=uploader,
                position=position,
                storage_key=f"media/{mid}.jpg",
                thumb_key=f"media/thumbs/{mid}.jpg",
                mime="image/jpeg",
                size_bytes=1000,
                width=640,
                height=480,
                status="ready",
                **target,
            )
        )
    return rows


async def add_posts(session, c: Community, authors, stores, viewer: uuid.UUID, n: int):
    """n posts: every other one posted as a verified store, each with pictures, a store
    mention, and the viewer's reactions."""
    now = datetime.now(UTC)
    for i in range(n):
        author = authors[i % len(authors)]
        store: Profile | None = stores[i % len(stores)] if i % 2 else None
        created = now - timedelta(minutes=len(authors) * 10 + i)
        mention = stores[(i + 1) % len(stores)]
        p = Post(
            community_id=c.id,
            author_user_id=OWNERS[store.id] if store else author,
            store_profile_id=store.id if store else None,
            kind="store_post" if store else "discussion",
            price=10 if store else None,
            title=f"Post {i}",
            body="Nice shoes, anyone bought here?",
            mentions=[
                {
                    "profile_id": str(mention.id),
                    "platform": mention.platform_code,
                    "handle": mention.current_handle,
                    "url": mention.url,
                }
            ],
            created_at=created,
            last_activity_at=created,
            hot_score=hot_score(0, created),
        )
        session.add(p)
        await session.flush()
        session.add_all(media_for(p.author_user_id, post_id=p.id))
        for kind in ("upvote", "save"):
            session.add(Reaction(user_id=viewer, target_type="post", target_id=p.id, kind=kind))
    await session.commit()


async def add_thread(session, post: Post, authors, stores, viewer: uuid.UUID, roots: int):
    """roots top-level comments, each with a reply (as a store) and a reply to that."""
    for i in range(roots):
        root = Comment(post_id=post.id, depth=0, author_user_id=authors[i % len(authors)], body="Q")
        session.add(root)
        await session.flush()
        store = stores[i % len(stores)]
        reply = Comment(
            post_id=post.id,
            parent_id=root.id,
            depth=1,
            author_user_id=OWNERS[store.id],
            store_profile_id=store.id,
            body="A",
        )
        session.add(reply)
        await session.flush()
        deeper = Comment(
            post_id=post.id,
            parent_id=reply.id,
            depth=2,
            author_user_id=authors[(i + 1) % len(authors)],
            body="Thanks",
        )
        session.add(deeper)
        await session.flush()
        root.reply_count, reply.reply_count = 1, 1
        post.comment_count += 3
        session.add_all(media_for(root.author_user_id, comment_id=root.id))
        for c in (root, reply, deeper):
            session.add(
                Reaction(user_id=viewer, target_type="comment", target_id=c.id, kind="upvote")
            )
    await session.commit()


# ---------- no N+1 ----------


async def test_feed_post_and_comment_queries_do_not_grow_with_the_page(
    api, session, engine, signup, verified_stores
):
    viewer_h, viewer = await member(signup, session, "22700001")
    authors = [(await member(signup, session, f"2270001{i}"))[1] for i in range(6)]
    stores = []
    for owner in authors[:4]:
        store = await verified_stores.add(owner)
        OWNERS[store.id] = owner
        stores.append(store)
    c = Community(slug="nplus", name="N plus")
    session.add(c)
    await session.commit()

    # Small page: 2 authors, 2 stores; big page: 6 authors, 4 stores, 6x the posts.
    await add_posts(session, c, authors[:2], stores[:2], viewer, 2)
    small = {}
    for tab in ("latest", "for_you", "hot"):
        small[tab], body = await queries_for(
            api, session, engine, f"{API}/feed", viewer_h, tab=tab, limit=50
        )
        assert len(body["items"]) == 2
        assert small[tab] > 5  # the counter sees the queries
    await add_posts(session, c, authors, stores, viewer, 10)
    for tab in ("latest", "for_you", "hot"):
        n, body = await queries_for(
            api, session, engine, f"{API}/feed", viewer_h, tab=tab, limit=50
        )
        assert len(body["items"]) == 12
        assert n == small[tab], f"feed {tab}: {small[tab]} queries for 2 posts, {n} for 12"
    card = body["items"][0]
    assert card["media_count"] == 2 and card["mentions"] and card["viewer"]["saved"]

    # Saved posts and my posts: same presenter, same fixed number of queries.
    n_saved, body = await queries_for(api, session, engine, f"{API}/me/saved", viewer_h, limit=2)
    n_saved_big, body = await queries_for(
        api, session, engine, f"{API}/me/saved", viewer_h, limit=12
    )
    assert n_saved == n_saved_big and len(body["items"]) == 12

    # Comment tree: 1 thread vs 6 threads (3 levels, stores and members, pictures).
    posts = [(await session.get(Post, uuid.UUID(i["id"]))) for i in body["items"][:2]]
    await add_thread(session, posts[0], authors[:2], stores[:2], viewer, 1)
    await add_thread(session, posts[1], authors, stores, viewer, 6)
    n_one, one = await queries_for(
        api, session, engine, f"{API}/posts/{posts[0].id}/comments", viewer_h
    )
    n_six, six = await queries_for(
        api, session, engine, f"{API}/posts/{posts[1].id}/comments", viewer_h
    )
    assert len(one["items"]) == 1 and len(six["items"]) == 6
    assert six["items"][0]["replies"][0]["replies"], "nested three levels"
    assert n_one == n_six, f"comment tree: {n_one} queries for 1 thread, {n_six} for 6"


# ---------- never a phone number ----------

OWNER, MEMBER, MOD = "22700101", "22700102", "22700103"


def phone_forms(local: str) -> list[str]:
    return [local, f"216{local}", f"{local[:2]} {local[2:5]} {local[5:]}"]


def no_phone_keys(value, path="") -> None:
    if isinstance(value, dict):
        for key, inner in value.items():
            # The one exception: the number a verified store chose to publish (user
            # decision 2026-09-30). Personal numbers never appear (checked by value below).
            if key == "business_phone":
                assert inner is None or isinstance(inner, str), f"key {path}.{key}"
                continue
            assert "phone" not in key.lower(), f"key {path}.{key}"
            no_phone_keys(inner, f"{path}.{key}")
    elif isinstance(value, list):
        for i, inner in enumerate(value):
            no_phone_keys(inner, f"{path}[{i}]")


async def test_no_phone_number_in_any_community_response(api, session, signup, verified_stores):
    owner_h, owner = await member(signup, session, OWNER)
    member_h, _ = await member(signup, session, MEMBER)
    mod_h, _ = await member(signup, session, MOD, role="moderator")
    store = await verified_stores.add(owner)
    session.add(TrustCard(slug=uuid.uuid4().hex[:10], profile_id=store.id, owner_user_id=owner))
    session.add(Community(slug="phones", name="Phones"))
    await session.commit()

    r = await api.post(
        f"{API}/posts",
        json={
            "community": "phones",
            "kind": "store_post",
            "title": "Sneakers 42",
            "body": "New, with the box.",
            "price": "120",
            "store_profile_id": str(store.id),
        },
        headers=owner_h,
    )
    assert r.status_code == 201, r.text
    store_post = r.json()
    r = await api.post(
        f"{API}/posts",
        json={"community": "phones", "kind": "question", "title": "Is this shop ok?",
              "body": f"Did anyone order from {store.url} ?"},
        headers=member_h,
    )  # fmt: skip
    assert r.status_code == 201, r.text
    question = r.json()
    r = await api.post(
        f"{API}/posts/{question['id']}/comments", json={"body": "Yes, twice."}, headers=owner_h
    )
    assert r.status_code == 201, r.text
    answer = r.json()
    r = await api.post(
        f"{API}/posts/{question['id']}/comments",
        json={"body": "We ship in 48 h.", "parent_id": answer["id"],
              "store_profile_id": str(store.id)},
        headers=owner_h,
    )  # fmt: skip
    assert r.status_code == 201, r.text
    for url in (
        f"{API}/posts/{store_post['id']}/reactions/save",
        f"{API}/comments/{answer['id']}/reactions/upvote",
        f"{API}/stores/{store.id}/follow",
        f"{API}/communities/phones/follow",
    ):
        r = await api.put(url, headers=member_h)
        assert r.status_code == 200, r.text
    r = await api.post(
        f"{API}/content-reports",
        json={"target_type": "post", "target_id": store_post["id"], "reason": "spam"},
        headers=member_h,
    )
    assert r.status_code == 201, r.text

    # Refused texts don't echo the number back.
    r = await api.post(
        f"{API}/posts",
        json={"community": "phones", "title": "Call me", "body": f"call {OWNER} now"},
        headers=member_h,
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "phone_number_not_allowed"
    assert OWNER not in r.text and r.json()["error"]["suggest"] == "remove_phone"
    r = await api.post(f"{API}/content-check", json={"text": f"tel {MEMBER}"}, headers=member_h)
    assert r.status_code == 200 and r.json()["allowed"] is False and MEMBER not in r.text
    # A number typed in search is never searched (hint: use the phone lookup).
    r = await api.get(f"{API}/search", params={"q": OWNER}, headers=member_h)
    body = r.json()
    assert body["hint"] == "lookup_phone"
    assert not (body["posts"]["items"] or body["communities"]["items"] or body["stores"]["items"])

    pid, qid, sid = question["id"], answer["id"], store.id
    reads = [
        (None, f"{API}/feed", {"tab": "latest"}),
        (member_h, f"{API}/feed", {"tab": "for_you"}),
        (member_h, f"{API}/feed", {"tab": "following"}),
        (None, f"{API}/feed", {"tab": "unanswered"}),
        (None, f"{API}/posts/{pid}", {}),
        (member_h, f"{API}/posts/{store_post['id']}", {}),
        (None, f"{API}/posts/{pid}/comments", {}),
        (None, f"{API}/comments/{qid}", {}),
        (None, f"{API}/communities", {}),
        (member_h, f"{API}/me/communities", {}),
        (member_h, f"{API}/me/posts", {}),
        (owner_h, f"{API}/me/comments", {}),
        (member_h, f"{API}/me/saved", {}),
        (member_h, f"{API}/me/following/stores", {}),
        (None, f"{API}/search", {"q": "sneakers"}),
        (None, f"{API}/search", {"q": "shop"}),
        (None, f"{API}/directory/stores", {}),
        (None, f"{API}/suggestions/stores", {}),
        (member_h, f"{API}/suggestions/communities", {}),
        (None, f"{API}/stores/{sid}/page", {}),
        (None, f"{API}/stores/{sid}/posts", {}),
        (member_h, f"{API}/feed/explain/{pid}", {}),
        (mod_h, f"{API}/moderation/content", {}),
        (mod_h, f"{API}/moderation/content/post/{store_post['id']}", {}),
        (member_h, f"{API}/me/posting-limits", {}),
    ]
    forbidden = [f for phone in (OWNER, MEMBER, MOD) for f in phone_forms(phone)]
    for headers, url, params in reads:
        r = await api.get(url, params=params, headers=headers or {})
        assert r.status_code == 200, (url, r.text)
        for form in forbidden:
            assert form not in r.text, (url, form)
        no_phone_keys(r.json(), url)
    # The store answered as the store: its owner never shows.
    r = await api.get(f"{API}/comments/{qid}")
    [reply] = r.json()["replies"]
    assert reply["author"]["kind"] == "store" and reply["author"]["user_id"] is None
