"""Animateurs (COM-2): named by an admin, they pin and hide until a moderator decides."""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select, update

from app.models.community import Comment, Community, ContentReport, Post
from app.models.images import Notification
from app.models.system import AuditLog, Setting
from app.models.users import User
from tests.signup_flow import nickname_for

API = "/api/v1"
ADMIN, MOD, ANIM, ANIM2, AUTHOR, OTHER, THIRD = (
    "22910001",
    "22910002",
    "22910003",
    "22910004",
    "22910005",
    "22910006",
    "22910007",
)


@pytest.fixture(autouse=True)
async def relaxed_limits(session):
    for key, value in {
        "community_posts_per_hour": 1000,
        "community_posts_per_day": 1000,
        "community_comments_per_hour": 1000,
        "community_comments_per_day": 1000,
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


async def set_setting(session, key: str, value):
    session.add(Setting(key=key, value=value))
    await session.commit()


def code(r) -> str:
    return r.json()["error"]["code"]


async def world(api, session, signup):
    """An admin, a moderator, an animateur of #livraison (named through the API), the author of
    the posts, two other members and the community."""
    w = SimpleNamespace()
    w.admin, w.admin_id = await member(signup, session, ADMIN, role="admin")
    w.mod, w.mod_id = await member(signup, session, MOD, role="moderator")
    w.ann, w.ann_id = await member(signup, session, ANIM)
    w.author, w.author_id = await member(signup, session, AUTHOR)
    w.other, w.other_id = await member(signup, session, OTHER)
    w.third, w.third_id = await member(signup, session, THIRD)
    r = await api.post(
        f"{API}/communities", json={"slug": "livraison", "name": "Livraison"}, headers=w.admin
    )
    assert r.status_code == 201, r.text
    w.cid = r.json()["id"]
    w.nick = nickname_for(ANIM)
    r = await api.post(
        f"{API}/admin/communities/{w.cid}/animateurs", json={"nickname": w.nick}, headers=w.admin
    )
    assert r.status_code == 201, r.text
    return w


async def new_post(api, headers, title="Où acheter des baskets ?", community="livraison", **extra):
    r = await api.post(
        f"{API}/posts",
        json={"community": community, "title": title, "body": "Des conseils ?", **extra},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return r.json()


async def new_comment(api, headers, post_id, body="Chez moi, ça a marché.", **extra):
    r = await api.post(
        f"{API}/posts/{post_id}/comments", json={"body": body, **extra}, headers=headers
    )
    assert r.status_code == 201, r.text
    return r.json()


async def feed_ids(api, headers=None, **params) -> list[str]:
    params = {"community": "livraison", "tab": "latest", "limit": 50, **params}
    params = {k: v for k, v in params.items() if v is not None}
    r = await api.get(f"{API}/feed", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return [p["id"] for p in r.json()["items"]]


async def kinds_of(session, user_id) -> list[str]:
    rows = await session.scalars(
        select(Notification.kind)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at)
    )
    return list(rows)


async def decide(api, headers, target_type, target_id, action, reason=None):
    body = {"action": action, **({"reason": reason} if reason else {})}
    return await api.post(
        f"{API}/moderation/content/{target_type}/{target_id}/decision", json=body, headers=headers
    )


# ---------- the roster ----------


async def test_admin_names_and_removes_animateurs(api, session, signup):
    w = await world(api, session, signup)
    assert await kinds_of(session, w.ann_id) == ["community.animateur_named"]

    # Public: the community lists its animateurs; the viewer flag is theirs alone.
    mine = (await api.get(f"{API}/communities/livraison", headers=w.ann)).json()
    assert mine["animateurs"] == [{"nickname": w.nick}] and mine["viewer"]["is_animateur"] is True
    other = (await api.get(f"{API}/communities/livraison", headers=w.other)).json()
    assert (
        other["animateurs"] == [{"nickname": w.nick}] and other["viewer"]["is_animateur"] is False
    )
    anon = (await api.get(f"{API}/communities/livraison")).json()
    assert anon["animateurs"] == [{"nickname": w.nick}] and anon["viewer"]["is_animateur"] is False
    listed = (await api.get(f"{API}/communities")).json()
    assert listed[0]["animateurs"] == [{"nickname": w.nick}]
    assert "phone" not in str(mine).lower()

    roster = (await api.get(f"{API}/admin/communities/{w.cid}/animateurs", headers=w.admin)).json()
    assert [(r["nickname"], r["removed_at"]) for r in roster] == [(w.nick, None)]

    r = await api.delete(f"{API}/admin/communities/{w.cid}/animateurs/{w.ann_id}", headers=w.admin)
    assert r.status_code == 204
    after = (await api.get(f"{API}/communities/livraison", headers=w.ann)).json()
    assert after["animateurs"] == [] and after["viewer"]["is_animateur"] is False
    roster = (await api.get(f"{API}/admin/communities/{w.cid}/animateurs", headers=w.admin)).json()
    assert len(roster) == 1 and roster[0]["removed_at"]  # the history is kept
    assert await kinds_of(session, w.ann_id) == [
        "community.animateur_named",
        "community.animateur_removed",
    ]
    again = await api.delete(
        f"{API}/admin/communities/{w.cid}/animateurs/{w.ann_id}", headers=w.admin
    )
    assert again.status_code == 404 and code(again) == "animateur_not_found"

    post = await new_post(api, w.author)
    gone = await api.post(f"{API}/posts/{post['id']}/pin", headers=w.ann)
    assert gone.status_code == 403 and code(gone) == "not_animateur"

    # The role can be given again: a second line in the history.
    again = await api.post(
        f"{API}/admin/communities/{w.cid}/animateurs", json={"nickname": w.nick}, headers=w.admin
    )
    assert again.status_code == 201
    roster = (await api.get(f"{API}/admin/communities/{w.cid}/animateurs", headers=w.admin)).json()
    assert [bool(r["removed_at"]) for r in roster] == [False, True]  # current ones first
    names = list(
        await session.scalars(
            select(AuditLog.action).where(AuditLog.action.like("community.animateur%"))
        )
    )
    assert sorted(names) == [
        "community.animateur_named",
        "community.animateur_named",
        "community.animateur_removed",
    ]


async def test_naming_an_animateur_is_for_admins_and_checks_the_member(api, session, signup):
    w = await world(api, session, signup)
    url = f"{API}/admin/communities/{w.cid}/animateurs"
    for headers in (w.mod, w.ann, w.other):
        assert (
            await api.post(url, json={"nickname": nickname_for(OTHER)}, headers=headers)
        ).status_code == 403
        assert (await api.get(url, headers=headers)).status_code == 403
    assert (await api.post(url, json={"nickname": "nobody"})).status_code == 401

    r = await api.post(url, json={"nickname": "nobody.here"}, headers=w.admin)
    assert r.status_code == 404 and code(r) == "user_not_found"
    r = await api.post(url, json={"nickname": w.nick}, headers=w.admin)
    assert r.status_code == 409 and code(r) == "already_animateur"
    r = await api.post(
        f"{API}/admin/communities/{uuid.uuid4()}/animateurs",
        json={"nickname": nickname_for(OTHER)},
        headers=w.admin,
    )
    assert r.status_code == 404 and code(r) == "community_not_found"

    await session.execute(update(User).where(User.id == w.other_id).values(status="suspended"))
    await session.commit()
    r = await api.post(url, json={"nickname": nickname_for(OTHER)}, headers=w.admin)
    assert r.status_code == 409 and code(r) == "user_not_active"

    await set_setting(session, "community_animateurs_max", 1)
    r = await api.post(url, json={"nickname": nickname_for(AUTHOR)}, headers=w.admin)
    assert r.status_code == 409 and code(r) == "animateurs_full" and r.json()["error"]["limit"] == 1

    await api.put(f"{API}/communities/livraison/archived", json={}, headers=w.admin)
    await api.delete(f"{API}/admin/communities/{w.cid}/animateurs/{w.ann_id}", headers=w.admin)
    r = await api.post(url, json={"nickname": nickname_for(AUTHOR)}, headers=w.admin)
    assert r.status_code == 409 and code(r) == "community_archived"


# ---------- pins ----------


async def test_pinned_posts_come_first_in_that_communitys_feed(api, session, signup):
    w = await world(api, session, signup)
    p1 = await new_post(api, w.author, "Premier")
    p2 = await new_post(api, w.author, "Deuxième")
    p3 = await new_post(api, w.author, "Troisième")
    assert await feed_ids(api) == [p3["id"], p2["id"], p1["id"]]

    r = await api.post(f"{API}/posts/{p1['id']}/pin", headers=w.ann)
    assert r.status_code == 200, r.text
    assert r.json()["pinned"] is True
    for tab in ("latest", "hot", "top", "most_discussed", "for_you"):
        ids = await feed_ids(api, w.other, tab=tab)
        assert ids[0] == p1["id"], tab
    cards = (await api.get(f"{API}/feed", params={"community": "livraison"})).json()["items"]
    assert [c["pinned"] for c in cards] == [True, False, False]
    assert (await api.get(f"{API}/posts/{p1['id']}")).json()["pinned"] is True

    # The one pinned last is on top; the others keep their tab's order.
    assert (await api.post(f"{API}/posts/{p2['id']}/pin", headers=w.ann)).status_code == 200
    assert await feed_ids(api) == [p2["id"], p1["id"], p3["id"]]
    # Pages follow the same order (keyset cursor over pinned first).
    walked, cursor = [], None
    while True:
        params = {"community": "livraison", "tab": "latest", "limit": 1}
        if cursor:
            params["cursor"] = cursor
        page = (await api.get(f"{API}/feed", params=params)).json()
        walked += [p["id"] for p in page["items"]]
        cursor = page["next_cursor"]
        if not cursor:
            break
    assert walked == [p2["id"], p1["id"], p3["id"]]
    # Pinning is local: the home feed (no community) keeps its own order.
    assert (await feed_ids(api, community=None))[:3] == [p3["id"], p2["id"], p1["id"]]

    # Idempotent; unpinning puts it back in the tab's order.
    assert (await api.post(f"{API}/posts/{p2['id']}/pin", headers=w.ann)).status_code == 200
    r = await api.delete(f"{API}/posts/{p2['id']}/pin", headers=w.ann)
    assert r.status_code == 200 and r.json()["pinned"] is False
    assert (await api.delete(f"{API}/posts/{p2['id']}/pin", headers=w.ann)).status_code == 200
    assert await feed_ids(api) == [p1["id"], p3["id"], p2["id"]]

    audit = list(
        await session.scalars(select(AuditLog.action).where(AuditLog.action.like("post.%pinned")))
    )
    assert sorted(audit) == ["post.pinned", "post.pinned", "post.unpinned"]


async def test_a_pinned_post_stays_on_top_of_the_top_tab_whatever_its_age(api, session, signup):
    w = await world(api, session, signup)
    old = await new_post(api, w.author, "Ancien")
    new = await new_post(api, w.author, "Récent")
    await session.execute(
        update(Post)
        .where(Post.id == uuid.UUID(old["id"]))
        .values(created_at=datetime.now(UTC) - timedelta(days=40))
    )
    await session.commit()
    assert await feed_ids(api, tab="top") == [new["id"]]  # out of the week
    await api.post(f"{API}/posts/{old['id']}/pin", headers=w.ann)
    assert await feed_ids(api, tab="top") == [old["id"], new["id"]]


async def test_pins_are_limited_and_only_for_the_communitys_animateur(api, session, signup):
    w = await world(api, session, signup)
    other_community = await api.post(
        f"{API}/communities", json={"slug": "fashion", "name": "Fashion"}, headers=w.admin
    )
    assert other_community.status_code == 201
    posts = [await new_post(api, w.author, f"Post {i}") for i in range(3)]
    elsewhere = await new_post(api, w.author, "Ailleurs", community="fashion")
    await set_setting(session, "community_pins_per_community", 2)

    for headers in (w.author, w.other, w.mod, w.admin):  # staff are not animateurs
        r = await api.post(f"{API}/posts/{posts[0]['id']}/pin", headers=headers)
        assert r.status_code == 403 and code(r) == "not_animateur"
        r = await api.delete(f"{API}/posts/{posts[0]['id']}/pin", headers=headers)
        assert r.status_code == 403
    assert (await api.post(f"{API}/posts/{posts[0]['id']}/pin")).status_code == 401
    # An animateur of #livraison has nothing to say in #fashion.
    r = await api.post(f"{API}/posts/{elsewhere['id']}/pin", headers=w.ann)
    assert r.status_code == 403 and code(r) == "not_animateur"

    assert (await api.post(f"{API}/posts/{posts[0]['id']}/pin", headers=w.ann)).status_code == 200
    assert (await api.post(f"{API}/posts/{posts[1]['id']}/pin", headers=w.ann)).status_code == 200
    r = await api.post(f"{API}/posts/{posts[2]['id']}/pin", headers=w.ann)
    assert r.status_code == 409 and code(r) == "pin_limit" and r.json()["error"]["limit"] == 2
    await api.delete(f"{API}/posts/{posts[0]['id']}/pin", headers=w.ann)
    assert (await api.post(f"{API}/posts/{posts[2]['id']}/pin", headers=w.ann)).status_code == 200

    r = await api.post(f"{API}/posts/{uuid.uuid4()}/pin", headers=w.ann)
    assert r.status_code == 404 and code(r) == "post_not_found"
    # Not a visible post; not in an archived community.
    await api.delete(f"{API}/posts/{posts[2]['id']}", headers=w.author)
    r = await api.post(f"{API}/posts/{posts[2]['id']}/pin", headers=w.ann)
    assert r.status_code == 404
    await api.put(f"{API}/communities/livraison/archived", json={}, headers=w.admin)
    r = await api.post(f"{API}/posts/{posts[1]['id']}/pin", headers=w.ann)
    assert r.status_code == 409 and code(r) == "community_archived"


async def test_one_reply_is_pinned_under_a_post_and_comes_first(api, session, signup):
    w = await world(api, session, signup)
    post = await new_post(api, w.author, "Que faire d'un colis abîmé ?", kind="question")
    c1 = await new_comment(api, w.other, post["id"], "Refusez-le à la livraison.")
    c2 = await new_comment(api, w.third, post["id"], "Filmez l'ouverture.")
    c3 = await new_comment(api, w.other, post["id"], "Merci à tous.")
    nested = await new_comment(api, w.third, post["id"], "Bonne idée.", parent_id=c1["id"])
    url = f"{API}/posts/{post['id']}/comments"

    async def order(**params):
        items = (await api.get(url, params=params)).json()["items"]
        return [c["id"] for c in items], {c["id"]: c["pinned"] for c in items}

    ids, _ = await order(sort="old")
    assert ids == [c1["id"], c2["id"], c3["id"]]

    r = await api.post(f"{API}/comments/{c3['id']}/pin", headers=w.ann)
    assert r.status_code == 200, r.text
    assert r.json()["pinned"] is True
    for sort in ("old", "new", "best"):
        ids, flags = await order(sort=sort)
        assert ids[0] == c3["id"] and flags[c3["id"]] is True, sort

    # One per post: a new pin takes the place of the old one.
    assert (await api.post(f"{API}/comments/{c2['id']}/pin", headers=w.ann)).status_code == 200
    ids, flags = await order(sort="old")
    assert ids[0] == c2["id"] and flags[c2["id"]] is True and flags[c3["id"]] is False

    # The accepted answer follows the pinned reply (best sort).
    accepted = await api.put(
        f"{API}/posts/{post['id']}/accepted-answer",
        json={"comment_id": c1["id"]},
        headers=w.author,
    )
    assert accepted.status_code == 200, accepted.text
    ids, _ = await order(sort="best")
    assert ids[:2] == [c2["id"], c1["id"]] and set(ids) == {c1["id"], c2["id"], c3["id"]}
    # Pinned and accepted at once: shown once.
    await api.post(f"{API}/comments/{c1['id']}/pin", headers=w.ann)
    ids, flags = await order(sort="best")
    assert ids == [c1["id"], c2["id"], c3["id"]] and flags[c1["id"]] is True
    # Second page: the pinned reply is not repeated.
    page = (await api.get(url, params={"sort": "best", "limit": 1})).json()
    assert [c["id"] for c in page["items"]] == [c1["id"], c2["id"]]  # the pin rides on top
    cursor = page["next_cursor"]
    page2 = (await api.get(url, params={"sort": "best", "limit": 1, "cursor": cursor})).json()
    assert [c["id"] for c in page2["items"]] == [c3["id"]]

    r = await api.post(f"{API}/comments/{nested['id']}/pin", headers=w.ann)
    assert r.status_code == 422 and code(r) == "not_top_level"
    for headers in (w.author, w.other, w.mod):
        assert (
            await api.post(f"{API}/comments/{c2['id']}/pin", headers=headers)
        ).status_code == 403
    r = await api.delete(f"{API}/comments/{c1['id']}/pin", headers=w.ann)
    assert r.status_code == 200 and r.json()["pinned"] is False
    assert (await api.delete(f"{API}/comments/{c1['id']}/pin", headers=w.ann)).status_code == 200
    assert (await api.post(f"{API}/comments/{uuid.uuid4()}/pin", headers=w.ann)).status_code == 404


# ---------- hide until a moderator decides ----------


async def hide(api, headers, post_id, reason="spam", note=None, kind="posts"):
    body = {"reason_code": reason, **({"note": note} if note else {})}
    return await api.post(f"{API}/{kind}/{post_id}/animateur-hide", json=body, headers=headers)


async def test_an_animateur_hides_a_post_until_a_moderator_decides(api, session, signup):
    w = await world(api, session, signup)
    post = await new_post(api, w.author, "Une publicité")
    keep = await new_post(api, w.author, "Une vraie question")
    await api.post(f"{API}/posts/{post['id']}/pin", headers=w.ann)  # hidden posts lose their pin

    r = await hide(api, w.ann, post["id"], "spam", note="Publicité répétée")
    assert r.status_code == 200, r.text
    assert r.json() == {
        "target_type": "post",
        "target_id": post["id"],
        "post_id": post["id"],
        "status": "hidden",
    }
    assert await feed_ids(api) == [keep["id"]]
    row = await session.get(Post, uuid.UUID(post["id"]))
    await session.refresh(row)
    assert row.status == "hidden" and row.removed_by is None and row.pinned_at is None
    count = await session.scalar(
        select(Community.post_count).where(Community.id == uuid.UUID(w.cid))
    )
    assert count == 1

    # The feed shows one line, with no text and no author; only the hiding animateur may restore.
    for headers, restorable in ((w.ann, True), (w.other, False), (w.author, False), (None, False)):
        lines = (
            await api.get(
                f"{API}/feed/hidden-posts", params={"community": "livraison"}, headers=headers or {}
            )
        ).json()
        assert [(x["post_id"], x["hidden_by"], x["can_restore"]) for x in lines] == [
            (post["id"], "animateur", restorable)
        ]
    assert set(lines[0]) == {
        "post_id",
        "community",
        "created_at",
        "hidden_at",
        "hidden_by",
        "can_restore",
    }
    assert lines[0]["community"]["slug"] == "livraison"

    # The author is told and still reads their own post; the others get a 404.
    assert await kinds_of(session, w.author_id) == ["content.hidden"]
    note = await session.scalar(select(Notification).where(Notification.user_id == w.author_id))
    assert note.payload["by"] == "animateur" and note.payload["auto"] is True
    assert note.payload["reason_code"] == "spam"
    own = await api.get(f"{API}/posts/{post['id']}", headers=w.author)
    assert own.json()["status"] == "hidden"
    assert (await api.get(f"{API}/posts/{post['id']}", headers=w.other)).status_code == 404

    # The moderators' queue holds it, with the animateur's reason and note.
    queue = (await api.get(f"{API}/moderation/content", headers=w.mod)).json()["items"]
    assert len(queue) == 1
    item = queue[0]
    assert item["target_id"] == post["id"] and item["auto_hidden"] is True
    assert item["hidden_by"] == "animateur" and item["report_count"] == 0
    assert [(r["source"], r["reason"], r["note"], r["status"]) for r in item["reports"]] == [
        ("animateur", "spam", "Publicité répétée", "open")
    ]
    only = (await api.get(f"{API}/moderation/content?source=animateur", headers=w.mod)).json()
    assert len(only["items"]) == 1
    none = (await api.get(f"{API}/moderation/content?source=user", headers=w.mod)).json()
    assert none["items"] == []
    stats = (await api.get(f"{API}/moderation/content/stats", headers=w.mod)).json()
    assert stats["open_items"] == 1 and stats["auto_hidden"] == 1
    audit = list(
        await session.scalars(select(AuditLog).where(AuditLog.action == "content.animateur_hidden"))
    )
    assert len(audit) == 1 and audit[0].actor_id == w.ann_id

    # The moderator restores it: visible again, the animateur is told the decision.
    r = await decide(api, w.mod, "post", post["id"], "restore")
    assert r.status_code == 200, r.text
    assert set(await feed_ids(api)) == {keep["id"], post["id"]}
    assert (
        await api.get(f"{API}/feed/hidden-posts", params={"community": "livraison"})
    ).json() == []
    assert "content.report_decided" in await kinds_of(session, w.ann_id)
    report = await session.scalar(select(ContentReport).where(ContentReport.target_id == row.id))
    await session.refresh(report)
    assert report.status == "dismissed" and report.source == "animateur"


async def test_a_moderator_can_dismiss_or_remove_what_an_animateur_hid(api, session, signup):
    w = await world(api, session, signup)
    kept = await new_post(api, w.author, "Utile")
    gone = await new_post(api, w.author, "Publicité")
    await hide(api, w.ann, kept["id"], "offensive")
    await hide(api, w.ann, gone["id"], "spam")

    r = await decide(api, w.mod, "post", kept["id"], "dismiss")  # nothing to retain
    assert r.status_code == 200 and r.json()["status"] == "visible"
    r = await decide(api, w.mod, "post", gone["id"], "remove", "Publicité commerciale.")
    assert r.status_code == 200 and r.json()["status"] == "removed"
    assert await feed_ids(api) == [kept["id"]]
    assert (
        await api.get(f"{API}/feed/hidden-posts", params={"community": "livraison"})
    ).json() == []
    # The animateur can't take back a hide a moderator has decided on.
    r = await api.delete(f"{API}/posts/{gone['id']}/animateur-hide", headers=w.ann)
    assert r.status_code == 404  # removed: nothing left to take back
    outcomes = list(
        await session.scalars(
            select(ContentReport.status).where(ContentReport.source == "animateur")
        )
    )
    assert sorted(outcomes) == ["actioned", "dismissed"]


async def test_hiding_follows_the_rules(api, session, signup):
    w = await world(api, session, signup)
    post = await new_post(api, w.author, "Une publication")
    mine = await new_post(api, w.ann, "La mienne")

    for headers in (w.other, w.mod, w.admin):
        r = await hide(api, headers, post["id"])
        assert r.status_code == 403 and code(r) == "not_animateur"
    assert (await hide(api, None, post["id"])).status_code == 401
    r = await hide(api, w.ann, mine["id"])
    assert r.status_code == 403 and code(r) == "own_content"
    assert (await hide(api, w.ann, str(uuid.uuid4()))).status_code == 404

    r = await hide(api, w.ann, post["id"], "nonsense")
    assert r.status_code == 422 and code(r) == "invalid_reason"
    r = await hide(api, w.ann, post["id"], "other")
    assert r.status_code == 422 and code(r) == "note_required"
    r = await hide(api, w.ann, post["id"], "other", note="ok")
    assert r.status_code == 422 and code(r) == "note_required"
    r = await hide(api, w.ann, post["id"], "spam", note="x" * 1001)
    assert r.status_code == 422
    row = await session.get(Post, uuid.UUID(post["id"]))
    await session.refresh(row)
    assert row.status == "visible"  # none of that hid it

    assert (await hide(api, w.ann, post["id"], "other", note="Hors sujet ici")).status_code == 200
    r = await hide(api, w.ann, post["id"])
    assert r.status_code == 409 and code(r) == "not_visible"

    # Not in an archived community.
    other = await new_post(api, w.author, "Autre")
    await api.put(f"{API}/communities/livraison/archived", json={}, headers=w.admin)
    r = await hide(api, w.ann, other["id"])
    assert r.status_code == 409 and code(r) == "community_archived"


async def test_an_animateur_takes_their_own_hide_back(api, session, signup):
    w = await world(api, session, signup)
    second_nick = nickname_for(ANIM2)
    w.ann2, _ = await member(signup, session, ANIM2)
    assert (
        await api.post(
            f"{API}/admin/communities/{w.cid}/animateurs",
            json={"nickname": second_nick},
            headers=w.admin,
        )
    ).status_code == 201
    post = await new_post(api, w.author, "Une publication")
    # The animateur had reported it as a member before (one report per member and target).
    r = await api.post(
        f"{API}/content-reports",
        json={"target_type": "post", "target_id": post["id"], "reason": "spam"},
        headers=w.ann,
    )
    assert r.status_code == 201, r.text

    assert (await hide(api, w.ann, post["id"], "offensive")).status_code == 200
    reports = list(
        await session.scalars(
            select(ContentReport).where(ContentReport.target_id == uuid.UUID(post["id"]))
        )
    )
    assert len(reports) == 1
    await session.refresh(reports[0])
    assert reports[0].source == "animateur" and reports[0].reason_code == "offensive"

    # Not the other animateur's to take back; only theirs.
    r = await api.delete(f"{API}/posts/{post['id']}/animateur-hide", headers=w.ann2)
    assert r.status_code == 409 and code(r) == "not_hidden_by_you"
    assert (
        await api.delete(f"{API}/posts/{post['id']}/animateur-hide", headers=w.other)
    ).status_code == 403

    r = await api.delete(f"{API}/posts/{post['id']}/animateur-hide", headers=w.ann)
    assert r.status_code == 200 and r.json()["status"] == "visible"
    assert await feed_ids(api) == [post["id"]]
    await session.refresh(reports[0])
    assert reports[0].status == "dismissed" and reports[0].decision_note == "undone_by_animateur"
    assert await kinds_of(session, w.author_id) == ["content.hidden", "content.restored"]
    again = await api.delete(f"{API}/posts/{post['id']}/animateur-hide", headers=w.ann)
    assert again.status_code == 409 and code(again) == "not_hidden_by_you"
    assert (
        await api.get(f"{API}/feed/hidden-posts", params={"community": "livraison"})
    ).json() == []

    # Hidden again: the same line opens again, the audit log keeps every step.
    assert (await hide(api, w.ann, post["id"], "spam")).status_code == 200
    reports = list(
        await session.scalars(
            select(ContentReport).where(ContentReport.target_id == uuid.UUID(post["id"]))
        )
    )
    await session.refresh(reports[0])
    assert len(reports) == 1 and reports[0].status == "open" and reports[0].decided_by is None
    actions = list(
        await session.scalars(
            select(AuditLog.action)
            .where(AuditLog.action.like("content.animateur_%"))
            .order_by(AuditLog.created_at)
        )
    )
    assert actions == [
        "content.animateur_hidden",
        "content.animateur_restored",
        "content.animateur_hidden",
    ]

    # After a moderator hid it themselves, it is theirs: the animateur can't take it back.
    r = await decide(api, w.mod, "post", post["id"], "hide", "À revoir avec l'auteur.")
    assert r.status_code == 200
    r = await api.delete(f"{API}/posts/{post['id']}/animateur-hide", headers=w.ann)
    assert r.status_code == 409 and code(r) == "not_hidden_by_you"


async def test_reports_that_came_in_while_hidden_still_count_when_the_hide_is_taken_back(
    api, session, signup
):
    w = await world(api, session, signup)
    await set_setting(session, "community_reports_to_hide", 2)
    post = await new_post(api, w.author, "Une publication")
    assert (await hide(api, w.ann, post["id"])).status_code == 200
    for headers in (w.other, w.third):
        r = await api.post(
            f"{API}/content-reports",
            json={"target_type": "post", "target_id": post["id"], "reason": "spam"},
            headers=headers,
        )
        assert r.status_code == 201, r.text
    r = await api.delete(f"{API}/posts/{post['id']}/animateur-hide", headers=w.ann)
    assert r.status_code == 200 and r.json()["status"] == "hidden"  # two members reported it
    case = (await api.get(f"{API}/moderation/content/post/{post['id']}", headers=w.mod)).json()
    assert case["hidden_by"] == "reports" and case["report_count"] == 2
    lines = (await api.get(f"{API}/feed/hidden-posts", params={"community": "livraison"})).json()
    assert [(x["hidden_by"], x["can_restore"]) for x in lines] == [("reports", False)]


async def test_hides_per_day_are_limited(api, session, signup):
    w = await world(api, session, signup)
    await set_setting(session, "community_animateur_hides_per_day", 1)
    first = await new_post(api, w.author, "Première")
    second = await new_post(api, w.author, "Deuxième")
    assert (await hide(api, w.ann, first["id"])).status_code == 200
    r = await hide(api, w.ann, second["id"])
    assert r.status_code == 429 and code(r) == "rate_limited"
    assert await feed_ids(api) == [second["id"]]


async def test_an_animateur_hides_and_restores_a_reply(api, session, signup):
    w = await world(api, session, signup)
    post = await new_post(api, w.author, "Une question")
    reply = await new_comment(api, w.other, post["id"], "Une réponse hors sujet")
    keep = await new_comment(api, w.third, post["id"], "Une bonne réponse")
    await api.post(f"{API}/comments/{reply['id']}/pin", headers=w.ann)

    r = await hide(api, w.ann, reply["id"], "spam", kind="comments")
    assert r.status_code == 200, r.text
    assert r.json() == {
        "target_type": "comment",
        "target_id": reply["id"],
        "post_id": post["id"],
        "status": "hidden",
    }
    row = await session.get(Comment, uuid.UUID(reply["id"]))
    await session.refresh(row)
    assert row.status == "hidden" and row.removed_by is None and row.pinned_at is None
    tree = (await api.get(f"{API}/posts/{post['id']}/comments", headers=w.third)).json()["items"]
    assert [c["id"] for c in tree] == [keep["id"]]
    assert (await session.get(Post, uuid.UUID(post["id"]))).comment_count == 1
    queue = (await api.get(f"{API}/moderation/content?target_type=comment", headers=w.mod)).json()
    assert [(i["target_id"], i["hidden_by"]) for i in queue["items"]] == [
        (reply["id"], "animateur")
    ]

    # Not your own reply, not as someone else.
    mine = await new_comment(api, w.ann, post["id"], "Ma propre réponse")
    r = await hide(api, w.ann, mine["id"], "spam", kind="comments")
    assert r.status_code == 403 and code(r) == "own_content"
    r = await hide(api, w.other, keep["id"], "spam", kind="comments")
    assert r.status_code == 403 and code(r) == "not_animateur"

    r = await api.delete(f"{API}/comments/{reply['id']}/animateur-hide", headers=w.ann)
    assert r.status_code == 200 and r.json()["status"] == "visible"
    assert (await session.get(Post, uuid.UUID(post["id"]))).comment_count == 3
    again = await api.delete(f"{API}/comments/{reply['id']}/animateur-hide", headers=w.ann)
    assert again.status_code == 409 and code(again) == "not_hidden_by_you"


async def test_the_lines_of_posts_hidden_by_member_reports(api, session, signup):
    w = await world(api, session, signup)
    await set_setting(session, "community_reports_to_hide", 2)
    post = await new_post(api, w.author, "Une publication")
    for headers in (w.other, w.third):
        r = await api.post(
            f"{API}/content-reports",
            json={"target_type": "post", "target_id": post["id"], "reason": "spam"},
            headers=headers,
        )
        assert r.status_code == 201
    lines = (
        await api.get(f"{API}/feed/hidden-posts", params={"community": "livraison"}, headers=w.ann)
    ).json()
    assert [(x["post_id"], x["hidden_by"], x["can_restore"]) for x in lines] == [
        (post["id"], "reports", False)
    ]
    # Once a moderator decided (here: removed), the line is gone.
    await decide(api, w.mod, "post", post["id"], "remove", "Publicité répétée.")
    assert (
        await api.get(f"{API}/feed/hidden-posts", params={"community": "livraison"})
    ).json() == []
    assert (
        await api.get(f"{API}/feed/hidden-posts", params={"community": "nope"})
    ).status_code == 404


async def test_hidden_lines_are_capped_by_the_setting(api, session, signup):
    w = await world(api, session, signup)
    await set_setting(session, "community_hidden_lines_max", 2)
    ids = [(await new_post(api, w.author, f"Post {i}"))["id"] for i in range(3)]
    for pid in ids:
        assert (await hide(api, w.ann, pid)).status_code == 200
    lines = (await api.get(f"{API}/feed/hidden-posts", params={"community": "livraison"})).json()
    assert len(lines) == 2


async def test_pinning_and_hiding_never_touch_counters_of_the_community(api, session, signup):
    w = await world(api, session, signup)
    post = await new_post(api, w.author, "Une publication")
    before = (await api.get(f"{API}/communities/livraison")).json()
    await api.post(f"{API}/posts/{post['id']}/pin", headers=w.ann)
    pinned = (await api.get(f"{API}/communities/livraison")).json()
    assert pinned["post_count"] == before["post_count"] == 1
    await hide(api, w.ann, post["id"])
    hidden = (await api.get(f"{API}/communities/livraison")).json()
    assert hidden["post_count"] == 0
    await api.delete(f"{API}/posts/{post['id']}/animateur-hide", headers=w.ann)
    count = await session.scalar(select(func.count()).select_from(ContentReport))
    assert count == 1
    assert (await api.get(f"{API}/communities/livraison")).json()["post_count"] == 1


async def test_the_feeds_hidden_lines_cover_the_live_communities(api, session, signup):
    w = await world(api, session, signup)
    await api.post(
        f"{API}/communities", json={"slug": "fashion", "name": "Fashion"}, headers=w.admin
    )
    fashion_id = (await api.get(f"{API}/communities/fashion")).json()["id"]
    await api.post(
        f"{API}/admin/communities/{fashion_id}/animateurs",
        json={"nickname": nickname_for(ANIM)},
        headers=w.admin,
    )
    here = await new_post(api, w.author, "Ici")
    there = await new_post(api, w.author, "Là-bas", community="fashion")
    for post in (here, there):
        assert (await hide(api, w.ann, post["id"])).status_code == 200

    lines = (await api.get(f"{API}/feed/hidden-posts")).json()
    assert {(x["post_id"], x["community"]["slug"]) for x in lines} == {
        (here["id"], "livraison"),
        (there["id"], "fashion"),
    }
    assert [x["community"]["slug"] for x in lines] == ["fashion", "livraison"]  # newest first
    only = (await api.get(f"{API}/feed/hidden-posts", params={"community": "fashion"})).json()
    assert [x["post_id"] for x in only] == [there["id"]]
    # An archived community leaves the general list (its own list still has them).
    await api.put(f"{API}/communities/fashion/archived", json={}, headers=w.admin)
    assert [x["community"]["slug"] for x in (await api.get(f"{API}/feed/hidden-posts")).json()] == [
        "livraison"
    ]
    archived = await api.get(f"{API}/feed/hidden-posts", params={"community": "fashion"})
    assert [x["post_id"] for x in archived.json()] == [there["id"]]
