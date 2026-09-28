import pytest
from sqlalchemy import update

from app.models.users import User
from app.services.trust_score import TrustScoreService
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

STORE = "https://www.instagram.com/chic.store.tn/"
REPORTERS = ["22111111", "22222222", "22333333"]
MOD = "22000002"


@pytest.fixture
async def mod(signup, session):
    _, user_id = await signup(MOD)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    headers, _ = await signup(MOD)
    return headers


async def signup_on_device(api, sms, phone, device_key):
    await api.post("/api/v1/auth/otp/request", json={"phone": phone})
    r = await api.post(
        "/api/v1/auth/otp/verify",
        json={"phone": phone, "code": sms.last_code(), "device_key": device_key},
    )
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def report_and_approve(api, mod, headers):
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": STORE})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=headers)).json()["id"]
    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/approve", json={}, headers=mod)
    assert r.status_code == 200, r.text
    return claim_id


async def store_tier(api):
    r = await api.post("/api/v1/lookup/store", json={"url": STORE})
    body = r.json()["claims_by_buyers"]
    assert "score" not in r.text  # never public
    return body["tier"]


async def test_single_report(api, signup, mod, session):
    buyer, _ = await signup(REPORTERS[0])
    claim_id = await report_and_approve(api, mod, buyer)
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    await session.commit()
    assert row.tier == "single_report" and 0 < row.score < 40
    assert await store_tier(api) == "single_report"


async def test_accounts_on_one_device_count_once(api, sms, mod, session):
    for phone in REPORTERS:
        headers = await signup_on_device(api, sms, phone, "same-phone-device-000001")
        claim_id = await report_and_approve(api, mod, headers)
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    assert row.breakdown["independent_groups"] == 1
    assert row.tier == "single_report"


async def test_corroborated_needs_moderator_confirmation(api, sms, mod, session):
    for i, phone in enumerate(REPORTERS):
        headers = await signup_on_device(api, sms, phone, f"independent-device-{i:06d}")
        claim_id = await report_and_approve(api, mod, headers)
    svc = TrustScoreService(session)
    row = await svc.recompute_for_claim(claim_id)
    await session.commit()
    assert row.breakdown["independent_groups"] == 3 and row.score >= 40
    assert (row.tier, row.proposed_tier) == ("multiple_reports", "corroborated")
    assert await store_tier(api) == "multiple_reports"  # not until confirmed

    [pending] = (await api.get("/api/v1/moderation/scores/pending", headers=mod)).json()
    r = await api.post(
        f"/api/v1/moderation/scores/{pending['cluster_id']}/seller/confirm", headers=mod
    )
    assert r.json()["tier"] == "corroborated"
    assert await store_tier(api) == "corroborated"

    # Recomputing keeps it (already confirmed) while the evidence still supports it.
    row = await svc.recompute_for_claim(claim_id)
    assert row.tier == "corroborated"


async def test_staff_sees_breakdown(api, signup, mod):
    buyer, _ = await signup(REPORTERS[0])
    claim_id = await report_and_approve(api, mod, buyer)
    body = (await api.get(f"/api/v1/moderation/claims/{claim_id}/score", headers=mod)).json()
    assert body["score_version"] == "v1"
    [detail] = body["breakdown"]["claims"]
    assert detail["claim_id"] == claim_id and detail["weight"] > 0
    assert body["breakdown"]["params"]["saturation"] == 2.0


async def test_dismissed_claim_drops_out(api, signup, mod, session):
    buyer, _ = await signup(REPORTERS[0])
    claim_id = await report_and_approve(api, mod, buyer)
    await api.post(
        f"/api/v1/moderation/claims/{claim_id}/outcome",
        json={"outcome": "dismissed_manipulated", "reason": "Edited screenshot, fonts differ."},
        headers=mod,
    )
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    assert (row.tier, row.score) == ("no_reports", 0.0)
