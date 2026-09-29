from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.system import AuditLog, OutboxJob
from app.models.users import User
from app.services.messaging import Notifier
from app.services.notifications import notify_claim_approved
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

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


async def file(api, headers, target=None, **extra):
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target=target or {"type": "phone", "value": SELLER}, **extra)
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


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
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/approve", json={}, headers=mod)
    assert r.status_code == 200
    assert (r.json()["status"], r.json()["visibility"]) == ("awaiting_response", "public")
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    days = (claim.response_deadline - datetime.now(UTC)).days
    assert days in (13, 14) and str(claim.reviewed_by) == mod_id
    assert (
        await session.scalar(select(func.count()).where(OutboxJob.job_type == "claim.approved"))
        == 1
    )
    assert await session.scalar(select(func.count()).where(AuditLog.action == "claim.approve")) == 1

    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/approve", json={}, headers=mod)
    assert r.json()["error"]["code"] == "claim_not_open"


async def test_approve_and_classify_free_form_claim(api, signup, mods):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, type=None, title="Paid deposit, seller vanished")
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"type": "refused_on_delivery"},
        headers=mod,
    )
    assert r.json()["error"]["code"] == "invalid_direction"
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"type": "paid_not_received", "note": "Receipt amount matches the claim"},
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


async def test_hide_abusive_reply(api, signup, mods):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await api.post(f"/api/v1/moderation/claims/{claim_id}/approve", json={}, headers=mod)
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


async def test_moderator_cannot_review_claim_against_them(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    mod, _ = await staff(signup, session, SELLER)  # the reported number is a moderator
    assert (await api.get("/api/v1/moderation/claims", headers=mod)).json() == []
    r = await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)
    assert r.json()["error"]["code"] == "conflict_of_interest"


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
    await api.post(f"/api/v1/moderation/claims/{claim_id}/approve", json={}, headers=mod)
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
    await api.post(f"/api/v1/moderation/claims/{claim_id}/approve", json={}, headers=mod)
    assert (
        await notify_claim_approved(session, Notifier(sms, None), get_crypto(), claim_id) == "sms"
    )
    assert sms.sent[-1][0] == "+21698765432"


async def test_unverified_store_has_no_contact(api, signup, mods, session, sms):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, target={"type": "profile", "value": STORE})
    await api.post(f"/api/v1/moderation/claims/{claim_id}/approve", json={}, headers=mod)
    assert (
        await notify_claim_approved(session, Notifier(sms, None), get_crypto(), claim_id)
        == "no_contact"
    )
