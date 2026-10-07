"""Small facts the moderator pages need (slice 10): who removed a comment (its author's delete is
its own fact and is never restored), the ticket history's own notes as codes, when a review photo
was sent for checking, and the list of staff members a ticket can be given to. Invented people."""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import select, update

from app.models.catalogue import ProductComment
from app.models.commerce import StoreRating
from app.models.community import Comment, Community, Media, Post
from app.models.images import Notification
from app.models.system import AuditLog
from app.models.users import User
from app.services.audit import audit
from app.services.catalogue.comments import author_deleted, removed_by, set_comment_status
from app.services.community.present import member_name
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, next_phone, open_store, relax_limits
from tests.db.store_page_world import finished_order
from tests.db.tickets_world import ACCOUNT_TICKET, make_staff

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


async def report(api, headers, target_type, target_id, reason="spam"):
    body = {"target_type": target_type, "target_id": str(target_id), "reason": reason}
    r = await api.post(f"{API}/content-reports", json=body, headers=headers)
    assert r.status_code in (200, 201), r.text


async def kinds(session, user_id) -> list[str]:
    rows = await session.scalars(
        select(Notification.kind)
        .where(Notification.user_id == uuid.UUID(str(user_id)))
        .order_by(Notification.created_at)
    )
    return list(rows)


# ---------- a comment under a product: who removed it ----------


@pytest.fixture
async def market(api, session, signup, verified_stores):
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    veste = await make_product(session, shop.profile.id, shop.user_id, name="Veste en jean")
    author, author_id = await buyer(session, signup)
    comments = []
    for text in ("Un avis", "Un autre avis"):
        r = await api.post(
            f"{API}/market/products/{veste.id}/comments", json={"body": text}, headers=author
        )
        assert r.status_code == 201, r.text
        comments.append(r.json()["id"])
    reporter, _ = await buyer(session, signup)
    mod, _ = await make_staff(signup, session)
    return SimpleNamespace(
        veste=veste,
        author=author,
        author_id=author_id,
        comments=comments,
        reporter=reporter,
        mod=mod,
    )


async def test_a_comment_its_author_deleted_is_its_own_fact_and_never_restored(
    api, session, market
):
    m = market
    deleted, removed = m.comments
    for cid in m.comments:
        await report(api, m.reporter, "pcomment", cid)
    case = f"{API}/moderation/market/pcomment"
    item = (await api.get(f"{case}/{deleted}", headers=m.mod)).json()
    assert (item["status"], item["removed_by"], item["author_deleted"]) == ("visible", None, False)

    # The author deletes one: removed, by its author.
    assert (await api.delete(f"{API}/market/comments/{deleted}", headers=m.author)).is_success
    item = (await api.get(f"{case}/{deleted}", headers=m.mod)).json()
    assert (item["status"], item["removed_by"], item["author_deleted"]) == (
        "removed",
        "author",
        True,
    )
    listed = (await api.get(f"{API}/moderation/market", headers=m.mod)).json()["items"]
    assert {i["target_id"]: i["removed_by"] for i in listed} == {deleted: "author", removed: None}

    # Restoring would publish what the author deleted: refused.
    r = await api.post(f"{case}/{deleted}/decision", json={"action": "restore"}, headers=m.mod)
    assert r.status_code == 409 and code(r) == "not_restorable"
    # Hiding it makes no sense either; removing it takes the removal over (the author is told).
    r = await api.post(
        f"{case}/{deleted}/decision", json={"action": "hide", "reason": "Publicité"}, headers=m.mod
    )
    assert r.status_code == 409 and code(r) == "not_visible"
    r = await api.post(
        f"{case}/{deleted}/decision",
        json={"action": "remove", "reason": "Publicité pour une autre page."},
        headers=m.mod,
    )
    assert r.status_code == 200, r.text
    assert (r.json()["previous_status"], r.json()["status"]) == ("removed", "removed")
    assert await kinds(session, m.author_id) == ["content.removed"]
    log = await session.scalar(
        select(AuditLog).where(AuditLog.action == "content.remove", AuditLog.target_id == deleted)
    )
    assert log.detail["author_deleted"] is True
    item = (await api.get(f"{case}/{deleted}", headers=m.mod)).json()
    assert (item["removed_by"], item["author_deleted"]) == ("moderator", True)
    r = await api.post(f"{case}/{deleted}/decision", json={"action": "restore"}, headers=m.mod)
    assert r.status_code == 409 and code(r) == "not_restorable"
    r = await api.post(
        f"{case}/{deleted}/decision", json={"action": "remove", "reason": "Encore"}, headers=m.mod
    )
    assert r.status_code == 409 and code(r) == "not_visible"

    # A moderator's own removal: by a moderator, and it can be restored.
    r = await api.post(
        f"{case}/{removed}/decision",
        json={"action": "remove", "reason": "Un numéro de téléphone."},
        headers=m.mod,
    )
    assert r.status_code == 200, r.text
    item = (await api.get(f"{case}/{removed}", headers=m.mod)).json()
    assert (item["removed_by"], item["author_deleted"]) == ("moderator", False)
    r = await api.post(f"{case}/{removed}/decision", json={"action": "restore"}, headers=m.mod)
    assert r.status_code == 200 and r.json()["status"] == "visible"
    item = (await api.get(f"{case}/{removed}", headers=m.mod)).json()
    assert (item["status"], item["removed_by"], item["author_deleted"]) == ("visible", None, False)
    # a product has no such fact
    await report(api, m.reporter, "product", m.veste.id)
    item = (await api.get(f"{API}/moderation/market/product/{m.veste.id}", headers=m.mod)).json()
    assert (item["removed_by"], item["author_deleted"]) == (None, False)


async def test_the_comment_status_keeps_who_removed_it_and_its_other_flags(session, market):
    row = await session.get(ProductComment, uuid.UUID(market.comments[0]))
    row.flags = {"pay_first": True}
    assert await set_comment_status(session, row, "removed", by="author")
    assert row.flags == {"pay_first": True, "removed_by": "author", "author_deleted": True}
    assert (removed_by(row), author_deleted(row)) == ("author", True)
    assert not await set_comment_status(session, row, "removed", by="moderator")  # no change
    assert await set_comment_status(session, row, "visible")
    assert row.flags == {"pay_first": True}
    assert (removed_by(row), author_deleted(row)) == (None, False)
    assert await set_comment_status(session, row, "hidden")
    assert removed_by(row) is None and row.flags == {"pay_first": True}
    assert await set_comment_status(session, row, "removed")  # an older caller: who is unknown
    assert (removed_by(row), author_deleted(row)) == (None, False)


# ---------- a community comment: who removed it ----------


async def _member(signup, session, role=None):
    headers, uid = await signup(next_phone())
    values = {"created_at": datetime.now(UTC) - timedelta(days=30)}
    if role:
        values["role_code"] = role
    await session.execute(update(User).where(User.id == uid).values(**values))
    await session.commit()
    return headers, await session.get(User, uuid.UUID(uid), populate_existing=True)


async def test_a_community_comment_says_who_removed_it(api, session, signup):
    author_h, author = await _member(signup, session)
    reporter_h, _ = await _member(signup, session)
    mod_h, _ = await _member(signup, session, role="moderator")
    community = Community(slug="faits", name="Faits", description="")
    session.add(community)
    await session.flush()
    post = Post(
        community_id=community.id,
        author_user_id=author.id,
        kind="discussion",
        title="Une question",
        body="Un texte",
    )
    session.add(post)
    community.post_count += 1
    await session.flush()
    rows = []
    for body in ("Un commentaire", "Un autre commentaire"):
        rows.append(Comment(post_id=post.id, depth=0, author_user_id=author.id, body=body))
        post.comment_count += 1
    session.add_all(rows)
    await session.commit()
    deleted, removed = rows
    for row in rows:
        await report(api, reporter_h, "comment", row.id)
    case = f"{API}/moderation/content/comment"

    assert (await api.delete(f"{API}/comments/{deleted.id}", headers=author_h)).is_success
    item = (await api.get(f"{case}/{deleted.id}", headers=mod_h)).json()
    assert (item["status"], item["removed_by"], item["author_deleted"]) == (
        "removed",
        "author",
        True,
    )
    queue = (await api.get(f"{API}/moderation/content", headers=mod_h)).json()["items"]
    assert {i["target_id"]: i["removed_by"] for i in queue} == {
        str(deleted.id): "author",
        str(removed.id): None,
    }
    # The moderator takes the removal over: by a moderator now, still deleted by its author.
    r = await api.post(
        f"{case}/{deleted.id}/decision",
        json={"action": "remove", "reason": "Un numéro de téléphone."},
        headers=mod_h,
    )
    assert r.status_code == 200, r.text
    item = (await api.get(f"{case}/{deleted.id}", headers=mod_h)).json()
    assert (item["removed_by"], item["author_deleted"]) == ("moderator", True)
    done = await api.get(f"{API}/moderation/content", params={"status": "actioned"}, headers=mod_h)
    assert [(i["removed_by"], i["author_deleted"]) for i in done.json()["items"]] == [
        ("moderator", True)
    ]
    # A moderator's own removal can be restored.
    r = await api.post(
        f"{case}/{removed.id}/decision",
        json={"action": "remove", "reason": "Un numéro de téléphone."},
        headers=mod_h,
    )
    assert r.status_code == 200, r.text
    item = (await api.get(f"{case}/{removed.id}", headers=mod_h)).json()
    assert (item["removed_by"], item["author_deleted"]) == ("moderator", False)


# ---------- the ticket history: the platform's own notes as codes ----------


async def test_a_first_answer_note_is_a_code_worded_by_the_page(api, session, signup):
    headers, _ = await buyer(session, signup)
    mod, mod_id = await make_staff(signup, session)
    created = (await api.post(f"{API}/me/tickets", json=ACCOUNT_TICKET, headers=headers)).json()
    staff_url = f"{API}/admin/tickets/{created['id']}"
    r = await api.post(f"{staff_url}/messages", json={"body": "Nous regardons."}, headers=mod)
    assert r.status_code == 201, r.text
    log = await session.scalar(
        select(AuditLog).where(
            AuditLog.action == "ticket.status", AuditLog.target_id == created["id"]
        )
    )
    assert log.detail == {"from": "received", "to": "in_progress", "code": "first_answer"}
    r = await api.post(
        f"{staff_url}/status", json={"status": "handled", "note": "Numéro changé"}, headers=mod
    )
    assert r.status_code == 200, r.text
    # An older entry kept the English words only: it reads back as the same code.
    audit(
        session,
        mod_id,
        "ticket.status",
        "ticket",
        uuid.UUID(created["id"]),
        {"from": "handled", "to": "in_progress", "note": "first answer"},
    )
    await session.commit()
    history = (await api.get(staff_url, headers=mod)).json()["history"]
    assert [(h["status"], h["note"], h["code"], h["params"]) for h in history] == [
        ("received", None, None, {}),
        ("in_progress", "first answer", "first_answer", {}),
        ("handled", "Numéro changé", None, {}),
        ("in_progress", "first answer", "first_answer", {}),
    ]


# ---------- a review photo: when it was sent for checking ----------


async def test_a_review_photo_says_since_when_it_waits(api, session, signup, verified_stores):
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    headers, user_id = await buyer(session, signup)
    order = await finished_order(session, shop, user_id)
    mod, _ = await make_staff(signup, session)
    pic = Media(
        uploader_user_id=user_id,
        storage_key=f"media/{uuid.uuid4()}.jpg",
        thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
        mime="image/jpeg",
        size_bytes=1000,
        width=800,
        height=600,
        status="ready",
    )
    session.add(pic)
    await session.commit()
    review = {
        "stars": 4,
        "as_described": True,
        "text": "Robe conforme aux photos.",
        "photo_media_ids": [str(pic.id)],
    }
    r = await api.post(f"{API}/me/orders/{order.id}/review", json=review, headers=headers)
    assert r.status_code == 201, r.text
    [item] = (await api.get(f"{API}/moderation/review-photos", headers=mod)).json()
    assert item["waiting_since"] and item["waiting_since"] == item["written_at"]
    # photos are sent with their review: an older review's photo waits since then
    when = datetime.now(UTC) - timedelta(hours=30)
    await session.execute(
        update(StoreRating)
        .where(StoreRating.id == uuid.UUID(r.json()["id"]))
        .values(created_at=when)
    )
    await session.commit()
    [item] = (await api.get(f"{API}/moderation/review-photos", headers=mod)).json()
    assert datetime.fromisoformat(item["waiting_since"]) == when


# ---------- the staff members a ticket can be given to ----------


async def test_the_staff_list_is_for_staff_and_shows_no_phone(api, session, signup):
    mod, mod_id = await make_staff(signup, session)
    _, admin_id = await make_staff(signup, session, role="admin")
    _, away_id = await make_staff(signup, session)
    await session.execute(update(User).where(User.id == away_id).values(status="suspended"))
    await session.commit()
    plain, plain_id = await buyer(session, signup)

    r = await api.get(f"{API}/admin/staff", headers=mod)
    assert r.status_code == 200, r.text
    rows = r.json()
    by_id = {row["id"]: row for row in rows}
    assert set(by_id) >= {str(mod_id), str(admin_id)}
    assert str(away_id) not in by_id and str(plain_id) not in by_id  # suspended, not staff
    assert by_id[str(mod_id)]["role"] == "moderator" and by_id[str(admin_id)]["role"] == "admin"
    assert all(set(row) == {"id", "nickname", "role"} for row in rows)
    names = [row["nickname"].lower() for row in rows]
    assert names == sorted(names)
    assert by_id[str(mod_id)]["nickname"] == member_name(await session.get(User, mod_id))
    assert "+216" not in r.text and "phone" not in r.text
    # only staff
    assert (await api.get(f"{API}/admin/staff", headers=plain)).status_code == 403
    assert (await api.get(f"{API}/admin/staff")).status_code == 401
    # a listed member can be given a ticket
    headers, _ = await buyer(session, signup)
    created = (await api.post(f"{API}/me/tickets", json=ACCOUNT_TICKET, headers=headers)).json()
    r = await api.post(
        f"{API}/admin/tickets/{created['id']}/assign",
        json={"assignee_id": str(admin_id), "release": False},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    assert r.json()["assigned_to"]["user_id"] == str(admin_id)
