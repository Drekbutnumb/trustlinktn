"""Moderators' queue of reported Marché content: comments under a product and products. Hard rules:
a written reason to remove or hide, every decision closes the reports and tells the author and the
reporters, nobody decides on their own content, the reporter is never shown, a product is only
dismissed here (taking it down is the catalogue's own tool)."""

import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models.catalogue import ProductComment
from app.models.community import ContentReport
from app.models.images import Notification
from app.models.system import AuditLog
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, open_store, relax_limits
from tests.db.test_moderation import staff

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def world(api, session, signup, verified_stores):
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    veste = await make_product(session, shop.profile.id, shop.user_id, name="Veste en jean")
    author, author_id = await buyer(session, signup)
    r = await api.post(
        f"{API}/market/products/{veste.id}/comments", json={"body": "Un avis"}, headers=author
    )
    comment = r.json()
    reporters = [(await buyer(session, signup)) for _ in range(3)]
    mod, mod_id = await staff(signup, session, "22000555")
    other_mod, _ = await staff(signup, session, "22000556")
    return SimpleNamespace(
        shop=shop,
        veste=veste,
        comment=comment,
        author=author,
        author_id=author_id,
        reporters=reporters,
        mod=mod,
        mod_id=mod_id,
        other_mod=other_mod,
    )


async def report(api, headers, target_type, target_id, reason="spam", note=None):
    body = {"target_type": target_type, "target_id": str(target_id), "reason": reason}
    if note:
        body["note"] = note
    return await api.post(f"{API}/content-reports", json=body, headers=headers)


async def kinds(session, user_id) -> list[str]:
    rows = await session.scalars(
        select(Notification.kind)
        .where(Notification.user_id == uuid.UUID(str(user_id)))
        .order_by(Notification.created_at)
    )
    return list(rows)


async def test_the_queue_lists_reported_comments_and_products(api, session, world):
    w = world
    shop, veste, comment, author, mod = w.shop, w.veste, w.comment, w.author, w.mod
    author_id, reporters = w.author_id, w.reporters
    (r1, _), (r2, _), _ = reporters
    await report(api, r1, "pcomment", comment["id"], "spam")
    await report(api, r2, "pcomment", comment["id"], "other", "Publicité déguisée")
    await report(api, r1, "product", veste.id, "other", "Photos qui ne correspondent pas")
    r = await api.get(f"{API}/moderation/market", headers=mod)
    assert r.status_code == 200, r.text
    items = {i["target_type"]: i for i in r.json()["items"]}
    assert set(items) == {"pcomment", "product"} and r.json()["next_cursor"] is None
    c = items["pcomment"]
    assert c["body"] == "Un avis" and c["kind"] == "comment" and c["status"] == "visible"
    assert c["product_name"] == "Veste en jean" and c["store_name"] == "Chic Store"
    assert c["report_count"] == 2 and {x["code"] for x in c["reasons"]} == {"spam", "other"}
    assert c["author"]["user_id"] == str(author_id) and c["can_decide"] is True
    p = items["product"]
    assert p["body"] is None and p["status"] == "published" and p["report_count"] == 1
    assert p["author"]["user_id"] == str(shop.user_id)
    # Never who reported, never a phone number.
    text = r.text
    assert str(reporters[0][1]) not in text and "reporter" not in text
    # Filters, and the one case view with every report.
    r = await api.get(f"{API}/moderation/market", params={"target_type": "product"}, headers=mod)
    assert [i["target_type"] for i in r.json()["items"]] == ["product"]
    r = await api.get(f"{API}/moderation/market/pcomment/{comment['id']}", headers=mod)
    assert r.status_code == 200 and len(r.json()["reports"]) == 2
    # Only staff.
    assert (await api.get(f"{API}/moderation/market", headers=author)).status_code == 403
    assert (await api.get(f"{API}/moderation/market")).status_code == 401


async def test_remove_hide_and_restore_a_comment(api, session, world):
    w = world
    veste, comment, author_id, reporters = w.veste, w.comment, w.author_id, w.reporters
    mod, mod_id, other_mod = w.mod, w.mod_id, w.other_mod
    (r1, r1_id), _, _ = reporters
    await report(api, r1, "pcomment", comment["id"], "spam")
    url = f"{API}/moderation/market/pcomment/{comment['id']}/decision"
    r = await api.post(url, json={"action": "remove"}, headers=mod)
    assert r.status_code == 422 and code(r) == "reason_required"
    r = await api.post(url, json={"action": "remove", "reason": "ok"}, headers=mod)
    assert r.status_code == 422  # a few words, at least
    r = await api.post(
        url, json={"action": "remove", "reason": "Publicité pour une autre page."}, headers=mod
    )
    assert r.status_code == 200, r.text
    assert r.json() == {
        "target_type": "pcomment",
        "target_id": comment["id"],
        "action": "remove",
        "previous_status": "visible",
        "status": "removed",
        "reports_closed": 1,
    }
    # The comment is gone from the thread, the author and the reporter were told, it is audited.
    assert (await api.get(f"{API}/market/products/{veste.id}/comments")).json()["items"] == []
    assert await kinds(session, author_id) == ["content.removed"]
    assert await kinds(session, r1_id) == ["content.report_decided"]
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "content.remove"))
    assert log is not None and log.target_type == "pcomment" and log.actor_id == uuid.UUID(mod_id)
    assert (await api.get(f"{API}/moderation/market", headers=mod)).json()["items"] == []
    done = await api.get(f"{API}/moderation/market", params={"status": "actioned"}, headers=mod)
    assert [i["target_id"] for i in done.json()["items"]] == [comment["id"]]
    r = await api.post(url, json={"action": "remove", "reason": "Encore une fois"}, headers=mod)
    assert r.status_code == 409 and code(r) == "not_visible"
    # Restore it (another moderator's call): back in the thread.
    r = await api.post(url, json={"action": "restore"}, headers=other_mod)
    assert r.status_code == 200 and r.json()["status"] == "visible"
    assert len((await api.get(f"{API}/market/products/{veste.id}/comments")).json()["items"]) == 1
    r = await api.post(url, json={"action": "restore"}, headers=other_mod)
    assert r.status_code == 409 and code(r) == "not_restorable"
    # Hide with a reason.
    r = await api.post(
        url, json={"action": "hide", "reason": "En attendant de relire."}, headers=other_mod
    )
    assert r.json()["status"] == "hidden"
    row = await session.get(ProductComment, uuid.UUID(comment["id"]), populate_existing=True)
    assert row.status == "hidden" and row.removed_at is not None
    assert (await api.get(f"{API}/market/products/{veste.id}/comments")).json()["items"] == []


async def test_dismissing_the_reports_brings_back_a_comment_hidden_by_reports(api, session, world):
    w = world
    veste, comment, author_id, reporters, mod = w.veste, w.comment, w.author_id, w.reporters, w.mod
    for h, _ in reporters:
        await report(api, h, "pcomment", comment["id"], "spam")
    assert (await api.get(f"{API}/market/products/{veste.id}/comments")).json()["items"] == []
    item = (await api.get(f"{API}/moderation/market", headers=mod)).json()["items"][0]
    assert item["status"] == "hidden" and item["report_count"] == 3
    url = f"{API}/moderation/market/pcomment/{comment['id']}/decision"
    r = await api.post(url, json={"action": "dismiss", "reason": "Rien d'anormal."}, headers=mod)
    assert r.status_code == 200 and r.json()["status"] == "visible"
    assert r.json()["reports_closed"] == 3
    assert len((await api.get(f"{API}/market/products/{veste.id}/comments")).json()["items"]) == 1
    assert "content.restored" in await kinds(session, author_id)
    for _, rid in reporters:
        assert await kinds(session, rid) == ["content.report_decided"]  # once each
    r = await api.post(url, json={"action": "dismiss"}, headers=mod)
    assert r.status_code == 409 and code(r) == "no_open_reports"
    again = await session.scalars(select(ContentReport).where(ContentReport.status == "open"))
    assert list(again) == []


async def test_a_product_is_only_dismissed_here(api, session, world):
    w = world
    shop, veste, reporters, mod = w.shop, w.veste, w.reporters, w.mod
    (r1, _), _, _ = reporters
    await report(api, r1, "product", veste.id, "other", "Photos qui ne correspondent pas")
    url = f"{API}/moderation/market/product/{veste.id}/decision"
    r = await api.post(url, json={"action": "remove", "reason": "Photos trompeuses."}, headers=mod)
    assert r.status_code == 409 and code(r) == "use_product_removal"
    r = await api.post(
        url, json={"action": "dismiss", "reason": "Les photos sont conformes."}, headers=mod
    )
    assert r.status_code == 200 and r.json()["status"] == "published"
    assert r.json()["reports_closed"] == 1
    assert (await api.get(f"{API}/market/products/{veste.id}")).status_code == 200  # still on sale
    assert await kinds(session, shop.user_id) == [
        "product.comment"
    ]  # the store is not told of reports


async def test_nobody_decides_on_their_own_content(api, session, signup, verified_stores):
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    veste = await make_product(session, shop.profile.id, shop.user_id, name="Veste")
    mod, _ = await staff(signup, session, "22000777")
    r = await api.post(
        f"{API}/market/products/{veste.id}/comments", json={"body": "Mon propre avis"}, headers=mod
    )
    assert r.status_code == 201
    reporter, _ = await buyer(session, signup)
    await report(api, reporter, "pcomment", r.json()["id"])
    url = f"{API}/moderation/market/pcomment/{r.json()['id']}/decision"
    r2 = await api.post(url, json={"action": "dismiss"}, headers=mod)
    assert r2.status_code == 403 and code(r2) == "own_content"
    item = (await api.get(f"{API}/moderation/market", headers=mod)).json()["items"][0]
    assert item["can_decide"] is False and item["cannot_decide_reason"] == "own_content"
