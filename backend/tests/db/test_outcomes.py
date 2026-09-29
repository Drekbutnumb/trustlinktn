import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models.claims import Claim, ClaimResolution
from app.models.credibility import ReporterCredibility
from app.models.system import OutboxJob
from app.models.users import User
from app.services import maintenance
from app.services.credibility import apply_claim_closed
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

BUYER, SELLER, MOD, STRANGER = "22111111", "98765432", "55123456", "22333333"


@pytest.fixture
async def parties(api, signup, session):
    """A buyer's claim against the seller's number, approved by moderation."""
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()["id"]
    seller, _ = await signup(SELLER)
    return buyer, seller, claim_id


async def approve(session, claim_id):
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(status="awaiting_response", visibility="public")
    )
    await session.commit()


async def propose(api, headers, claim_id, outcome="refunded"):
    return await api.post(
        f"/api/v1/claims/{claim_id}/resolutions",
        json={"outcome": outcome, "note": "Refund sent on D17"},
        headers=headers,
    )


async def notice_kinds(api, headers) -> list[str]:
    return [n["kind"] for n in (await api.get("/api/v1/me/notifications", headers=headers)).json()]


async def make_moderator(signup, session, phone=MOD):
    headers, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    return headers


async def past_deadline(session, claim_id, days_ago=1):
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(
            status="awaiting_response",
            visibility="public",
            response_deadline=datetime.now(UTC) - timedelta(days=days_ago),
        )
    )
    await session.commit()


async def test_outcomes_listed(api):
    codes = {o["code"] for o in (await api.get("/api/v1/claim-outcomes")).json()}
    assert {"refunded", "replaced", "misunderstanding", "contradicted"} <= codes
    assert {"dismissed_insufficient", "dismissed_out_of_scope", "dismissed_manipulated"} <= codes
    assert "dismissed" not in codes  # replaced by the three reasons


async def test_cannot_resolve_before_moderation(api, parties):
    _, seller, claim_id = parties
    r = await propose(api, seller, claim_id)
    assert r.status_code == 409 and r.json()["error"]["code"] == "claim_not_open"


async def test_mutual_resolution(api, parties, session):
    buyer, seller, claim_id = parties
    await approve(session, claim_id)
    resolution = (await propose(api, seller, claim_id)).json()

    # The proposer can't accept their own proposal.
    r = await api.post(
        f"/api/v1/claims/{claim_id}/resolutions/{resolution['id']}/accept", headers=seller
    )
    assert r.status_code == 403

    r = await api.post(
        f"/api/v1/claims/{claim_id}/resolutions/{resolution['id']}/accept", headers=buyer
    )
    assert r.status_code == 200
    assert r.json()["status"] == "resolved_by_agreement"
    assert r.json()["outcome"] == "refunded"


async def test_pending_proposal_must_be_answered_first(api, parties, session):
    buyer, seller, claim_id = parties
    await approve(session, claim_id)
    resolution = (await propose(api, seller, claim_id)).json()
    r = await propose(api, buyer, claim_id, "misunderstanding")
    assert r.json()["error"]["code"] == "resolution_pending"

    r = await api.post(
        f"/api/v1/claims/{claim_id}/resolutions/{resolution['id']}/decline", headers=buyer
    )
    assert r.status_code == 204
    assert (await propose(api, buyer, claim_id, "misunderstanding")).status_code == 201


async def test_outcome_must_fit_direction(api, parties, session):
    _, seller, claim_id = parties
    await approve(session, claim_id)
    r = await propose(api, seller, claim_id, "delivery_fee_paid")  # seller->buyer only
    assert r.json()["error"]["code"] == "invalid_outcome"
    r = await propose(api, seller, claim_id, "dismissed_insufficient")  # moderator-only
    assert r.json()["error"]["code"] == "invalid_outcome"


async def test_strangers_cannot_touch_resolutions(api, parties, signup, session):
    _, _, claim_id = parties
    await approve(session, claim_id)
    stranger, _ = await signup(STRANGER)
    assert (await propose(api, stranger, claim_id)).status_code == 404


async def test_moderator_outcome(api, parties, signup, session):
    buyer, seller, claim_id = parties
    await approve(session, claim_id)
    body = {"outcome": "contradicted", "reason": "Tracking shows the parcel was delivered."}

    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/outcome", json=body, headers=buyer)
    assert r.status_code == 403

    mod, mod_id = await signup(MOD)
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    # "Answered ..." outcomes need an answer first.
    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/outcome", json=body, headers=mod)
    assert r.status_code == 409 and r.json()["error"]["code"] == "not_answered"

    ids = await evidence_ids(api, seller, "tracking_screenshot")
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={"entry_type": "response", "text": "Delivered, see tracking.", "evidence_ids": ids},
        headers=seller,
    )
    assert r.status_code == 201
    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/outcome", json=body, headers=mod)
    assert r.status_code == 200
    assert (r.json()["status"], r.json()["outcome"]) == ("closed_by_moderation", "contradicted")

    # Both parties see the outcome and the written reason, and get a notice.
    seen = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()
    assert seen["outcome_reason"] == body["reason"] and seen["allowed_entry_types"] == []
    for headers in (buyer, seller):
        assert "claim.outcome" in await notice_kinds(api, headers)

    # Recorded once; changes go through appeals.
    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/outcome", json=body, headers=mod)
    assert r.json()["error"]["code"] == "claim_not_open"


async def test_moderator_dismissal(api, parties, signup, session):
    _, _, claim_id = parties
    mod, mod_id = await signup(MOD)
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/outcome",
        json={
            "outcome": "dismissed_manipulated",
            "reason": "Screenshot was edited (status bar time).",
        },
        headers=mod,
    )
    assert r.json()["status"] == "removed_by_moderation"
    assert r.json()["outcome"] == "dismissed_manipulated"


async def test_moderator_cannot_decide_own_claim(api, signup, session):
    mod, mod_id = await signup(MOD)
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    ids = await evidence_ids(api, mod, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=mod)).json()["id"]
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/outcome",
        json={"outcome": "not_contradicted", "reason": "Deciding my own claim here."},
        headers=mod,
    )
    assert r.json()["error"]["code"] == "conflict_of_interest"


async def test_outcomes_show_in_store_side_lookup(api, parties, session):
    buyer, seller, claim_id = parties
    await approve(session, claim_id)
    resolution = (await propose(api, seller, claim_id, "replaced")).json()
    await api.post(
        f"/api/v1/claims/{claim_id}/resolutions/{resolution['id']}/accept", headers=buyer
    )
    body = (await api.post("/api/v1/lookup/phone", json={"phone": SELLER}, headers=buyer)).json()
    assert body["claims_by_buyers"]["by_outcome"] == {"replaced": 1}


# ---------- the other party sees and answers a proposal ----------


async def test_other_party_sees_open_proposal_and_accepts(api, parties, session):
    buyer, seller, claim_id = parties
    await approve(session, claim_id)
    before = (await api.get(f"/api/v1/claims/{claim_id}", headers=seller)).json()
    assert before["can_propose_resolution"] is True and before["open_resolution"] is None
    assert before["allowed_entry_types"] == ["response"]

    assert (await propose(api, buyer, claim_id, "misunderstanding")).status_code == 201
    assert "claim.proposal" in await notice_kinds(api, seller)

    seen = (await api.get(f"/api/v1/claims/{claim_id}", headers=seller)).json()
    proposal = seen["open_resolution"]
    assert (proposal["outcome"], proposal["proposed_role"], proposal["can_answer"]) == (
        "misunderstanding",
        "claimant",
        True,
    )
    assert seen["can_propose_resolution"] is False  # answer the pending one first
    mine = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()
    assert mine["open_resolution"]["can_answer"] is False

    r = await api.post(
        f"/api/v1/claims/{claim_id}/resolutions/{proposal['id']}/accept", headers=seller
    )
    assert r.json()["status"] == "resolved_by_agreement"
    assert "claim.outcome" in await notice_kinds(api, buyer)


# ---------- "Not answered" ----------


async def test_unanswered_skipped_while_respondent_proposal_is_open(api, parties, session):
    buyer, seller, claim_id = parties
    await past_deadline(session, claim_id)
    proposal = (await propose(api, seller, claim_id)).json()
    assert await maintenance.close_unanswered(session) == 0
    await session.commit()

    # The claimant declines: the next run closes it and nothing stays open.
    await api.post(f"/api/v1/claims/{claim_id}/resolutions/{proposal['id']}/decline", headers=buyer)
    await propose(api, buyer, claim_id, "misunderstanding")
    assert await maintenance.close_unanswered(session) == 1
    await session.commit()
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    assert (claim.status, claim.outcome_code) == ("unanswered", "unanswered")
    still_open = await session.scalar(
        select(func.count())
        .select_from(ClaimResolution)
        .where(
            ClaimResolution.claim_id == claim_id,
            ClaimResolution.accepted_at.is_(None),
            ClaimResolution.cancelled_at.is_(None),
        )
    )
    assert still_open == 0
    assert "claim.outcome" in await notice_kinds(api, buyer)


async def test_late_response_reopens_unanswered_claim(api, parties, session, redis):
    buyer, seller, claim_id = parties
    await past_deadline(session, claim_id)
    assert await maintenance.close_unanswered(session) == 1
    await session.commit()
    assert await apply_claim_closed(session, redis, claim_id) == "applied"
    await session.commit()
    buyer_id = (await session.get(Claim, claim_id)).claimant_user_id
    gained = (await session.get(ReporterCredibility, buyer_id)).score

    seen = (await api.get(f"/api/v1/claims/{claim_id}", headers=seller)).json()
    assert seen["status"] == "unanswered" and seen["allowed_entry_types"] == ["response"]
    ids = await evidence_ids(api, seller, "tracking_screenshot")
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={"entry_type": "response", "text": "I learned about it now.", "evidence_ids": ids},
        headers=seller,
    )
    assert r.status_code == 201, r.text
    assert (r.json()["status"], r.json()["outcome"]) == ("disputed", None)

    cred = await session.get(ReporterCredibility, buyer_id)
    await session.refresh(cred)
    assert cred.score < gained  # the "held up" gain is reversed
    reopened = await session.scalar(
        select(func.count()).where(OutboxJob.job_type == "claim.reopened")
    )
    assert reopened == 1
    assert "claim.reopened" in await notice_kinds(api, buyer)


async def test_late_response_refused_when_claimant_filed_again(api, parties, session):
    buyer, seller, claim_id = parties
    await past_deadline(session, claim_id)
    assert await maintenance.close_unanswered(session) == 1
    await session.commit()
    # Closed as "Not answered": the buyer may file a new claim on the same number.
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    r = await api.post("/api/v1/claims", json=body, headers=buyer)
    assert r.status_code == 201, r.text

    # The old claim can't reopen (two open claims on one target): no reply offered.
    seen = (await api.get(f"/api/v1/claims/{claim_id}", headers=seller)).json()
    assert seen["status"] == "unanswered" and seen["allowed_entry_types"] == []
    ids = await evidence_ids(api, seller, "tracking_screenshot")
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={"entry_type": "response", "text": "I learned about it now.", "evidence_ids": ids},
        headers=seller,
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "newer_claim_open"
    claim = await session.get(Claim, uuid.UUID(claim_id))
    await session.refresh(claim)
    assert claim.status == "unanswered"


async def test_moderator_can_correct_system_unanswered(api, parties, signup, session):
    _, _, claim_id = parties
    await past_deadline(session, claim_id)
    await maintenance.close_unanswered(session)
    await session.commit()
    mod = await make_moderator(signup, session)
    url = f"/api/v1/moderation/claims/{claim_id}/outcome"
    r = await api.post(
        url, json={"outcome": "contradicted", "reason": "Nobody answered this one."}, headers=mod
    )
    assert r.json()["error"]["code"] == "not_answered"
    r = await api.post(
        url,
        json={"outcome": "dismissed_manipulated", "reason": "Screenshot edited (clock)."},
        headers=mod,
    )
    assert r.status_code == 200
    assert (r.json()["status"], r.json()["outcome"]) == (
        "removed_by_moderation",
        "dismissed_manipulated",
    )


async def test_deadline_reminder_once(api, parties, session):
    _, seller, claim_id = parties
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(
            status="awaiting_response",
            visibility="public",
            response_deadline=datetime.now(UTC) + timedelta(days=1),
        )
    )
    await session.commit()
    assert await maintenance.remind_deadlines(session) == 1
    await session.commit()
    assert await maintenance.remind_deadlines(session) == 0
    assert (await notice_kinds(api, seller)).count("claim.deadline_soon") == 1
