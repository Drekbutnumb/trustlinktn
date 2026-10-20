import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, text, update

from app.models.ai import WatcherAlert
from app.models.claims import Claim, Evidence
from app.models.system import AuditLog
from app.models.users import Session, User
from app.services.ai import checks as ai_checks
from app.services.ai import watcher
from tests.db.test_claims import claim_body, evidence_ids
from tests.db.test_commerce import order_body
from tests.db.test_moderation import approve, file, staff
from tests.signup_flow import SIGNUP_PASSWORD

API = "/api/v1"
BUYER, SELLER, OWNER, MOD1, MOD2, ADMIN = (
    "22111111",
    "98765432",
    "55123456",
    "22000002",
    "22000003",
    "22000004",
)
pytestmark = pytest.mark.integration


async def backdate(session, claim_id: str, days: int) -> None:
    await session.execute(text("ALTER TABLE claims DISABLE TRIGGER claims_guard"))
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(created_at=datetime.now(UTC) - timedelta(days=days))
    )
    await session.execute(text("ALTER TABLE claims ENABLE TRIGGER claims_guard"))
    await session.commit()


async def seller_claim(api, headers, buyer_phone=BUYER, **extra):
    ids = await evidence_ids(api, headers, "chat_screenshot", "delivery_slip")
    body = claim_body(
        ids,
        type="refused_on_delivery",
        direction="seller_to_buyer",
        target={"type": "phone", "value": buyer_phone},
        **extra,
    )
    return await api.post(f"{API}/claims", json=body, headers=headers)


async def promote(signup, session, phone: str, role: str = "moderator") -> str:
    _, user_id = await signup(phone)
    await session.execute(
        update(User).where(User.id == uuid.UUID(str(user_id))).values(role_code=role)
    )
    await session.commit()
    return user_id


async def test_staff_sign_in_needs_password_then_code(api, signup, session, sms):
    mod_id = await promote(signup, session, MOD1)
    await api.post(f"{API}/auth/otp/request", json={"phone": MOD1})
    r = await api.post(f"{API}/auth/otp/verify", json={"phone": MOD1, "code": sms.last_code()})
    assert r.status_code == 403 and r.json()["error"]["code"] == "staff_password_required"

    r = await api.post(f"{API}/auth/login", json={"identifier": MOD1, "password": "wrong-pass1"})
    assert r.json()["error"]["code"] == "invalid_credentials"
    r = await api.post(f"{API}/auth/login", json={"identifier": MOD1, "password": SIGNUP_PASSWORD})
    assert r.status_code == 401
    error = r.json()["error"]
    assert error["code"] == "staff_code_required" and "access_token" not in r.json()
    assert error["expires_in"] > 0
    code = sms.last_code()
    wrong = "000000" if code != "000000" else "111111"
    r = await api.post(
        f"{API}/auth/staff/verify", json={"staff_token": error["staff_token"], "code": wrong}
    )
    assert r.json()["error"]["code"] == "otp_invalid"
    r = await api.post(
        f"{API}/auth/staff/verify", json={"staff_token": error["staff_token"], "code": code}
    )
    assert r.status_code == 200, r.text
    assert r.json()["role"] == "moderator" and r.json()["refresh_token"]
    r2 = await api.post(
        f"{API}/auth/staff/verify", json={"staff_token": error["staff_token"], "code": code}
    )
    assert r2.json()["error"]["code"] == "staff_token_invalid"
    logged = await session.scalar(select(AuditLog).where(AuditLog.action == "auth.staff_sign_in"))
    assert logged is not None and logged.actor_id == uuid.UUID(str(mod_id))

    newest = await session.scalar(
        select(Session)
        .where(Session.user_id == uuid.UUID(str(mod_id)))
        .order_by(Session.created_at.desc())
        .limit(1)
    )
    left = newest.expires_at - datetime.now(UTC)
    assert timedelta(hours=11) < left <= timedelta(hours=12)
    refreshed = await api.post(
        f"{API}/auth/refresh", json={"refresh_token": r.json()["refresh_token"]}
    )
    assert refreshed.status_code == 200
    rotated = await session.scalar(
        select(Session)
        .where(Session.user_id == uuid.UUID(str(mod_id)))
        .order_by(Session.created_at.desc())
        .limit(1)
        .execution_options(populate_existing=True)
    )
    assert rotated.id != newest.id and rotated.expires_at <= newest.expires_at


async def test_staff_password_is_never_reset_by_sms(api, signup, session, sms):
    await promote(signup, session, MOD1)
    await api.post(f"{API}/auth/password/reset/start", json={"phone": MOD1})
    r = await api.post(
        f"{API}/auth/password/reset/verify", json={"phone": MOD1, "code": sms.last_code()}
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "staff_reset_blocked"


async def test_user_sessions_keep_30_days(api, signup, session):
    _, user_id = await signup(BUYER)
    newest = await session.scalar(
        select(Session)
        .where(Session.user_id == uuid.UUID(str(user_id)))
        .order_by(Session.created_at.desc())
        .limit(1)
    )
    assert newest.expires_at - datetime.now(UTC) > timedelta(days=29)


async def test_original_of_a_case_not_yours_needs_a_reason(api, signup, session):
    mod1, mod1_id = await staff(signup, session, MOD1)
    mod2, mod2_id = await staff(signup, session, MOD2)
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    case = (await api.get(f"{API}/moderation/claims/{claim_id}", headers=mod1)).json()
    assert case["original_access"]["reason"] == "assigned_case"
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/outcome",
        json={"outcome": "dismissed_insufficient", "reason": "Only one blurry screenshot."},
        headers=mod1,
    )
    assert r.status_code == 200, r.text
    ev_id = await session.scalar(
        select(Evidence.id).where(Evidence.uploader_user_id != uuid.UUID(str(mod1_id))).limit(1)
    )
    url = f"{API}/evidence/{ev_id}/view?variant=original"
    assert (await api.get(url, headers=mod1)).status_code == 200

    r = await api.get(url, headers=mod2)
    assert r.status_code == 403
    error = r.json()["error"]
    assert error["code"] == "original_reason_required" and error["claim_id"] == claim_id
    assert "appeal" in error["reasons"]
    r = await api.get(f"{API}/moderation/evidence/{ev_id}", headers=mod2)
    assert r.json()["error"]["code"] == "original_reason_required"
    case = (await api.get(f"{API}/moderation/claims/{claim_id}", headers=mod2)).json()
    assert case["original_access"]["needs_reason"] is True

    grant = f"{API}/moderation/claims/{claim_id}/original-access"
    r = await api.post(grant, json={"reason": "gossip"}, headers=mod2)
    assert r.json()["error"]["code"] == "invalid_reason"
    r = await api.post(grant, json={"reason": "appeal", "note": "the buyer wrote"}, headers=mod2)
    assert r.status_code == 200, r.text
    assert r.json()["reason"] == "appeal" and r.json()["auto"] is False and r.json()["until"]
    assert (await api.get(url, headers=mod2)).status_code == 200

    views = list(
        await session.scalars(
            select(AuditLog)
            .where(AuditLog.action == "evidence.view_original")
            .order_by(AuditLog.created_at)
        )
    )
    by_actor = {(v.actor_id, v.detail["reason"], v.detail["auto"]) for v in views}
    assert (uuid.UUID(str(mod1_id)), "decided_case", True) in by_actor
    assert (uuid.UUID(str(mod2_id)), "appeal", False) in by_actor


async def test_open_case_needs_no_reason(api, signup, session):
    mod1, _ = await staff(signup, session, MOD1)
    mod2, _ = await staff(signup, session, MOD2)
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    await approve(api, mod1, session, claim_id)
    case = (await api.get(f"{API}/moderation/claims/{claim_id}", headers=mod2)).json()
    assert case["original_access"] == {
        "reason": "open_case",
        "auto": True,
        "needs_reason": False,
        "until": None,
        "reasons": case["original_access"]["reasons"],
    }


async def test_watcher_staff_access_review(api, signup, session):
    mod_headers, mod_id = await staff(signup, session, MOD1)
    _, admin_id = await signup(ADMIN)
    await session.execute(
        update(User).where(User.id == uuid.UUID(str(admin_id))).values(role_code="admin")
    )
    await session.commit()
    admin_headers, _ = await signup(ADMIN)
    mod_uuid = uuid.UUID(str(mod_id))
    for _ in range(21):
        session.add(
            AuditLog(
                actor_id=mod_uuid,
                action="evidence.view_original",
                target_type="evidence",
                target_id=str(uuid.uuid4()),
                detail={"reason": "open_case", "auto": True},
            )
        )
    await session.commit()
    summary = await watcher.run(session, nightly=False)
    assert summary["raised"] == 0
    await watcher.run(session)
    await session.commit()
    alert = await session.scalar(select(WatcherAlert).where(WatcherAlert.kind == "staff_access"))
    assert alert.subject_id == mod_uuid and alert.severity == "attention"
    assert alert.detail["originals"] == 21 and alert.detail["cases"] == 0

    url = f"{API}/ai/admin/watcher/{alert.id}/resolve"
    r = await api.post(url, json={"note": "checked"}, headers=mod_headers)
    assert r.json()["error"]["code"] == "admin_only_alert"
    r = await api.post(url, json={"note": "checked with the moderator"}, headers=admin_headers)
    assert r.status_code == 200, r.text


async def test_staff_access_counts_handled_cases(session, signup):
    _, mod_id = await staff(signup, session, MOD1)
    mod_uuid = uuid.UUID(str(mod_id))
    for i in range(21):
        session.add(
            AuditLog(
                actor_id=mod_uuid,
                action="evidence.view_original",
                target_type="evidence",
                target_id=str(uuid.uuid4()),
                detail={"reason": "open_case", "auto": True},
            )
        )
        if i % 4 == 0:
            session.add(
                AuditLog(
                    actor_id=mod_uuid,
                    action="claim.approve",
                    target_type="claim",
                    target_id=str(uuid.uuid4()),
                    detail={},
                )
            )
    await session.commit()
    found = await watcher.detect_staff_access(session, datetime.now(UTC))
    assert found == []


async def test_young_store_reports_a_buyer_only_with_an_order(api, signup, verified_stores):
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(owner_id, days_ago=1)
    r = await seller_claim(api, owner)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "buyer_report_needs_order"
    assert r.json()["error"]["min_days"] == 7

    r = await api.post(f"{API}/orders", json=order_body(buyer_phone=BUYER), headers=owner)
    assert r.status_code == 201, r.text
    r = await seller_claim(api, owner)
    assert r.status_code == 201, r.text


async def test_old_store_reports_without_an_order(api, signup, verified_stores):
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(owner_id, days_ago=8)
    r = await seller_claim(api, owner)
    assert r.status_code == 201, r.text


async def test_filed_after_being_reported(api, signup, session, verified_stores):
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(owner_id)
    buyer, _ = await signup(BUYER)
    first = await file(
        api,
        buyer,
        target={"type": "profile", "value": f"https://www.instagram.com/{store.current_handle}/"},
    )
    await backdate(session, first, days=3)
    r = await seller_claim(api, owner)
    assert r.status_code == 201, r.text
    revenge = await session.get(Claim, uuid.UUID(r.json()["id"]))
    check = await ai_checks._filed_after_being_reported(session, revenge)
    assert check.passed is False and check.detail_code == "reported_before"
    assert check.detail_params["count"] == 1 and check.detail_params["days"] == 3
    assert check.data["claim_ids"] == [first]

    earlier = await session.get(Claim, uuid.UUID(first))
    other = await ai_checks._filed_after_being_reported(session, earlier)
    assert other.passed is None and other.detail_code == "not_store_claim"
    assert "filed_after_being_reported" in ai_checks.FACT_ONLY


async def test_filed_without_earlier_claim(api, signup, session, verified_stores):
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(owner_id)
    await signup(BUYER)
    r = await seller_claim(api, owner)
    claim = await session.get(Claim, uuid.UUID(r.json()["id"]))
    check = await ai_checks._filed_after_being_reported(session, claim)
    assert check.passed is True and check.detail_code == "not_reported_before"


async def test_respondent_sees_the_order(api, signup, session, verified_stores):
    mod, _ = await staff(signup, session, MOD1)
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(owner_id)
    buyer, _ = await signup(BUYER)
    made = await api.post(f"{API}/orders", json=order_body(buyer_phone=BUYER), headers=owner)
    assert made.status_code == 201, made.text
    order = made.json()["order"]
    r = await seller_claim(api, owner, order_id=order["id"])
    assert r.status_code == 201, r.text
    claim_id = r.json()["id"]
    assert r.json()["order"]["reference"] == order["reference"]
    hidden = (await api.get(f"{API}/claims/{claim_id}", headers=buyer)).json()
    assert hidden["order"] is None
    await approve(api, mod, session, claim_id)
    seen = (await api.get(f"{API}/claims/{claim_id}", headers=buyer)).json()
    assert seen["viewer_role"] == "respondent"
    assert seen["order"]["reference"] == order["reference"]
    assert seen["order"]["source"] == "book"


async def test_recycled_number_old_claims_are_counts_only(api, signup, session):
    mod, _ = await staff(signup, session, MOD1)
    reporter, _ = await signup(BUYER)
    old_claim = await file(api, reporter, target={"type": "phone", "value": SELLER})
    await approve(api, mod, session, old_claim)
    await backdate(session, old_claim, days=40)

    holder, _ = await signup(SELLER)
    assert (await api.get(f"{API}/claims/{old_claim}", headers=holder)).status_code == 404
    against = (await api.get(f"{API}/me/claims-against", headers=holder)).json()
    ids = {c["id"] for c in (against["items"] if isinstance(against, dict) else against)}
    assert old_claim not in ids
    me = (await api.post(f"{API}/lookup/phone", json={"phone": SELLER}, headers=holder)).json()
    assert me["is_self"] is True
    assert me["before_you"]["count"] == 1

    new_reporter, _ = await signup("22333333")
    newer = await file(api, new_reporter, target={"type": "phone", "value": SELLER})
    await approve(api, mod, session, newer)
    r = await api.get(f"{API}/claims/{newer}", headers=holder)
    assert r.status_code == 200 and r.json()["viewer_role"] == "respondent"


async def test_phone_change_moves_the_holder_date(api, sms, session):
    from app.services.parties import number_held_since
    from tests.db.test_account_contacts import ask_phone, make_account, verify_phone

    a = await make_account(api, sms)
    user = await session.get_one(User, a.user_id)
    assert user.phone_since is None and number_held_since(user) == user.created_at
    out = (await ask_phone(api, a)).json()
    before = datetime.now(UTC)
    r = await verify_phone(api, a, out["challenge_id"], sms.last_code())
    assert r.status_code == 200, r.text
    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert user.phone_since is not None and user.phone_since >= before - timedelta(seconds=5)
    assert number_held_since(user) == user.phone_since
