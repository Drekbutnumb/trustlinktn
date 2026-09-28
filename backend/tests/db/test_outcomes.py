import pytest
from sqlalchemy import update

from app.models.claims import Claim
from app.models.users import User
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
        .where(Claim.id == claim_id)
        .values(status="awaiting_response", visibility="public")
    )
    await session.commit()


async def propose(api, headers, claim_id, outcome="refunded"):
    return await api.post(
        f"/api/v1/claims/{claim_id}/resolutions",
        json={"outcome": outcome, "note": "Refund sent on D17"},
        headers=headers,
    )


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
    buyer, _, claim_id = parties
    await approve(session, claim_id)
    body = {"outcome": "contradicted", "reason": "Tracking shows the parcel was delivered."}

    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/outcome", json=body, headers=buyer)
    assert r.status_code == 403

    mod, mod_id = await signup(MOD)
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/outcome", json=body, headers=mod)
    assert r.status_code == 200
    assert (r.json()["status"], r.json()["outcome"]) == ("closed_by_moderation", "contradicted")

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
