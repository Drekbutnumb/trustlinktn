from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.claims import Claim
from app.models.credibility import CredibilityEvent, ReporterCredibility
from app.models.images import Notification
from app.models.system import AuditLog
from app.models.users import User, UserSanction
from app.services.credibility import apply_claim_closed
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import reviewed
from tests.db.test_ownership import screenshot, start

BUYER, MOD1, MOD2 = "22111111", "22000002", "22000003"
TARGETS = ["98765432", "55123456", "22333333", "22444444"]


async def staff(signup, session, phone):
    _, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    headers, _ = await signup(phone)
    return headers, user_id


@pytest.fixture
async def mods(signup, session):
    return await staff(signup, session, MOD1), await staff(signup, session, MOD2)


async def file(api, headers, target):
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": target})
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def dismiss(api, mod, claim_id, outcome="dismissed_manipulated"):
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/outcome",
        json={"outcome": outcome, "reason": "Status bar time doesn't match the messages."},
        headers=mod,
    )
    assert r.status_code == 200, r.text


async def credibility(session, user_id):
    row = await session.get(ReporterCredibility, user_id)
    await session.refresh(row)
    return round(row.score, 3), row.strikes


# ---------- credibility ----------


async def test_claim_that_held_up_raises_credibility(api, signup, mods, session, redis):
    (mod, _), _ = mods
    buyer, buyer_id = await signup(BUYER)
    claim_id = await file(api, buyer, TARGETS[0])
    await reviewed(session)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    await session.execute(
        update(Claim).values(
            status="unanswered", outcome_code="unanswered", outcome_set_at=datetime.now(UTC)
        )
    )
    await session.commit()
    assert await apply_claim_closed(session, redis, claim_id) == "applied"
    assert await apply_claim_closed(session, redis, claim_id) == "already_applied"
    await session.commit()
    assert await credibility(session, buyer_id) == (0.55, 0)


async def test_three_strikes_suspend_filing(api, signup, mods, session, redis):
    (mod, _), _ = mods
    buyer, buyer_id = await signup(BUYER)
    for target in TARGETS[:3]:
        claim_id = await file(api, buyer, target)
        await dismiss(api, mod, claim_id)
        await apply_claim_closed(session, redis, claim_id)
        await session.commit()
    assert await credibility(session, buyer_id) == (0.0, 3)
    sanction = await session.scalar(select(UserSanction).where(UserSanction.user_id == buyer_id))
    assert (sanction.kind, sanction.source) == ("filing_suspended", "strikes")
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    r = await api.post(
        "/api/v1/claims",
        json=claim_body(ids, target={"type": "phone", "value": TARGETS[3]}),
        headers=buyer,
    )
    assert r.json()["error"]["code"] == "filing_suspended"


async def test_overturned_strike_lifts_the_automatic_suspension(api, signup, mods, session, redis):
    (mod1, _), (mod2, _) = mods
    buyer, buyer_id = await signup(BUYER)
    for target in TARGETS[:3]:
        claim_id = await file(api, buyer, target)
        await dismiss(api, mod1, claim_id)
        await apply_claim_closed(session, redis, claim_id)
        await session.commit()
    detail = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()
    assert detail["appeal_until"] is not None and detail["appealed"] is False
    appeal_id = (await appeal(api, buyer, "claim_outcome", claim_id)).json()["id"]
    detail = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()
    assert detail["appealed"] is True and detail["target"] is None  # a phone number: never named
    r = await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "overturn", "reason": "Original file verified on the phone"},
        headers=mod2,
    )
    assert r.status_code == 200, r.text
    assert (await credibility(session, buyer_id))[1] == 2
    sanction = await session.scalar(select(UserSanction).where(UserSanction.user_id == buyer_id))
    await session.refresh(sanction)
    assert sanction.lifted_at is not None and appeal_id in sanction.lift_reason
    logged = await session.scalar(
        select(AuditLog).where(AuditLog.action == "sanction.lift.strikes_reversed")
    )
    assert logged is not None
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": TARGETS[3]})
    assert (await api.post("/api/v1/claims", json=body, headers=buyer)).status_code == 201


async def test_low_credibility_reporter_not_established(api, signup, session):
    buyer, buyer_id = await signup(BUYER)
    await session.execute(
        update(User)
        .where(User.id == buyer_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=60))
    )
    session.add(ReporterCredibility(user_id=buyer_id, score=0.3))
    await session.commit()
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    r = await api.post(
        "/api/v1/claims",
        json=claim_body(ids, target={"type": "phone", "value": TARGETS[0]}),
        headers=buyer,
    )
    assert r.json()["visibility"] == "private"


# ---------- appeals ----------


async def appeal(api, headers, target_type, target_id):
    return await api.post(
        "/api/v1/appeals",
        json={
            "target_type": target_type,
            "target_id": target_id,
            "text": "The screenshot is original, here is the phone it came from.",
        },
        headers=headers,
    )


async def test_appeal_overturns_dismissal_and_reverses_penalty(api, signup, mods, session, redis):
    (mod1, _), (mod2, _) = mods
    buyer, buyer_id = await signup(BUYER)
    claim_id = await file(api, buyer, TARGETS[0])
    await dismiss(api, mod1, claim_id)
    await apply_claim_closed(session, redis, claim_id)
    await session.commit()
    assert await credibility(session, buyer_id) == (0.0, 1)

    r = await appeal(api, buyer, "claim_outcome", claim_id)
    assert r.status_code == 201
    appeal_id = r.json()["id"]
    assert (await appeal(api, buyer, "claim_outcome", claim_id)).json()["error"]["code"] == (
        "already_appealed"
    )

    # The moderator who decided can't review the appeal.
    assert (await api.get("/api/v1/moderation/appeals", headers=mod1)).json() == []
    r = await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "overturn", "reason": "Original file verified"},
        headers=mod1,
    )
    assert r.json()["error"]["code"] == "conflict_of_interest"

    r = await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "overturn", "reason": "Original file verified on the phone"},
        headers=mod2,
    )
    assert r.json()["status"] == "overturned"
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    assert (claim.status, claim.outcome_code) == ("submitted", None)  # back to the queue
    assert await credibility(session, buyer_id) == (0.5, 0)
    [mine] = (await api.get("/api/v1/me/appeals", headers=buyer)).json()
    assert mine["status"] == "overturned"


async def test_redecided_claim_counts_again_and_can_be_appealed_again(
    api, signup, mods, session, redis
):
    (mod1, _), (mod2, _) = mods
    buyer, buyer_id = await signup(BUYER)
    claim_id = await file(api, buyer, TARGETS[0])
    await dismiss(api, mod1, claim_id)
    await apply_claim_closed(session, redis, claim_id)
    await session.commit()
    appeal_id = (await appeal(api, buyer, "claim_outcome", claim_id)).json()["id"]
    await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "overturn", "reason": "Original file verified on the phone"},
        headers=mod2,
    )
    assert await credibility(session, buyer_id) == (0.5, 0)

    # Re-reviewed: the same outcome again costs credibility and a strike again.
    await dismiss(api, mod1, claim_id)
    assert await apply_claim_closed(session, redis, claim_id) == "applied"
    await session.commit()
    assert await credibility(session, buyer_id) == (0.0, 1)
    keys = await session.scalars(select(CredibilityEvent.key).order_by(CredibilityEvent.created_at))
    assert [k.split("@")[0] for k in keys] == [
        "dismissed_manipulated",
        "reversal:dismissed_manipulated",
        "dismissed_manipulated",
    ]
    # ... and the new decision can be appealed again.
    r = await appeal(api, buyer, "claim_outcome", claim_id)
    assert r.status_code == 201, r.text


async def test_stale_appeal_cannot_overturn(api, signup, mods, session):
    (mod1, _), (mod2, _) = mods
    buyer, _ = await signup(BUYER)
    seller, _ = await signup(TARGETS[0])
    claim_id = await file(api, buyer, TARGETS[0])
    await dismiss(api, mod1, claim_id, "dismissed_insufficient")
    first = (await appeal(api, buyer, "claim_outcome", claim_id)).json()["id"]
    second = (await appeal(api, seller, "claim_outcome", claim_id)).json()["id"]
    r = await api.post(
        f"/api/v1/moderation/appeals/{first}/decision",
        json={"decision": "overturn", "reason": "Original file verified on the phone"},
        headers=mod2,
    )
    assert r.json()["status"] == "overturned"
    [item] = (await api.get("/api/v1/moderation/appeals", headers=mod2)).json()
    assert item["id"] == second and item["decision_current"] is False
    r = await api.post(
        f"/api/v1/moderation/appeals/{second}/decision",
        json={"decision": "overturn", "reason": "Different reading of the chat"},
        headers=mod2,
    )
    assert r.json()["error"]["code"] == "appeal_moot"
    r = await api.post(
        f"/api/v1/moderation/appeals/{second}/decision",
        json={"decision": "uphold", "reason": "The claim was reopened already"},
        headers=mod2,
    )
    assert r.json()["status"] == "upheld"


async def test_overturn_refused_when_the_reporter_refiled(api, signup, mods, session):
    (mod1, _), (mod2, _) = mods
    buyer, _ = await signup(BUYER)
    old = await file(api, buyer, TARGETS[0])
    await dismiss(api, mod1, old, "dismissed_insufficient")
    await file(api, buyer, TARGETS[0])  # allowed: the old one is closed
    appeal_id = (await appeal(api, buyer, "claim_outcome", old)).json()["id"]
    r = await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "overturn", "reason": "Original file verified on the phone"},
        headers=mod2,
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "newer_claim_open"
    claim = await session.get(Claim, old)
    await session.refresh(claim)
    assert claim.outcome_code == "dismissed_insufficient"


async def test_appeal_rules(api, signup, mods, session):
    (mod, _), _ = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, TARGETS[0])
    r = await appeal(api, buyer, "claim_outcome", claim_id)
    assert r.json()["error"]["code"] == "not_appealable"  # no moderator decision yet

    await dismiss(api, mod, claim_id, "dismissed_insufficient")
    stranger, _ = await signup(TARGETS[1])
    assert (await appeal(api, stranger, "claim_outcome", claim_id)).status_code == 404

    await session.execute(
        update(Claim).values(outcome_set_at=datetime.now(UTC) - timedelta(days=40))
    )
    await session.commit()
    r = await appeal(api, buyer, "claim_outcome", claim_id)
    assert r.json()["error"]["code"] == "appeal_window_passed"


async def test_upheld_appeal_keeps_decision(api, signup, mods, session):
    (mod1, _), (mod2, _) = mods
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer, TARGETS[0])
    await dismiss(api, mod1, claim_id, "dismissed_insufficient")
    appeal_id = (await appeal(api, buyer, "claim_outcome", claim_id)).json()["id"]
    r = await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "uphold", "reason": "Still only one unreadable screenshot"},
        headers=mod2,
    )
    assert r.json()["status"] == "upheld"
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    assert claim.outcome_code == "dismissed_insufficient"


async def test_appeal_ownership_rejection(api, signup, mods):
    (mod1, _), (mod2, _) = mods
    owner, owner_id = await signup(TARGETS[0])
    challenge = (await start(api, owner)).json()["challenge"]
    await screenshot(api, owner, challenge["id"])
    await api.post(
        f"/api/v1/moderation/ownership/{challenge['id']}/decision",
        json={"decision": "reject", "reason": "Code not visible"},
        headers=mod1,
    )
    appeal_id = (await appeal(api, owner, "ownership_rejection", challenge["id"])).json()["id"]
    [item] = (await api.get("/api/v1/moderation/appeals", headers=mod2)).json()
    assert item["appellant_id"] == owner_id and item["decision_current"] is True
    ctx = item["context"]
    assert ctx["decision_reason"] == "Code not visible" and ctx["evidence_id"] is not None
    assert ctx["url"].startswith("https://")
    await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "overturn", "reason": "Code visible when zoomed in"},
        headers=mod2,
    )
    assert len((await api.get("/api/v1/stores/mine", headers=owner)).json()) == 1


async def test_appeal_sanction(api, signup, mods, session):
    (mod1, _), (mod2, _) = mods
    user, user_id = await signup(BUYER)
    sanction = (
        await api.post(
            f"/api/v1/moderation/users/{user_id}/sanctions",
            json={"kind": "filing_suspended", "reason": "Too many weak claims", "days": 30},
            headers=mod1,
        )
    ).json()
    appeal_id = (await appeal(api, user, "sanction", sanction["id"])).json()["id"]
    [item] = (await api.get("/api/v1/moderation/appeals", headers=mod2)).json()
    assert item["appellant_id"] == user_id
    assert {k: item["context"][k] for k in ("kind", "reason", "source")} == {
        "kind": "filing_suspended",
        "reason": "Too many weak claims",
        "source": "staff",
    }
    await api.post(
        f"/api/v1/moderation/appeals/{appeal_id}/decision",
        json={"decision": "overturn", "reason": "Claims were valid, just unclassified"},
        headers=mod2,
    )
    profile = (await api.get(f"/api/v1/moderation/users/{user_id}", headers=mod2)).json()
    assert profile["active_sanctions"] == []
    assert profile["credibility"] == 0.5 and profile["strikes"] == 0
    note = await session.scalar(select(Notification).where(Notification.kind == "appeal.decided"))
    assert str(note.user_id) == user_id
    assert (note.payload["appeal_id"], note.payload["status"]) == (appeal_id, "overturned")
