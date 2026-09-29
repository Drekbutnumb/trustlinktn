"""Community core: communities, posts, comments, media, reactions, ranking, presenter."""

import hashlib
import io
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from PIL import Image as PILImage
from sqlalchemy import func, select, update

from app.core.errors import ValidationFailedError
from app.models.community import Comment, Community, Media, Post, Reaction
from app.models.images import Image, Notification
from app.models.system import AuditLog, OutboxJob, Setting
from app.models.users import User
from app.services import imaging
from app.services.community.present import decode_cursor, encode_cursor
from app.services.community.ranking import hot_score, interaction_score
from app.services.community.reactions import recount
from app.storage import create_s3_client
from tests.images import make_image

API = "/api/v1"
PHONES = iter(f"2{n:07d}" for n in range(3100000, 3200000))


@pytest.fixture(autouse=True)
async def relaxed_limits(session):
    """Posting limits of the safety module out of the way (tested there)."""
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


@pytest.fixture
def member(api, sms, session):
    """member(age_days=10, role=None, device=None) -> (headers, user_id)."""

    async def _member(age_days: int = 10, role: str | None = None, device: str | None = None):
        phone = next(PHONES)
        r = await api.post(f"{API}/auth/otp/request", json={"phone": phone})
        assert r.status_code == 202, r.text
        body = {"phone": phone, "code": sms.last_code()}
        if device:
            body["device_key"] = device
        r = await api.post(f"{API}/auth/otp/verify", json=body)
        assert r.status_code == 200, r.text
        data = r.json()
        values = {"created_at": datetime.now(UTC) - timedelta(days=age_days)}
        if role:
            values["role_code"] = role
        await session.execute(
            update(User).where(User.id == uuid.UUID(data["user_id"])).values(**values)
        )
        await session.commit()
        return {"Authorization": f"Bearer {data['access_token']}"}, data["user_id"]

    return _member


@pytest.fixture
async def community(api, member):
    admin, _ = await member(role="admin")
    r = await api.post(
        f"{API}/communities",
        json={"slug": "fashion", "name": "Fashion", "description": "Clothes", "icon": "shirt"},
        headers=admin,
    )
    assert r.status_code == 201, r.text
    return r.json()


async def new_post(api, headers, **extra):
    body = {"community": "fashion", "title": "Where to buy sneakers?", "body": "Any tips?"}
    body.update(extra)
    r = await api.post(f"{API}/posts", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def comment(api, headers, post_id, body="I bought mine in Tunis.", **extra):
    r = await api.post(
        f"{API}/posts/{post_id}/comments", json={"body": body, **extra}, headers=headers
    )
    assert r.status_code == 201, r.text
    return r.json()


async def upload_media(api, headers, data: bytes, mime="image/jpeg"):
    r = await api.post(
        f"{API}/media/uploads", json={"mime": mime, "size_bytes": len(data)}, headers=headers
    )
    assert r.status_code == 201, r.text
    ticket = r.json()
    assert ticket["media"]["status"] == "pending_upload" and ticket["media"]["url"] is None
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    return await api.post(f"{API}/media/{ticket['media']['id']}/complete", headers=headers)


async def kinds_of(session, user_id) -> list[str]:
    rows = await session.scalars(
        select(Notification.kind)
        .where(Notification.user_id == uuid.UUID(user_id))
        .order_by(Notification.created_at)
    )
    return list(rows)


# ---------- pure helpers ----------


def test_ranking_scores():
    weights = {"upvote": 1.0, "helpful": 4.0, "comment": 2.0, "view": 0.1}
    assert interaction_score({"upvote": 3, "helpful": 1, "comment": 2, "view": 10}, weights) == 12
    assert interaction_score({"unknown": 50}, weights) == 0
    now = datetime.now(UTC)
    # More interactions rank higher; with equal score the newer post ranks higher;
    # one half-life of age is worth doubling (1 + score).
    assert hot_score(10, now) > hot_score(5, now)
    assert hot_score(5, now) > hot_score(5, now - timedelta(hours=1))
    assert hot_score(3, now - timedelta(hours=12)) == pytest.approx(hot_score(1, now), abs=1e-5)


def test_cursor_roundtrip():
    stamp, ident = datetime.now(UTC), uuid.uuid4()
    cursor = encode_cursor([12.5, stamp, ident])
    assert decode_cursor(cursor, 3) == [12.5, stamp, ident]
    assert decode_cursor(None, 3) is None
    for bad in ("not-a-cursor!!", encode_cursor([1, 2])):
        with pytest.raises(ValidationFailedError):
            decode_cursor(bad, 3)


# ---------- communities ----------


async def test_communities_admin_follow_and_public_read(api, member, session):
    user, _ = await member()
    admin, admin_id = await member(role="admin")
    r = await api.post(f"{API}/communities", json={"slug": "tech", "name": "Tech"}, headers=user)
    assert r.status_code == 403
    r = await api.post(f"{API}/communities", json={"slug": "Tech!", "name": "T"}, headers=admin)
    assert r.status_code == 422
    r = await api.post(f"{API}/communities", json={"slug": "tech", "name": "Tech"}, headers=admin)
    assert r.status_code == 201, r.text
    r = await api.post(f"{API}/communities", json={"slug": "tech", "name": "Tech"}, headers=admin)
    assert r.status_code == 409 and r.json()["error"]["code"] == "slug_taken"

    # Public read, no sign-in.
    r = await api.get(f"{API}/communities")
    assert r.status_code == 200
    [tech] = r.json()
    assert tech["member_count"] == 0 and tech["viewer"] == {"following": False}

    for _ in range(2):  # idempotent
        r = await api.put(f"{API}/communities/tech/follow", headers=user)
        assert r.status_code == 200, r.text
    assert r.json()["member_count"] == 1 and r.json()["viewer"]["following"] is True
    r = await api.get(f"{API}/me/communities", headers=user)
    assert [c["slug"] for c in r.json()] == ["tech"]
    r = await api.delete(f"{API}/communities/tech/follow", headers=user)
    assert r.json()["member_count"] == 0 and r.json()["viewer"]["following"] is False

    r = await api.patch(
        f"{API}/communities/tech", json={"description": "Phones, laptops"}, headers=admin
    )
    assert r.json()["description"] == "Phones, laptops"
    r = await api.put(f"{API}/communities/tech/archived", json={"reason": "merged"}, headers=admin)
    assert r.json()["archived"] is True
    assert (await api.get(f"{API}/communities")).json() == []
    r = await api.post(
        f"{API}/posts", json={"community": "tech", "title": "Hello there"}, headers=user
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "community_archived"
    r = await api.put(f"{API}/communities/tech/follow", headers=user)
    assert r.status_code == 409
    r = await api.delete(f"{API}/communities/tech/archived", headers=admin)
    assert r.json()["archived"] is False

    actions = set(
        await session.scalars(
            select(AuditLog.action).where(AuditLog.actor_id == uuid.UUID(admin_id))
        )
    )
    assert actions == {
        "community.created",
        "community.updated",
        "community.archived",
        "community.unarchived",
    }


async def test_reference(api):
    r = await api.get(f"{API}/community/reference")
    assert r.status_code == 200
    body = r.json()
    assert {k["code"] for k in body["post_kinds"]} >= {"discussion", "question", "store_post"}
    targets = {k["code"]: k["targets"] for k in body["reaction_kinds"]}
    assert targets["upvote"] == ["post", "comment"] and targets["helpful"] == ["comment"]
    assert body["limits"]["max_depth"] == 8


# ---------- posts ----------


async def test_post_lifecycle(api, member, session, community):
    author, author_id = await member()
    reader, _ = await member()
    post = await new_post(api, author)
    assert post["author"]["kind"] == "user"
    assert post["author"]["display_name"].startswith("Member ")
    assert post["author"]["user_id"] == author_id and post["author"]["store"] is None
    assert post["viewer"]["is_author"] is True and post["status"] == "visible"
    assert post["community"]["slug"] == "fashion" and post["language"] == "en"
    assert post["counts"] == {
        "comments": 0,
        "upvotes": 0,
        "helpful": 0,
        "saves": 0,
        "shares": 0,
        "views": 0,
    }
    c = await session.scalar(select(Community).where(Community.slug == "fashion"))
    await session.refresh(c)
    assert c.post_count == 1
    jobs = await session.scalars(
        select(OutboxJob.payload).where(OutboxJob.job_type == "community.post_created")
    )
    assert list(jobs) == [{"post_id": post["id"]}]

    # Public read; one view per signed-in reader (not the author).
    r = await api.get(f"{API}/posts/{post['id']}")
    assert r.status_code == 200 and r.json()["viewer"]["is_author"] is False
    for _ in range(2):
        r = await api.get(f"{API}/posts/{post['id']}", headers=reader)
    await api.get(f"{API}/posts/{post['id']}", headers=author)
    assert r.json()["counts"]["views"] == 1
    assert r.json()["body"] == "Any tips?"

    r = await api.patch(f"{API}/posts/{post['id']}", json={"title": "Hacked"}, headers=reader)
    assert r.status_code == 404
    r = await api.patch(
        f"{API}/posts/{post['id']}", json={"title": "Where to buy Nike sneakers?"}, headers=author
    )
    assert r.status_code == 200 and r.json()["edited_at"] is not None
    edited = await session.scalars(
        select(OutboxJob.payload).where(OutboxJob.job_type == "community.post_edited")
    )
    assert list(edited) == [{"post_id": post["id"]}]

    # Text rules (filters): no phone numbers, facts not labels.
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Careful", "body": "call 22 123 456"},
        headers=author,
    )
    assert r.status_code == 422, r.text
    err = r.json()["error"]
    assert err["code"] == "phone_number_not_allowed" and "suggest" in err

    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Selling", "price": "10"},
        headers=author,
    )
    assert r.json()["error"]["code"] == "price_not_allowed"
    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "kind": "store_post", "title": "New shoes"},
        headers=author,
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "store_required"

    r = await api.delete(f"{API}/posts/{post['id']}", headers=author)
    assert r.status_code == 204
    assert (await api.get(f"{API}/posts/{post['id']}")).status_code == 404
    r = await api.get(f"{API}/posts/{post['id']}", headers=author)
    assert r.status_code == 200 and r.json()["status"] == "removed"
    await session.refresh(c)
    assert c.post_count == 0
    r = await api.get(f"{API}/me/posts", headers=author)
    assert r.json() == {"items": [], "next_cursor": None}


async def test_my_posts_pagination(api, member, community):
    author, _ = await member()
    ids = [(await new_post(api, author, title=f"Post number {i}"))["id"] for i in range(5)]
    seen, cursor = [], None
    while True:
        r = await api.get(
            f"{API}/me/posts",
            params={"limit": 2, **({"cursor": cursor} if cursor else {})},
            headers=author,
        )
        assert r.status_code == 200, r.text
        page = r.json()
        seen += [p["id"] for p in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == ids[::-1]
    r = await api.get(f"{API}/me/posts", params={"cursor": "garbage"}, headers=author)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_cursor"


async def test_store_post_shows_the_store(api, member, session, community, verified_stores):
    owner, owner_id = await member()
    other, _ = await member()
    store = await verified_stores.add(uuid.UUID(owner_id))
    post = await new_post(
        api,
        owner,
        kind="store_post",
        title="Nike Air 42, new",
        price="189.5",
        store_profile_id=str(store.id),
    )
    author = post["author"]
    assert author["kind"] == "store" and author["user_id"] is None
    assert author["store"]["profile_id"] == str(store.id) and author["store"]["verified"]
    assert author["badges"] == ["verified_store"]
    assert author["display_name"] == f"@{store.current_handle}"
    assert post["price"] == "189.500"

    mine = await new_post(api, owner, title="A question for everyone")
    assert mine["author"]["kind"] == "user" and "verified_seller" in mine["author"]["badges"]

    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Fake", "store_profile_id": str(store.id)},
        headers=other,
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "not_your_store"

    # Mentions of a verified store become fact cards.
    talk = await new_post(api, other, title="Bought from them", body=f"Order from {store.url} ok")
    [mention] = talk["mentions"]
    assert mention["profile_id"] == str(store.id) and mention["verified"] is True


# ---------- comments ----------


async def test_comment_tree_notifications_and_accepted_answer(api, member, session, community):
    a, a_id = await member()
    b, b_id = await member()
    c, c_id = await member()
    question = await new_post(api, a, kind="question", title="Is this store reliable?")
    pid = question["id"]
    cb = await comment(api, b, pid, "I ordered twice, both arrived.")
    cc = await comment(api, c, pid, "Same for me", parent_id=cb["id"])
    ca = await comment(api, a, pid, "Thanks!", parent_id=cc["id"])
    assert (cb["depth"], cc["depth"], ca["depth"]) == (0, 1, 2)

    r = await api.get(f"{API}/posts/{pid}/comments")
    assert r.status_code == 200, r.text
    [root] = r.json()["items"]
    assert root["id"] == cb["id"] and root["counts"]["replies"] == 1
    assert root["replies"][0]["id"] == cc["id"]
    assert root["replies"][0]["replies"][0]["id"] == ca["id"]
    assert root["author"]["display_name"].startswith("Member ")
    r = await api.get(f"{API}/posts/{pid}")
    assert r.json()["counts"]["comments"] == 3

    assert await kinds_of(session, a_id) == ["community.comment", "community.comment"]
    assert await kinds_of(session, b_id) == ["community.reply"]
    assert await kinds_of(session, c_id) == ["community.reply"]
    assert (
        await session.scalar(
            select(func.count()).where(OutboxJob.job_type == "community.comment_created")
        )
        == 3
    )

    # Accepted answer: only the author, not their own comment; the commenter is told.
    r = await api.put(
        f"{API}/posts/{pid}/accepted-answer", json={"comment_id": cb["id"]}, headers=b
    )
    assert r.status_code == 403
    r = await api.put(
        f"{API}/posts/{pid}/accepted-answer", json={"comment_id": ca["id"]}, headers=a
    )
    assert r.json()["error"]["code"] == "own_answer"
    later = await comment(api, c, pid, "Another top-level answer")
    r = await api.put(
        f"{API}/posts/{pid}/accepted-answer", json={"comment_id": cb["id"]}, headers=a
    )
    assert r.status_code == 200, r.text
    assert r.json()["has_accepted_answer"] and r.json()["accepted_comment"]["id"] == cb["id"]
    assert (await kinds_of(session, b_id))[-1] == "community.answer_accepted"
    r = await api.get(f"{API}/posts/{pid}/comments", params={"sort": "new"})
    assert [x["id"] for x in r.json()["items"]] == [later["id"], cb["id"]]
    r = await api.get(f"{API}/posts/{pid}/comments")  # best: accepted pinned first
    assert r.json()["items"][0]["id"] == cb["id"] and r.json()["items"][0]["is_accepted"]

    discussion = await new_post(api, a, title="Just talking here")
    d_comment = await comment(api, b, discussion["id"])
    r = await api.put(
        f"{API}/posts/{discussion['id']}/accepted-answer",
        json={"comment_id": d_comment["id"]},
        headers=a,
    )
    assert r.json()["error"]["code"] == "not_a_question"

    # Deleting a comment keeps its replies under a placeholder.
    r = await api.delete(f"{API}/comments/{cb['id']}", headers=b)
    assert r.status_code == 204
    r = await api.get(f"{API}/posts/{pid}/comments")
    items = {x["id"]: x for x in r.json()["items"]}
    placeholder = items[cb["id"]]
    assert placeholder["author"] is None and placeholder["body"] == ""
    assert placeholder["status"] == "removed" and placeholder["replies"][0]["id"] == cc["id"]
    r = await api.get(f"{API}/posts/{pid}")
    assert r.json()["counts"]["comments"] == 3 and r.json()["accepted_comment_id"] is None

    r = await api.patch(f"{API}/comments/{cc['id']}", json={"body": "Same, twice"}, headers=c)
    assert r.json()["body"] == "Same, twice" and r.json()["edited_at"] is not None
    r = await api.get(f"{API}/comments/{cc['id']}")
    assert r.json()["replies"][0]["id"] == ca["id"]
    r = await api.get(f"{API}/me/comments", headers=c)
    assert {x["post"]["id"] for x in r.json()["items"]} == {pid}


async def test_depth_limit_and_top_level_paging(api, member, community):
    a, _ = await member()
    post = await new_post(api, a)
    parent = None
    for _ in range(9):  # depths 0..8
        parent = await comment(
            api, a, post["id"], "deeper", **({"parent_id": parent["id"]} if parent else {})
        )
    assert parent["depth"] == 8
    r = await api.post(
        f"{API}/posts/{post['id']}/comments",
        json={"body": "too deep", "parent_id": parent["id"]},
        headers=a,
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "thread_too_deep"

    for i in range(4):
        await comment(api, a, post["id"], f"top {i}")
    seen, cursor = [], None
    while True:
        params = {"limit": 2, "sort": "old", **({"cursor": cursor} if cursor else {})}
        page = (await api.get(f"{API}/posts/{post['id']}/comments", params=params)).json()
        seen += [x["id"] for x in page["items"]]
        cursor = page["next_cursor"]
        if not cursor:
            break
    assert len(seen) == len(set(seen)) == 5


# ---------- reactions ----------


async def test_reactions_count_only_fair_votes(api, member, session, community):
    author, _ = await member()
    voter, _ = await member(device="device-key-aaaaaaaaaa")
    same_device, _ = await member(device="device-key-aaaaaaaaaa")
    newbie, _ = await member(age_days=0)
    other, other_id = await member(device="device-key-bbbbbbbbbb")
    post = await new_post(api, author)
    url = f"{API}/posts/{post['id']}/reactions/upvote"
    before = await session.scalar(select(Post.hot_score).where(Post.id == uuid.UUID(post["id"])))

    for _ in range(2):  # idempotent
        r = await api.put(url, headers=voter)
        assert r.status_code == 200, r.text
    assert r.json()["counted"] is True and r.json()["counts"]["upvotes"] == 1
    assert r.json()["viewer"]["upvoted"] is True
    after = await session.scalar(select(Post.hot_score).where(Post.id == uuid.UUID(post["id"])))
    assert after > before

    for headers in (author, newbie, same_device):  # own content, new account, same device
        r = await api.put(url, headers=headers)
        assert r.json()["counted"] is False and r.json()["counts"]["upvotes"] == 1
    r = await api.put(url, headers=other)
    assert r.json()["counted"] is True and r.json()["counts"]["upvotes"] == 2
    r = await api.delete(url, headers=voter)
    assert r.json()["counts"]["upvotes"] == 1 and r.json()["viewer"]["upvoted"] is False

    r = await api.put(f"{API}/posts/{post['id']}/reactions/helpful", headers=other)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_reaction"
    c = await comment(api, other, post["id"])
    r = await api.put(f"{API}/comments/{c['id']}/reactions/helpful", headers=voter)
    assert r.json()["counts"]["helpful"] == 1 and r.json()["viewer"]["helpful"] is True

    # Saved posts.
    r = await api.put(f"{API}/posts/{post['id']}/reactions/save", headers=voter)
    assert r.json()["viewer"]["saved"] is True
    r = await api.get(f"{API}/me/saved", headers=voter)
    assert [p["id"] for p in r.json()["items"]] == [post["id"]]
    await api.delete(f"{API}/posts/{post['id']}/reactions/save", headers=voter)
    assert (await api.get(f"{API}/me/saved", headers=voter)).json()["items"] == []

    # The watcher can take votes out of the ranking: recount follows.
    await session.execute(
        update(Reaction)
        .where(Reaction.user_id == uuid.UUID(other_id), Reaction.target_type == "post")
        .values(counted=False)
    )
    assert await recount(session, "post", [uuid.UUID(post["id"])]) == 1
    await session.commit()
    r = await api.get(f"{API}/posts/{post['id']}")
    assert r.json()["counts"]["upvotes"] == 0

    await api.delete(f"{API}/posts/{post['id']}", headers=author)
    assert (await api.put(url, headers=other)).status_code == 404


# ---------- media ----------


async def test_media_upload_strips_metadata(api, member, session, test_bucket, community):
    user, _ = await member()
    other, _ = await member()
    r = await upload_media(api, user, make_image(seed=3, size=(900, 600), exif=True))
    assert r.status_code == 200, r.text
    media = r.json()
    assert media["status"] == "ready" and media["mime"] == "image/jpeg"
    assert media["url"] and media["thumb_url"] and (media["width"], media["height"]) == (900, 600)
    row = await session.get(Media, uuid.UUID(media["id"]))
    s3 = create_s3_client()
    stored = s3.get_object(Bucket=test_bucket, Key=row.storage_key)["Body"].read()
    assert not PILImage.open(io.BytesIO(stored)).getexif()  # no EXIF / GPS left
    thumb = PILImage.open(
        io.BytesIO(s3.get_object(Bucket=test_bucket, Key=row.thumb_key)["Body"].read())
    )
    assert max(thumb.size) == 480

    r = await upload_media(api, user, make_image(seed=4, fmt="PNG"), mime="image/jpeg")
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_file_type"

    r = await api.post(
        f"{API}/posts",
        json={"community": "fashion", "title": "Look at this", "media_ids": [media["id"]]},
        headers=other,
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "media_invalid"
    post = await new_post(api, user, media_ids=[media["id"]])
    assert post["media_count"] == 1 and post["media"][0]["id"] == media["id"]


async def test_store_post_photo_fact(api, member, session, verified_stores, community):
    victim, victim_id = await member()
    copier, copier_id = await member()
    victim_store = await verified_stores.add(uuid.UUID(victim_id))
    copier_store = await verified_stores.add(uuid.UUID(copier_id))
    photo = make_image(seed=11, size=(640, 480))
    # The victim registered this photo as an original (what OriginalsService stores).
    img = imaging.open_image(photo)
    session.add(
        Image(
            source="original",
            status="indexed",
            profile_id=victim_store.id,
            owner_user_id=uuid.UUID(victim_id),
            sha256=hashlib.sha256(photo).digest(),
            phash=imaging.phash64(img),
            width=img.width,
            height=img.height,
        )
    )
    await session.commit()

    media = (await upload_media(api, copier, photo)).json()
    post = await new_post(
        api,
        copier,
        kind="store_post",
        title="Brand new bag",
        price="45",
        media_ids=[media["id"]],
        store_profile_id=str(copier_store.id),
    )
    fact = post["media"][0]["facts"]["registered_original_of"]
    assert fact["handle"] == victim_store.current_handle and fact["match"] == "identical"
    assert fact["first_seen"] == datetime.now(UTC).date().isoformat()
    row = await session.get(Media, uuid.UUID(media["id"]))
    indexed = await session.get(Image, row.image_id)
    assert indexed.source == "store_photo" and indexed.profile_id == copier_store.id
    assert "photo_used_elsewhere" in await kinds_of(session, victim_id)
    jobs = await session.scalars(
        select(OutboxJob.payload).where(OutboxJob.job_type == "community.media_ready")
    )
    assert list(jobs) == [{"media_id": media["id"]}]

    # The owner posting their own registered photo: no fact.
    own = (await upload_media(api, victim, photo)).json()
    mine = await new_post(
        api,
        victim,
        kind="store_post",
        title="Our bag",
        media_ids=[own["id"]],
        store_profile_id=str(victim_store.id),
    )
    assert mine["media"][0]["facts"] is None


async def test_seen_earlier_names_only_public_stores(
    api, member, session, verified_stores, community
):
    """"Seen earlier on" names a store only when it is public on the site (verified or
    posting as a store). A profile we only crawled (looked up, reported) is kept for
    staff: naming it would confirm it is in our records."""
    from app.core.crypto import get_crypto
    from app.models.identity import Profile
    from app.services.community.media import STAFF_SEEN_EARLIER
    from app.services.identity.service import IdentityService

    copier, copier_id = await member()
    shown, shown_id = await member()
    copier_store = await verified_stores.add(uuid.UUID(copier_id))
    public_store = await verified_stores.add(uuid.UUID(shown_id))
    ident, _ = await IdentityService(session, get_crypto()).add(
        "profile", "https://www.instagram.com/crawled_only_shop/"
    )
    crawled = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    hidden_photo, public_photo = make_image(seed=21), make_image(seed=22)
    for profile, photo in ((crawled, hidden_photo), (public_store, public_photo)):
        img = imaging.open_image(photo)
        session.add(
            Image(
                source="store_photo",
                status="indexed",
                profile_id=profile.id,
                sha256=hashlib.sha256(photo).digest(),
                phash=imaging.phash64(img),
                width=img.width,
                height=img.height,
                created_at=datetime.now(UTC) - timedelta(days=3),
            )
        )
    await session.commit()

    async def store_post(photo: bytes) -> dict:
        media = (await upload_media(api, copier, photo)).json()
        return await new_post(
            api,
            copier,
            kind="store_post",
            title="Brand new bag",
            media_ids=[media["id"]],
            store_profile_id=str(copier_store.id),
        )

    post = await store_post(hidden_photo)
    assert post["media"][0]["facts"] is None
    public = (await api.get(f"{API}/posts/{post['id']}")).text
    assert "crawled_only_shop" not in public
    row = await session.get(Media, uuid.UUID(post["media"][0]["id"]))
    assert row.facts[STAFF_SEEN_EARLIER]["profile_id"] == str(crawled.id)

    post = await store_post(public_photo)
    fact = post["media"][0]["facts"]["seen_earlier_on"]
    assert fact["handle"] == public_store.current_handle and fact["match"] == "identical"


async def test_same_store_photo_at_the_same_moment(engine, session, verified_stores, member):
    """Two posts by one store with the same photo at once (two tabs): one index entry,
    no IntegrityError on the second."""
    import asyncio

    from sqlalchemy.ext.asyncio import AsyncSession

    from app.services.community.media import MediaService

    _, owner_id = await member()
    store = await verified_stores.add(uuid.UUID(owner_id))
    m = Media(sha256=hashlib.sha256(b"same photo").digest(), phash=123, width=10, height=10)
    async with AsyncSession(engine) as a, AsyncSession(engine) as b:
        first_id = (await MediaService(a, None, None, None, "b")._store_image(m, store)).id
        second = asyncio.create_task(MediaService(b, None, None, None, "b")._store_image(m, store))
        await asyncio.sleep(0.3)  # b waits on a's uncommitted row
        await a.commit()
        again_id = (await second).id
        await b.commit()
        assert again_id == first_id
    count = await session.scalar(
        select(func.count()).where(Image.profile_id == store.id, Image.source == "store_photo")
    )
    assert count == 1


async def test_comment_counters_survive_status_changes(api, member, session, community):
    """apply_comment_status (used by moderation) keeps counters right both ways."""
    from app.services.community.comments import apply_comment_status

    a, _ = await member()
    b, _ = await member()
    post = await new_post(api, a)
    parent = await comment(api, b, post["id"])
    reply = await comment(api, a, post["id"], "reply", parent_id=parent["id"])
    row = await session.get(Comment, uuid.UUID(reply["id"]))
    assert await apply_comment_status(session, row, "hidden", actor_id=None, reason="spam")
    await session.commit()
    p = await session.get(Post, uuid.UUID(post["id"]), populate_existing=True)
    par = await session.get(Comment, uuid.UUID(parent["id"]), populate_existing=True)
    assert (p.comment_count, par.reply_count) == (1, 0)
    assert await apply_comment_status(session, row, "visible", actor_id=None)
    await session.commit()
    await session.refresh(p)
    await session.refresh(par)
    assert (p.comment_count, par.reply_count) == (2, 1)
