from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.cli import create_admin
from app.models.system import AuditLog, OutboxJob
from app.models.users import User, UserSanction
from app.services.sanctions import end_expired_account_suspensions
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

ADMIN, MOD, USER, OTHER = "22000001", "22000002", "22111111", "98765432"


async def with_role(signup, session, phone, role):
    """Sign up, set the role, sign in again (role changes revoke old sessions)."""
    _, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code=role))
    await session.commit()
    headers, _ = await signup(phone)
    return headers, user_id


@pytest.fixture
async def admin(signup, session):
    return await with_role(signup, session, ADMIN, "admin")


@pytest.fixture
async def mod(signup, session):
    return await with_role(signup, session, MOD, "moderator")


# ---------- access ----------


async def test_admin_only(api, signup, mod):
    user, _ = await signup(USER)
    for headers in (user, mod[0]):
        assert (await api.get("/api/v1/admin/stats", headers=headers)).status_code == 403


async def test_stats(api, admin):
    body = (await api.get("/api/v1/admin/stats", headers=admin[0])).json()
    assert body["users"]["by_role"]["admin"] == 1
    assert set(body["queues"]) >= {"claims_to_review", "stores_to_review", "jobs_waiting"}


async def test_cli_creates_admin(session, engine):
    def factory():
        return AsyncSession(engine, expire_on_commit=False)

    assert "admin (created)" in await create_admin("22 555 666", session_factory=factory)
    assert "promoted from admin" in await create_admin("+21622555666", session_factory=factory)


# ---------- users ----------


async def test_find_user_and_reveal_phone(api, signup, admin, session):
    await signup(USER)
    r = await api.post("/api/v1/admin/users/find", json={"phone": "22 111 111"}, headers=admin[0])
    user = r.json()
    assert user["phone"] == "+216 •••••111" and "22111111" not in r.text
    r = await api.post(f"/api/v1/admin/users/{user['id']}/reveal-phone", headers=admin[0])
    assert r.json() == {"phone": "+21622111111"}
    logged = await session.scalar(select(AuditLog).where(AuditLog.action == "user.reveal_phone"))
    assert logged.target_id == user["id"]


async def test_roles(api, signup, admin, session):
    user_headers, user_id = await signup(USER)
    r = await api.post(
        f"/api/v1/admin/users/{user_id}/role", json={"role": "moderator"}, headers=admin[0]
    )
    assert r.json()["role"] == "moderator"
    # Old token is revoked so the new role applies immediately.
    assert (await api.get("/api/v1/me", headers=user_headers)).status_code == 401

    r = await api.post(
        f"/api/v1/admin/users/{admin[1]}/role", json={"role": "user"}, headers=admin[0]
    )
    assert r.json()["error"]["code"] == "last_admin"


# ---------- settings & configuration ----------


async def test_settings_live_edit(api, signup, admin):
    body = (await api.get("/api/v1/admin/settings", headers=admin[0])).json()
    row = next(s for s in body if s["key"] == "claims_per_user_per_day")
    assert row == {**row, "value": 5, "default": 5, "overridden": False}

    r = await api.put(
        "/api/v1/admin/settings/claims_per_user_per_day", json={"value": "lots"}, headers=admin[0]
    )
    assert r.json()["error"]["code"] == "invalid_setting"
    r = await api.put(
        "/api/v1/admin/settings/claims_per_user_per_day", json={"value": 1}, headers=admin[0]
    )
    assert next(s for s in r.json() if s["key"] == "claims_per_user_per_day")["value"] == 1

    user, _ = await signup(USER)
    for expected in (201, 429):
        ids = await evidence_ids(api, user, *DIFFERENT_PRODUCT)
        target = {"type": "phone", "value": OTHER if expected == 201 else "55123456"}
        r = await api.post("/api/v1/claims", json=claim_body(ids, target=target), headers=user)
        assert r.status_code == expected

    r = await api.delete("/api/v1/admin/settings/claims_per_user_per_day", headers=admin[0])
    assert next(s for s in r.json() if s["key"] == "claims_per_user_per_day")["overridden"] is False


async def test_claim_types_managed_live(api, signup, admin):
    r = await api.put(
        "/api/v1/admin/claim-types/fake_giveaway",
        json={
            "description": "Fake giveaway asking for a fee",
            "direction": "buyer_to_seller",
            "required_evidence": [["selfie"]],
        },
        headers=admin[0],
    )
    assert r.json()["error"]["code"] == "invalid_required_evidence"
    r = await api.put(
        "/api/v1/admin/claim-types/fake_giveaway",
        json={
            "description": "Fake giveaway asking for a fee",
            "direction": "buyer_to_seller",
            "required_evidence": [["chat_screenshot", "promo_screenshot"]],
        },
        headers=admin[0],
    )
    assert r.status_code == 200 and r.json()["active"] is True

    user, _ = await signup(USER)
    ids = await evidence_ids(api, user, "promo_screenshot")
    body = claim_body(ids, type="fake_giveaway", target={"type": "phone", "value": OTHER})
    assert (await api.post("/api/v1/claims", json=body, headers=user)).status_code == 201

    await api.put(
        "/api/v1/admin/claim-types/wrong_variant", json={"active": False}, headers=admin[0]
    )
    ids = await evidence_ids(api, user, "chat_screenshot", "item_photo")
    body = claim_body(ids, type="wrong_variant", target={"type": "phone", "value": "55123456"})
    r = await api.post("/api/v1/claims", json=body, headers=user)
    assert r.json()["error"]["code"] == "invalid_type"


async def test_outcomes_and_evidence_kinds(api, signup, admin):
    r = await api.patch(
        "/api/v1/admin/claim-outcomes/dismissed_insufficient",
        json={"claimant_credibility_penalty": 0.2},
        headers=admin[0],
    )
    assert r.json()["claimant_credibility_penalty"] == 0.2

    r = await api.put(
        "/api/v1/admin/evidence-kinds/voice_note",
        json={"description": "Voice message (WhatsApp)"},
        headers=admin[0],
    )
    assert r.json() == {
        "code": "voice_note",
        "description": "Voice message (WhatsApp)",
        "active": True,
    }
    await api.put(
        "/api/v1/admin/evidence-kinds/voice_note", json={"active": False}, headers=admin[0]
    )
    user, _ = await signup(USER)
    r = await api.post(
        "/api/v1/evidence/uploads",
        json={"kind": "voice_note", "mime": "image/jpeg", "size_bytes": 10},
        headers=user,
    )
    assert r.json()["error"]["code"] == "invalid_kind"


# ---------- audit & jobs ----------


async def test_audit_log_filter(api, admin):
    await api.put(
        "/api/v1/admin/settings/ownership_valid_days", json={"value": 60}, headers=admin[0]
    )
    rows = (await api.get("/api/v1/admin/audit?action=setting.", headers=admin[0])).json()
    assert rows[0]["action"] == "setting.set"
    assert rows[0]["detail"] == {"from": 90, "to": 60}


async def test_jobs(api, admin, session):
    session.add(
        OutboxJob(
            job_type="evidence.uploaded",
            payload={"evidence_id": "x"},
            last_error="ConnectionError('redis down')",
            attempts=3,
        )
    )
    session.add(OutboxJob(job_type="claim.closed", payload={}, dispatched_at=datetime.now(UTC)))
    await session.commit()
    failing = (await api.get("/api/v1/admin/jobs?state=failing", headers=admin[0])).json()
    assert len(failing) == 1
    r = await api.post(f"/api/v1/admin/jobs/{failing[0]['id']}/retry", headers=admin[0])
    assert r.json()["last_error"] is None
    sent = (await api.get("/api/v1/admin/jobs?state=all", headers=admin[0])).json()
    done = next(j for j in sent if j["job_type"] == "claim.closed")
    r = await api.post(f"/api/v1/admin/jobs/{done['id']}/retry", headers=admin[0])
    assert r.json()["error"]["code"] == "already_dispatched"


# ---------- sanctions ----------


async def sanction(api, headers, user_id, kind, days=None):
    return await api.post(
        f"/api/v1/moderation/users/{user_id}/sanctions",
        json={"kind": kind, "reason": "Repeated fake claims", "days": days},
        headers=headers,
    )


async def test_moderator_filing_suspension(api, signup, mod):
    user, user_id = await signup(USER)
    r = await sanction(api, mod[0], user_id, "filing_suspended", days=30)
    assert r.status_code == 200 and r.json()["kind"] == "filing_suspended"
    ids = await evidence_ids(api, user, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": OTHER})
    r = await api.post("/api/v1/claims", json=body, headers=user)
    assert r.json()["error"]["code"] == "filing_suspended"

    lookups = (await sanction(api, mod[0], user_id, "lookups_suspended")).json()
    r = await api.post(
        f"/api/v1/moderation/sanctions/{lookups['id']}/lift",
        json={"reason": "Appeal accepted"},
        headers=mod[0],
    )
    assert r.json()["lifted_at"] is not None


async def test_moderator_limits(api, signup, mod, admin):
    _, user_id = await signup(USER)
    assert (await sanction(api, mod[0], user_id, "account_suspended")).json()["error"][
        "code"
    ] == "admin_only"
    assert (await sanction(api, mod[0], admin[1], "filing_suspended")).json()["error"][
        "code"
    ] == "admin_only"
    assert (await sanction(api, mod[0], mod[1], "filing_suspended")).json()["error"][
        "code"
    ] == "self_sanction"


async def test_lookup_suspension_spares_self_check(api, signup, mod):
    user, user_id = await signup(USER)
    await sanction(api, mod[0], user_id, "lookups_suspended")
    r = await api.post("/api/v1/lookup/phone", json={"phone": OTHER}, headers=user)
    assert r.json()["error"]["code"] == "lookups_suspended"
    r = await api.post("/api/v1/lookup/phone", json={"phone": USER}, headers=user)
    assert r.status_code == 200 and r.json()["is_self"] is True


async def test_account_suspension_and_expiry(api, signup, admin, session, sms):
    user, user_id = await signup(USER)
    r = await sanction(api, admin[0], user_id, "account_suspended", days=7)
    assert r.status_code == 200
    assert (await api.get("/api/v1/me", headers=user)).status_code == 401  # signed out
    await api.post("/api/v1/auth/otp/request", json={"phone": USER})
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": USER, "code": sms.last_code()})
    assert r.json()["error"]["code"] == "account_inactive"

    # Time passes: the suspension ends and the account comes back.
    await session.execute(
        update(UserSanction).values(ends_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    assert await end_expired_account_suspensions(session) == 1
    await session.commit()
    await api.post("/api/v1/auth/otp/request", json={"phone": USER})
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": USER, "code": sms.last_code()})
    assert r.status_code == 200


async def test_staff_user_profile(api, signup, mod):
    user, user_id = await signup(USER)
    ids = await evidence_ids(api, user, *DIFFERENT_PRODUCT)
    await api.post(
        "/api/v1/claims",
        json=claim_body(ids, target={"type": "phone", "value": OTHER}),
        headers=user,
    )
    body = (await api.get(f"/api/v1/moderation/users/{user_id}", headers=mod[0])).json()
    assert body["claims_filed"] == {"submitted": 1}
    assert body["active_sanctions"] == []
