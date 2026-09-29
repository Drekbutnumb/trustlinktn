import uuid
from datetime import UTC, datetime
from decimal import Decimal

import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim, Evidence
from app.models.commerce import Order
from app.models.credibility import TrustScore
from app.models.users import User
from app.services.identity.service import IdentityService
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


async def report_and_approve(api, mod, session, headers, store=STORE):
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": store})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=headers)).json()["id"]
    # Test uploads aren't real images and the worker isn't running: mark them processed
    # and already published, so approving doesn't wait for a blur review.
    await session.execute(
        update(Evidence).values(
            processing_status="done",
            redacted_key=func.coalesce(Evidence.redacted_key, Evidence.storage_key),
        )
    )
    await session.commit()
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    return claim_id


async def store_tier(api):
    r = await api.post("/api/v1/lookup/store", json={"url": STORE})
    body = r.json()["claims_by_buyers"]
    assert "score" not in r.text  # never public
    return body["tier"]


async def test_single_report(api, signup, mod, session):
    buyer, _ = await signup(REPORTERS[0])
    claim_id = await report_and_approve(api, mod, session, buyer)
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    await session.commit()
    assert row.tier == "single_report" and 0 < row.score < 40
    assert await store_tier(api) == "single_report"


async def test_accounts_on_one_device_count_once(api, sms, mod, session):
    for phone in REPORTERS:
        headers = await signup_on_device(api, sms, phone, "same-phone-device-000001")
        claim_id = await report_and_approve(api, mod, session, headers)
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    assert row.breakdown["independent_groups"] == 1
    assert row.tier == "single_report"


async def test_corroborated_needs_moderator_confirmation(api, sms, mod, session):
    for i, phone in enumerate(REPORTERS):
        headers = await signup_on_device(api, sms, phone, f"independent-device-{i:06d}")
        claim_id = await report_and_approve(api, mod, session, headers)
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


async def test_staff_sees_breakdown(api, signup, mod, session):
    buyer, _ = await signup(REPORTERS[0])
    claim_id = await report_and_approve(api, mod, session, buyer)
    body = (await api.get(f"/api/v1/moderation/claims/{claim_id}/score", headers=mod)).json()
    assert body["score_version"] == "v1"
    [detail] = body["breakdown"]["claims"]
    assert detail["claim_id"] == claim_id and detail["weight"] > 0
    assert body["breakdown"]["params"]["saturation"] == 2.0


async def test_score_of_unknown_claim_is_404(api, signup, mod):
    r = await api.get(f"/api/v1/moderation/claims/{uuid.uuid4()}/score", headers=mod)
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    buyer, _ = await signup(REPORTERS[0])
    r = await api.get(f"/api/v1/moderation/claims/{uuid.uuid4()}/score", headers=buyer)
    assert r.status_code == 403  # staff only, never public


async def test_dismissed_claim_drops_out(api, signup, mod, session):
    buyer, _ = await signup(REPORTERS[0])
    claim_id = await report_and_approve(api, mod, session, buyer)
    await api.post(
        f"/api/v1/moderation/claims/{claim_id}/outcome",
        json={"outcome": "dismissed_manipulated", "reason": "Edited screenshot, fonts differ."},
        headers=mod,
    )
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    assert (row.tier, row.score) == ("no_reports", 0.0)


async def test_moderator_involved_in_the_claims_cannot_confirm(api, sms, mod, session):
    for i, phone in enumerate(REPORTERS):
        headers = await signup_on_device(api, sms, phone, f"independent-device-{i:06d}")
        claim_id = await report_and_approve(api, mod, session, headers)
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    await session.commit()
    assert row.proposed_tier == "corroborated"

    # The last reporter becomes a moderator: they filed one of the claims.
    await session.execute(
        update(User)
        .where(User.id == (await session.get(Claim, claim_id)).claimant_user_id)
        .values(role_code="moderator")
    )
    await session.commit()
    involved = await signup_on_device(api, sms, REPORTERS[2], "independent-device-000002")
    r = await api.post(
        f"/api/v1/moderation/scores/{row.cluster_id}/seller/confirm", headers=involved
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "conflict_of_interest"
    r = await api.post(f"/api/v1/moderation/scores/{row.cluster_id}/seller/confirm", headers=mod)
    assert r.status_code == 200 and r.json()["tier"] == "corroborated"


async def test_delivery_side_top_tier_can_be_confirmed(api, mod):
    r = await api.post(f"/api/v1/moderation/scores/{uuid.uuid4()}/delivery/confirm", headers=mod)
    assert r.status_code == 404  # accepted side, just nothing stored for this id


async def test_order_confirmed_by_the_buyer_is_strength_3(
    api, signup, mod, session, verified_stores
):
    buyer, _ = await signup(REPORTERS[0])
    claim_id = await report_and_approve(api, mod, session, buyer)
    claim = await session.get(Claim, claim_id)
    svc = TrustScoreService(session)
    assert await svc._strength(claim) == 1  # plain screenshots

    _, seller_id = await signup(REPORTERS[1])
    store = await verified_stores.add(seller_id)
    buyer_phone = await IdentityService(session, get_crypto()).find("phone", REPORTERS[0])
    order = Order(
        reference="ORD-TEST01",
        store_profile_id=store.id,
        seller_user_id=seller_id,
        buyer_identifier_id=buyer_phone.id,
        items=[{"name": "bag", "qty": 1, "unit_price": "89.500"}],
        total=Decimal("89.500"),
        confirm_token="test-token-000001",
    )
    session.add(order)
    await session.flush()
    claim.order_id = order.id
    await session.commit()
    assert await svc._strength(claim) == 1  # recorded by the store only
    order.buyer_confirmed_at = datetime.now(UTC)
    await session.commit()
    assert await svc._strength(claim) == 3  # both sides confirmed the order


async def test_scores_follow_the_claims_after_a_merge(api, sms, mod, session):
    other = "https://www.instagram.com/chic.store.tn.new/"
    first = await signup_on_device(api, sms, REPORTERS[0], "independent-device-000000")
    c1 = await report_and_approve(api, mod, session, first)
    second = await signup_on_device(api, sms, REPORTERS[1], "independent-device-000001")
    c2 = await report_and_approve(api, mod, session, second, store=other)
    svc = TrustScoreService(session)
    r1, r2 = await svc.recompute_for_claim(c1), await svc.recompute_for_claim(c2)
    clusters = {r1.cluster_id, r2.cluster_id}
    await session.commit()

    # The same account seen under both handles: the two clusters merge.
    identity = IdentityService(session, get_crypto())
    a, b = await identity.find("profile", STORE), await identity.find("profile", other)
    await identity.add_edge(a.id, b.id, "same_account")
    await session.commit()
    keep = await identity.cluster_id_of(a.id)
    [dropped] = clusters - {keep}

    async def rows(cluster_id):
        return list(
            await session.scalars(select(TrustScore).where(TrustScore.cluster_id == cluster_id))
        )

    assert await svc.recompute_clusters([str(keep)], [str(dropped)]) == 1
    await session.commit()
    assert await rows(dropped) == []
    [row] = await rows(keep)
    assert row.breakdown["reviewed"] == 2 and row.breakdown["independent_groups"] == 2

    # The nightly run also cleans rows of merged clusters and revisits stored rows.
    session.add(
        TrustScore(
            cluster_id=dropped,
            side="seller",
            score=0,
            tier="single_report",
            score_version="v1",
            breakdown={},
            computed_at=datetime.now(UTC),
        )
    )
    await session.commit()
    await svc.recompute_all()
    await session.commit()
    assert await rows(dropped) == []
