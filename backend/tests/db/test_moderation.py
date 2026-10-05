import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.claims import Claim, Evidence
from app.models.images import Notification
from app.models.system import AuditLog, OutboxJob
from app.models.users import User
from app.services.messaging import Notifier
from app.services.moderation import ModerationService, find_label_words
from app.services.notifications import notify_claim_approved
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids, upload
from tests.images import make_image

BUYER, SELLER, MOD1, MOD2 = "22111111", "98765432", "22000002", "22000003"
STORE = "https://www.instagram.com/chic.store.tn/"


async def staff(signup, session, phone):
    _, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    headers, _ = await signup(phone)
    return headers, user_id


@pytest.fixture
async def mods(signup, session):
    return await staff(signup, session, MOD1), await staff(signup, session, MOD2)


async def file(api, headers, target=None, real=False, **extra):
    """real=True: real images (they can be blurred and published)."""
    if not real:
        ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    else:
        ids = []
        for i, kind in enumerate(DIFFERENT_PRODUCT):
            r = await upload(api, headers, kind, data=make_image(seed=i + 1))
            assert r.status_code == 200, r.text
            ids.append(r.json()["id"])
    body = claim_body(ids, target=target or {"type": "phone", "value": SELLER}, **extra)
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def processed(session):
    """The worker isn't running in tests: mark every upload as processed (no boxes)."""
    await session.execute(update(Evidence).values(processing_status="done"))
    await session.commit()


async def reviewed(session):
    """Test uploads aren't real images: mark them processed and already published
    (reviewed copy = the file itself), so approving doesn't wait for a blur review."""
    await session.execute(
        update(Evidence).values(
            processing_status="done",
            redacted_key=func.coalesce(Evidence.redacted_key, Evidence.storage_key),
        )
    )
    await session.commit()


async def approve(api, mod, session, claim_id):
    await reviewed(session)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    return r


async def test_queue_and_case(api, signup, mods):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    [item] = (await api.get("/api/v1/moderation/claims", headers=mod)).json()
    assert item["claim"]["id"] == claim_id
    assert (item["evidence_count"], item["assigned"]) == (3, False)

    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert case["reporter"]["claims_by_status"] == {"submitted": 1}
    assert case["target"]["type"] == "phone" and case["target"]["display"] == "+216 •••••432"
    [item] = (await api.get("/api/v1/moderation/claims?mine=true", headers=mod)).json()
    assert item["assigned_to_me"] is True


async def test_assignment_prevents_double_review(api, signup, mods, session):
    (mod1, _), (mod2, _) = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod1)
    r = await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod2)
    assert r.status_code == 409 and r.json()["error"]["code"] == "assigned_to_other"

    await session.execute(update(Claim).values(assigned_at=datetime.now(UTC) - timedelta(hours=1)))
    await session.commit()
    assert (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod2)).status_code == 200


async def test_approve(api, signup, mods, session):
    (mod, mod_id), _ = mods
    buyer, buyer_id = await signup(BUYER)
    _, seller_id = await signup(SELLER)
    claim_id = await file(api, buyer, real=True)
    await processed(session)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["visibility"]) == ("awaiting_response", "public")
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    days = (claim.response_deadline - datetime.now(UTC)).days
    assert days in (9, 10) and str(claim.reviewed_by) == mod_id  # the type's own window
    assert (
        await session.scalar(select(func.count()).where(OutboxJob.job_type == "claim.approved"))
        == 1
    )
    assert await session.scalar(select(func.count()).where(AuditLog.action == "claim.approve")) == 1
    # Both parties get an in-app notification (ids only).
    notes = (
        await session.execute(
            select(Notification.user_id, Notification.kind).where(
                Notification.kind == "claim.approved"
            )
        )
    ).all()
    assert sorted((str(u), k) for u, k in notes) == sorted(
        [(buyer_id, "claim.approved"), (seller_id, "claim.approved")]
    )
    # No blurred copies are needed: the reported side sees the originals.
    keys = [ev.redacted_key for ev in await session.scalars(select(Evidence))]
    assert len(keys) == 3 and all(k is None for k in keys)

    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.json()["error"]["code"] == "claim_not_open"


async def test_approve_needs_target_confirmation(api, signup, mods, session):
    """The reported side sees the evidence after approval, so the moderator confirms the
    reported number/store is really in it (a mistyped number would reach a stranger)."""
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, real=True)
    url = f"/api/v1/moderation/claims/{claim_id}/approve"
    r = await api.post(url, json={}, headers=mod)
    assert r.status_code == 422 and r.json()["error"]["code"] == "confirm_target"
    assert (await session.get(Claim, claim_id)).status == "submitted"
    # No blur review needed: blurring is an optional tool.
    r = await api.post(url, json={"target_confirmed": True}, headers=mod)
    assert r.status_code == 200, r.text


async def test_approve_and_classify_free_form_claim(api, signup, mods, session):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, type=None, title="Paid deposit, seller vanished")
    await reviewed(session)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"type": "refused_on_delivery", "target_confirmed": True},
        headers=mod,
    )
    assert r.json()["error"]["code"] == "invalid_direction"
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={
            "type": "paid_not_received",
            "note": "Receipt amount matches the claim",
            "target_confirmed": True,
        },
        headers=mod,
    )
    assert (r.json()["type"], r.json()["classified_by"]) == ("paid_not_received", "moderator")


async def test_notes_are_staff_only(api, signup, mods):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/notes",
        json={"text": "Same listing photo as claim #12"},
        headers=mod,
    )
    assert r.status_code == 201
    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert [e["entry_type"] for e in case["entries"]] == ["opening", "moderator_note"]
    seen = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()
    assert [e["entry_type"] for e in seen["entries"]] == ["opening"]


async def test_hide_abusive_reply(api, signup, mods, session):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await approve(api, mod, session, claim_id)
    seller, _ = await signup(SELLER)
    proof = await evidence_ids(api, seller, "tracking_screenshot")
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={
            "entry_type": "response",
            "text": "Insults instead of an answer",
            "evidence_ids": proof,
        },
        headers=seller,
    )
    entries = r.json()["entries"]
    opening, response = entries[0]["id"], entries[-1]["id"]
    r = await api.post(
        f"/api/v1/moderation/entries/{opening}/hide", json={"reason": "abusive"}, headers=mod
    )
    assert r.json()["error"]["code"] == "cannot_hide_opening"
    r = await api.post(
        f"/api/v1/moderation/entries/{response}/hide", json={"reason": "insults"}, headers=mod
    )
    assert r.status_code == 204
    seen = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()
    assert [e["entry_type"] for e in seen["entries"]] == ["opening"]
    # Its only answer is hidden: the claim waits for an answer again.
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    assert claim.status == "awaiting_response"
    assert claim.response_deadline > datetime.now(UTC) + timedelta(hours=47)
    jobs = await session.scalars(select(OutboxJob.job_type))
    assert "claim.entry_added" in list(jobs)


async def test_queue_stages(api, signup, mods, session):
    (mod, _), _ = mods
    buyer, buyer_id = await signup(BUYER)
    weak = await file(api, buyer, target={"type": "phone", "value": "55123456"})
    answered = await file(api, buyer)

    # Ask for more evidence instead of dismissing: the claim waits for the claimant.
    r = await api.post(
        f"/api/v1/moderation/claims/{weak}/request-evidence",
        json={"note": "Add the chat where the price was agreed."},
        headers=mod,
    )
    assert r.status_code == 200 and r.json()["status"] == "submitted"
    queue = (await api.get("/api/v1/moderation/claims", headers=mod)).json()
    assert [i["claim"]["id"] for i in queue] == [answered]
    [item] = (
        await api.get("/api/v1/moderation/claims?stage=evidence_requested", headers=mod)
    ).json()
    assert item["claim"]["id"] == weak
    assert item["more_evidence_note"] == "Add the chat where the price was agreed."
    note = await session.scalar(select(Notification).where(Notification.user_id == buyer_id))
    assert (note.kind, note.payload) == ("claim.evidence_requested", {"claim_id": weak})
    logged = await session.scalar(
        select(AuditLog).where(AuditLog.action == "claim.request_evidence")
    )
    assert logged.target_id == weak

    # Answered claims show in the disputed stage (a moderator records the outcome).
    await approve(api, mod, session, answered)
    seller, _ = await signup(SELLER)
    proof = await evidence_ids(api, seller, "tracking_screenshot")
    r = await api.post(
        f"/api/v1/claims/{answered}/entries",
        json={"entry_type": "response", "text": "Delivered, see tracking", "evidence_ids": proof},
        headers=seller,
    )
    assert r.status_code in (200, 201), r.text
    [item] = (await api.get("/api/v1/moderation/claims?stage=disputed", headers=mod)).json()
    assert item["claim"]["id"] == answered
    r = await api.get("/api/v1/moderation/claims?stage=closed", headers=mod)
    assert r.status_code == 422


async def test_label_words_flagged(api, signup, mods):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(
        api, buyer, title="Scammer took my deposit", text="C'est un escroc, nassab kbir."
    )
    [item] = (await api.get("/api/v1/moderation/claims", headers=mod)).json()
    assert item["label_words_found"] == ["scammer", "escroc", "nassab"]
    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert case["label_words_found"] == ["scammer", "escroc", "nassab"]


def test_find_label_words():
    words = ["scam", "scammer", "voleur", "نصاب"]
    assert find_label_words(["Scammers everywhere", "a SCAM"], words) == ["scammers", "scam"]
    assert find_label_words(["Received the wrong size"], words) == []
    assert find_label_words(["hada النصاب"], words) == ["نصاب"]


async def test_moderator_cannot_review_claim_against_them(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    mod, _ = await staff(signup, session, SELLER)  # the reported number is a moderator
    assert (await api.get("/api/v1/moderation/claims", headers=mod)).json() == []
    r = await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)
    assert r.json()["error"]["code"] == "conflict_of_interest"


# ---------- AI fast-track: final review and re-check (routes) ----------


async def fast_tracked(session, claim_id):
    """What the AI pipeline does once the evidence checks pass (services/ai/fasttrack.py)."""
    checks = {"version": "checks@v1", "confidence": 0.95, "decision": "fast_tracked"}
    claim = await ModerationService(session, get_crypto()).fast_track(
        uuid.UUID(str(claim_id)), 0.95, {**checks, "reasons": [], "checks": []}
    )
    assert claim is not None
    await session.commit()


async def test_final_review_routes(api, signup, mods, session):
    (mod, mod_id), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await fast_tracked(session, claim_id)
    url = f"/api/v1/moderation/claims/{claim_id}/final-review"

    # Staff only, never a party to the claim; unknown claim = 404; decisions are fixed.
    r = await api.get("/api/v1/moderation/claims?stage=final_review", headers=buyer)
    assert r.status_code == 403
    r = await api.post(url, json={"decision": "confirm"}, headers=buyer)
    assert r.status_code == 403 and r.json()["error"]["code"] == "forbidden"
    party, _ = await staff(signup, session, SELLER)  # the reported number is a moderator
    r = await api.post(url, json={"decision": "confirm"}, headers=party)
    assert r.json()["error"]["code"] == "conflict_of_interest"
    r = await api.get("/api/v1/moderation/claims?stage=final_review", headers=party)
    assert r.json() == []
    r = await api.post(
        f"/api/v1/moderation/claims/{uuid.uuid4()}/final-review",
        json={"decision": "confirm"},
        headers=mod,
    )
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    r = await api.post(url, json={"decision": "maybe"}, headers=mod)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"

    # Waits in its own stage (not the intake queue), with its fast-track state.
    assert (await api.get("/api/v1/moderation/claims", headers=mod)).json() == []
    [item] = (await api.get("/api/v1/moderation/claims?stage=final_review", headers=mod)).json()
    assert item["claim"]["id"] == claim_id
    assert item["fast_track"]["final_review_pending"] is True
    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert case["fast_track"]["final_review_pending"] is True
    assert case["ai_checks"]["decision"] == "fast_tracked"

    r = await api.post(url, json={"decision": "confirm", "reason": "Checked it."}, headers=mod)
    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["visibility"]) == ("awaiting_response", "public")
    claim = await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)
    assert str(claim.reviewed_by) == mod_id
    logged = await session.scalar(
        select(AuditLog).where(AuditLog.action == "claim.final_review.confirm")
    )
    assert logged.target_id == claim_id
    assert (await api.get("/api/v1/moderation/claims?stage=final_review", headers=mod)).json() == []
    r = await api.post(url, json={"decision": "confirm"}, headers=mod)
    assert r.json()["error"]["code"] == "not_in_final_review"


async def test_final_review_pull_back(api, signup, mods, session):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await fast_tracked(session, claim_id)
    url = f"/api/v1/moderation/claims/{claim_id}/final-review"
    r = await api.post(url, json={"decision": "pull_back", "reason": "short"}, headers=mod)
    assert r.status_code == 422 and r.json()["error"]["code"] == "reason_required"
    reason = "The chat shows another number."
    r = await api.post(url, json={"decision": "pull_back", "reason": reason}, headers=mod)
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["status"], body["visibility"], body["outcome"]) == (
        "removed_by_moderation",
        "private",
        None,  # not a dismissal
    )


async def test_ai_recheck_route(api, signup, mods, session, monkeypatch):
    from app.services.ai import internal

    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)

    async def fixed(session, text, **kw):  # the claim-type model is pinned here
        return internal.Prediction("different_product", 0.91, ["plastic"], "t@v1")

    monkeypatch.setattr(internal, "classify_claim_type", fixed)
    url = f"/api/v1/moderation/claims/{claim_id}/ai-checks"
    assert (await api.post(url, headers=buyer)).status_code == 403
    r = await api.post(f"/api/v1/moderation/claims/{uuid.uuid4()}/ai-checks", headers=mod)
    assert r.status_code == 404

    r = await api.post(url, headers=mod)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["decision"] == "rechecked"
    assert "target_in_evidence" in {c["code"] for c in body["checks"]}
    claim = await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)
    assert claim.status == "submitted" and claim.fast_tracked_at is None  # never fast-tracks
    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert case["ai_checks"]["decision"] == "rechecked"
    assert await session.scalar(select(func.count()).where(AuditLog.action == "claim.ai_recheck"))

    monkeypatch.setattr(get_settings(), "ai_enabled", False)
    r = await api.post(url, headers=mod)
    assert r.status_code == 400 and r.json()["error"]["code"] == "ai_disabled"


async def test_dismissal_is_audited_and_releases_claim(api, signup, mods, session):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/outcome",
        json={"outcome": "dismissed_insufficient", "reason": "Only one blurry screenshot."},
        headers=mod,
    )
    assert r.json()["status"] == "removed_by_moderation"
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    assert claim.assigned_to is None and claim.reviewed_by is not None
    logged = await session.scalar(select(AuditLog).where(AuditLog.action == "claim.outcome"))
    assert logged.detail["outcome"] == "dismissed_insufficient"


# ---------- notification ----------


async def test_reported_number_is_notified(api, signup, mods, session, sms):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await approve(api, mod, session, claim_id)
    assert (
        await notify_claim_approved(session, Notifier(sms, None), get_crypto(), claim_id) == "sms"
    )
    phone, message = sms.sent[-1]
    assert phone == "+21698765432"
    assert "réclamation" in message and "arnaque" not in message.lower()


async def test_verified_store_owner_is_notified(api, signup, mods, session, sms, verified_stores):
    (mod, _), _ = mods
    _, owner_id = await signup(SELLER)
    profile = await verified_stores.add(owner_id)
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, target={"type": "profile", "value": profile.url})
    await approve(api, mod, session, claim_id)
    assert (
        await notify_claim_approved(session, Notifier(sms, None), get_crypto(), claim_id) == "sms"
    )
    assert sms.sent[-1][0] == "+21698765432"


async def test_unverified_store_has_no_contact(api, signup, mods, session, sms):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, target={"type": "profile", "value": STORE})
    await approve(api, mod, session, claim_id)
    assert (
        await notify_claim_approved(session, Notifier(sms, None), get_crypto(), claim_id)
        == "no_contact"
    )
