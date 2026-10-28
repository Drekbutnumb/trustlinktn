import re

from sqlalchemy import or_, select, text

from app.demo.moderation import DELETED_ACCOUNT, build_moderation
from app.demo.seed import DEMO_CARRIER, Seeder
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.commerce import Carrier, Order
from app.models.community import Comment, ContentReport, Post
from app.models.messaging import Ticket
from app.storage import create_s3_client

API = "/api/v1"
ADMIN_EMAIL = "extra.admin@exemple.tn"

QUEUES = [
    ("moderator", "/moderation/claims", {"stage": "submitted"}, "new claims"),
    ("moderator", "/moderation/claims", {"stage": "submitted", "mine": "true"}, "assigned to me"),
    ("moderator", "/moderation/claims", {"stage": "evidence_requested"}, "evidence asked"),
    ("moderator", "/moderation/claims", {"stage": "final_review"}, "fast-tracked"),
    ("moderator", "/moderation/claims", {"stage": "disputed"}, "both sides answered"),
    ("moderator", "/moderation/evidence/to-review", {}, "evidence to review"),
    ("moderator", "/admin/tickets", {}, "tickets"),
    ("moderator", "/admin/tickets", {"status": "open"}, "open tickets"),
    ("moderator", "/moderation/market", {}, "Marché reports"),
    ("moderator", "/admin/products/review", {}, "products to review"),
    ("moderator", "/moderation/content", {}, "community reports"),
    ("admin", "/admin/community-proposals", {}, "community proposals"),
    ("moderator", "/moderation/review-photos", {}, "review photos"),
    ("moderator", "/moderation/ratings", {}, "ratings to check"),
    ("moderator", "/moderation/ownership", {}, "stores to verify"),
    ("moderator", "/moderation/appeals", {}, "appeals"),
    ("moderator", "/moderation/scores/pending", {}, "top tiers to confirm"),
    ("moderator", "/ai/admin/predictions", {}, "AI predictions"),
    ("moderator", "/ai/admin/watcher", {}, "open watcher alerts"),
    ("moderator", "/ai/admin/glossary", {}, "glossary"),
    ("moderator", "/ai/admin/glossary", {"active": "false"}, "words to confirm"),
    ("admin", "/admin/jobs", {"state": "all"}, "background jobs"),
    ("admin", "/admin/audit", {}, "audit log"),
]


def _items(body) -> list:
    return body["items"] if isinstance(body, dict) else body


async def test_every_staff_queue_holds_items(api, signup, sms, session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(admin_emails=[ADMIN_EMAIL])
    await session.execute(text("TRUNCATE outbox"))
    await build_moderation(seeder)
    await session.commit()
    assert not seeder.mismatches, seeder.mismatches

    heads = {}
    for who in ("moderator", "moderator2"):
        r = await api.post(f"{API}/dev/login-as", json={"key": who})
        assert r.status_code == 200, r.text
        heads[who] = {"Authorization": f"Bearer {r.json()['access_token']}"}
    heads["admin"], _ = await signup(ADMIN_EMAIL)

    async def get(who: str, path: str, **params):
        r = await api.get(f"{API}{path}", headers=heads[who], params=params)
        assert r.status_code == 200, f"{path} {params} as {who}: {r.status_code} {r.text[:300]}"
        return r.json()

    short = []
    for who, path, params, what in QUEUES:
        n = len(_items(await get(who, path, **params)))
        if n < 2:
            short.append(f"{what} ({path} {params}): {n}")
    assert not short, "queues with fewer than 2 items:\n" + "\n".join(short)

    found = await get(
        "moderator", "/moderation/identity/suggestions", reason="found_in_evidence", limit=50
    )
    assert found["total"] >= 3, found
    flags = await get("moderator", "/moderation/buyer-reports/flags")
    assert flags["open"] >= 1
    assert any(f["account"]["nickname"] == "sami.v" for f in flags["items"])
    code = next(v for k, v in seeder.cheat if k.startswith("Moderator scene M20: trace"))
    r = await api.post(
        f"{API}/moderation/buyer-reports/trace", json={"code": code}, headers=heads["moderator"]
    )
    assert r.status_code == 200 and r.json()["found"], r.text
    assert r.json()["account"]["nickname"] == "sami.v" and r.json()["flag_id"]

    mine = await get("moderator", "/moderation/claims", stage="submitted", mine="true")
    assert all(i["assigned_to_me"] for i in mine)
    new = await get("moderator", "/moderation/claims", stage="submitted")
    assert sum(1 for i in new if i["reused_evidence"]) >= 2

    masked = seeder.evidence_of[
        await session.scalar(select(Claim.id).where(Claim.title.like("Bracelet doré%")))
    ][0]
    review = await get("moderator", f"/moderation/evidence/{masked}")
    assert len([m for m in review["reporter_masks"] if m["decision"] is None]) == 2
    queue = await get("moderator", "/moderation/evidence/to-review")
    assert any(i["evidence"]["id"] == str(masked) and i["suggested_boxes"] >= 2 for i in queue)

    stats = await get("moderator", "/moderation/content/stats")
    assert stats["auto_hidden"] >= 1 and stats["open_items"] >= 4

    appeals = await get("moderator", "/moderation/appeals")
    assert {a["target_type"] for a in appeals} >= {"claim_outcome", "sanction"}
    sanction_appeal = next(a for a in appeals if a["target_type"] == "sanction")
    theirs = await get("moderator2", "/moderation/appeals")
    assert sanction_appeal["id"] not in {a["id"] for a in theirs}

    user = await get("moderator", f"/moderation/users/{sanction_appeal['appellant_id']}")
    assert user["active_sanctions"] == ["filing_suspended"]
    assert [s["lifted_at"] is not None for s in user["sanctions"]].count(True) == 1
    assert len(user["sanctions"]) == 2

    tickets = _items(await get("moderator", "/admin/tickets"))
    assigned = [t["assigned_to"] for t in tickets if t["assigned_to"]]
    assert len(assigned) >= 2

    kinds = {a["kind"] for a in _items(await get("moderator", "/ai/admin/watcher"))}
    assert {"claim_spike", "outbox_failing", "claims_backlog"} <= kinds, kinds
    assert len(await get("admin", "/admin/jobs", state="failing")) == 1
    assert len(await get("admin", "/admin/jobs", state="parked")) == 1
    actions = {a["action"] for a in await get("admin", "/admin/audit", limit=200)}
    assert any(a.startswith("sanction.lift") for a in actions), actions

    await _report_after_comment(session)
    await _no_real_carrier_in_disputes(session)
    await _name_box(api, heads, get, session, seeder)
    await _order_message(api, heads, get)
    await _deleted_account(api, heads, get, sms, signup, seeder)


async def _report_after_comment(session) -> None:
    ticket = await session.scalar(select(Ticket).where(Ticket.number == "T-2041"))
    comment = await session.get(Comment, ticket.target_id)
    report = await session.get(ContentReport, ticket.content_report_id)
    post = await session.get(Post, comment.post_id)
    assert post.created_at < comment.created_at < report.created_at
    assert comment.removed_at == report.decided_at and report.decided_at > report.created_at


async def _no_real_carrier_in_disputes(session) -> None:
    real = [c for c in await session.scalars(select(Carrier).where(Carrier.code != DEMO_CARRIER))]
    words = sorted({c.name for c in real} | {c.code.replace("_", " ") for c in real}, key=len)
    pattern = re.compile(r"\b(" + "|".join(re.escape(x) for x in words) + r")\b", re.IGNORECASE)
    texts: list[tuple[str, str]] = []
    for claim in await session.scalars(select(Claim)):
        assert claim.carrier_code in (None, DEMO_CARRIER), claim.title
        texts += [(claim.title, claim.title)]
        for value in (claim.outcome_reason, claim.more_evidence_note):
            texts += [(claim.title, value)] if value else []
        texts += [(claim.title, str(step.get("event", ""))) for step in claim.timeline or []]
    for title, entry in (
        await session.execute(
            select(Claim.title, ClaimEntry.text).join(ClaimEntry, ClaimEntry.claim_id == Claim.id)
        )
    ).all():
        texts.append((title, entry))
    for title, ocr in (
        await session.execute(
            select(Claim.title, Evidence.ocr_text)
            .join(ClaimEntry, ClaimEntry.claim_id == Claim.id)
            .join(Evidence, Evidence.entry_id == ClaimEntry.id)
            .where(Evidence.ocr_text.is_not(None))
        )
    ).all():
        texts.append((title, ocr))
    found = [(title, m.group(0)) for title, value in texts if (m := pattern.search(value or ""))]
    assert not found, found
    linked = await session.scalars(
        select(Order)
        .join(Claim, Claim.order_id == Order.id)
        .where(or_(Order.carrier_code.is_not(None), Order.delivery_company.is_not(None)))
    )
    for order in linked:
        assert order.carrier_code in (None, DEMO_CARRIER), order.reference
        assert not pattern.search(order.delivery_company or ""), order.reference


async def _name_box(api, heads, get, session, seeder) -> None:
    claim_id = await session.scalar(select(Claim.id).where(Claim.title.like("Chaussures reçues%")))
    chat = seeder.evidence_of[claim_id][1]
    queue = await get("moderator", "/moderation/evidence/to-review", limit=200)
    assert any(i["evidence"]["id"] == str(chat) for i in queue)
    review = await get("moderator", f"/moderation/evidence/{chat}")
    names = [b for b in review["redactions"] if b["label"] == "name"]
    assert names and all(b["source"] == "ai" and b["status"] == "suggested" for b in names)
    r = await api.post(
        f"{API}/moderation/redactions/{names[0]['id']}/decision",
        json={"status": "confirmed"},
        headers=heads["moderator"],
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "confirmed" and r.json()["label"] == "name"


async def _order_message(api, heads, get) -> None:
    rows = _items(await get("moderator", "/admin/tickets", subject="message", limit=50))
    [ticket] = [t for t in rows if t["number"] == "T-2054"]
    detail = await get("moderator", f"/admin/tickets/{ticket['id']}")
    conversation = detail["conversation"]
    assert conversation["kind"] == "order" and conversation["order_reference"]
    [flagged] = [m for m in conversation["messages"] if m["flagged"]]
    assert flagged["id"] == conversation["flagged_message_id"]
    assert flagged["side"] == "store" and flagged["pay_first"] and not flagged["removed"]
    r = await api.post(
        f"{API}/admin/conversations/messages/{flagged['id']}/remove",
        json={"reason": "Demande de paiement avant la livraison : le Marché se paie au livreur."},
        headers=heads["moderator"],
    )
    assert r.status_code == 200, r.text
    detail = await get("moderator", f"/admin/tickets/{ticket['id']}")
    [after] = [m for m in detail["conversation"]["messages"] if m["id"] == flagged["id"]]
    assert after["removed"] is True


async def _deleted_account(api, heads, get, sms, signup, seeder) -> None:
    phone = DELETED_ACCOUNT[1]
    deleted = seeder.users[DELETED_ACCOUNT[0]]
    rows = _items(await get("moderator", "/admin/tickets", subject="account", limit=50))
    assert any(t["number"] == "T-2055" for t in rows)
    account = await get("moderator", f"/moderation/users/{deleted.id}")
    assert account["status"] == "deleted"
    r = await api.post(f"{API}/admin/users/find", json={"phone": phone}, headers=heads["admin"])
    assert r.status_code == 200 and r.json()["id"] == str(deleted.id), r.text

    r = await api.post(f"{API}/auth/signup/start", json={"phone": phone})
    assert r.status_code == 202, r.text
    r = await api.post(
        f"{API}/auth/signup/verify-phone", json={"phone": phone, "code": sms.last_code()}
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "phone_account_deleted", r.text

    r = await api.post(
        f"{API}/moderation/users/{deleted.id}/free-phone",
        json={"reason": "Numéro réattribué par l'opérateur : ticket T-2055 vérifié."},
        headers=heads["moderator"],
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"user_id": str(deleted.id), "phone_free": True}
    _, new_id = await signup(phone)
    assert new_id != str(deleted.id)
    assert (await get("moderator", f"/moderation/users/{deleted.id}"))["status"] == "deleted"
    r = await api.post(
        f"{API}/moderation/users/{deleted.id}/free-phone",
        json={"reason": "Deuxième demande pour le même numéro."},
        headers=heads["moderator"],
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "phone_already_free", r.text
