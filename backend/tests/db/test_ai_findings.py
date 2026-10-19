import uuid

import pytest
from sqlalchemy import func, select, update

from app.models.ai import AiFeedback
from app.models.claims import Claim
from app.models.system import AuditLog
from app.models.users import User
from app.services.ai import findings, registry, training
from app.services.ai.internal import CLAIM_TYPE
from app.services.auth import ForbiddenError
from scripts import evidence_benchmark as bench
from tests.db.test_moderation import staff

MOD, BUYER = "22000077", "22000078"


@pytest.fixture
def store():
    yield bench.MemoryStore()
    registry.use_store(None, None)
    registry.reset_caches()


async def filed(session, redis, store, *ids):
    cases = {c.id: c for c in bench.build_cases()}
    return await bench.run_cases(
        session, redis, store, "bench", [cases[i] for i in ids], log=lambda _: None
    )


def check_ref(code):
    return {"section": "checks", "code": code, "cites": [], "text": None}


async def put(api, headers, claim_id, finding, verdict):
    return await api.put(
        f"/api/v1/ai/findings/{claim_id}",
        json={"finding": finding, "verdict": verdict},
        headers=headers,
    )


async def test_same_layout_receipts_are_not_reuse_but_copies_are(session, redis, store):
    results = await filed(
        session,
        redis,
        store,
        "french-1-genuine",
        "derja-1-genuine",
        "french-2-genuine",
        "french-1-reused_copy",
        "french-1-reused_file",
    )
    seen = {
        r.id: (r.checks["evidence_not_reused"], r.details["evidence_not_reused"]) for r in results
    }
    assert seen["french-1-genuine"] == (True, "not_reused")
    assert seen["derja-1-genuine"] == (True, "not_reused")
    assert seen["french-2-genuine"] == (True, "not_reused")
    assert seen["french-1-reused_copy"] == (False, "files_reused")
    assert seen["french-1-reused_file"] == (False, "files_reused")
    by_id = {r.id: r for r in results}
    assert by_id["derja-1-genuine"].fast_tracked


async def test_verdicts_are_stored_and_never_touch_the_claim(api, signup, session, redis, store):
    [result] = await filed(session, redis, store, "french-1-genuine")
    claim_id = uuid.UUID(result.claim_id)
    before = await session.get_one(Claim, claim_id)
    snapshot = (before.status, dict(before.ai_checks), before.fast_tracked_at, before.outcome_code)
    headers, mod_id = await staff(signup, session, MOD)

    r = await put(api, headers, claim_id, check_ref("target_in_evidence"), "right")
    assert r.status_code == 200, r.text
    assert r.json()["kind"] == "target_in_evidence" and r.json()["by_me"] is True
    r = await put(api, headers, claim_id, check_ref("amount_in_evidence"), "wrong")
    assert r.status_code == 200, r.text
    r = await put(api, headers, claim_id, check_ref("amount_in_evidence"), "right")
    assert r.status_code == 200, r.text
    r = await put(api, headers, claim_id, check_ref("dates_consistent"), "wrong")
    r = await put(api, headers, claim_id, check_ref("dates_consistent"), "cleared")
    assert r.status_code == 200, r.text

    r = await api.get(f"/api/v1/ai/findings/{claim_id}", headers=headers)
    assert r.status_code == 200, r.text
    got = {v["finding"]["code"]: v["verdict"] for v in r.json()}
    assert got == {"target_in_evidence": "right", "amount_in_evidence": "right"}

    rows = await session.scalar(
        select(func.count()).select_from(AiFeedback).where(AiFeedback.signal == findings.SIGNAL)
    )
    assert rows == 5
    audited = await session.scalar(
        select(func.count())
        .select_from(AuditLog)
        .where(AuditLog.action == "ai_finding.verdict", AuditLog.actor_id == mod_id)
    )
    assert audited == 5
    session.expire_all()
    after = await session.get_one(Claim, claim_id)
    assert (after.status, after.ai_checks, after.fast_tracked_at, after.outcome_code) == snapshot

    r = await api.get("/api/v1/ai/admin/findings", headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["right"], body["wrong"], body["claims"], body["precision"]) == (2, 0, 1, 1.0)
    target = next(k for k in body["kinds"] if k["kind"] == "target_in_evidence")
    assert target["state"] == "passed" and target["right"] == 1


async def test_a_brief_item_takes_a_verdict_and_unknown_findings_are_refused(
    api, signup, session, redis, store
):
    [result] = await filed(session, redis, store, "french-1-wrong_amount")
    claim_id = result.claim_id
    headers, _ = await staff(signup, session, MOD)
    r = await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=headers)
    assert r.status_code == 200, r.text
    brief = r.json()["ai_brief"]
    item = brief["differences"][0]
    finding = {
        "section": "differences",
        "code": item["code"],
        "cites": item["cites"],
        "text": None if item["code"] else item["text"],
    }
    r = await put(api, headers, claim_id, finding, "right")
    assert r.status_code == 200, r.text
    assert r.json()["kind"] == f"differences:{item['code']}"
    f = brief["evidence"][0]
    shown = f["shows"][0]
    file_item = {
        "section": "file.shows",
        "code": shown["code"],
        "cites": [f"evidence:{f['evidence_id']}"],
        "text": None,
    }
    r = await put(api, headers, claim_id, file_item, "wrong")
    assert r.status_code == 200, r.text

    r = await put(api, headers, claim_id, {**finding, "code": "nothing_like_this"}, "right")
    assert r.status_code == 404 and r.json()["error"]["code"] == "finding_not_found"
    r = await put(api, headers, claim_id, check_ref("target_in_evidence"), "maybe")
    assert r.status_code == 422


async def test_only_staff_outside_the_claim_may_judge(api, signup, session, redis, store):
    [result] = await filed(session, redis, store, "derja-2-genuine")
    claim = await session.get_one(Claim, uuid.UUID(result.claim_id))
    headers, _ = await signup(BUYER)
    r = await put(api, headers, claim.id, check_ref("target_in_evidence"), "right")
    assert r.status_code == 403
    r = await api.get(f"/api/v1/ai/findings/{claim.id}", headers=headers)
    assert r.status_code == 403
    await session.execute(
        update(User).where(User.id == claim.claimant_user_id).values(role_code="moderator")
    )
    reporter = await session.get_one(User, claim.claimant_user_id, populate_existing=True)
    with pytest.raises(ForbiddenError) as err:
        await findings.set_verdict(
            session,
            reporter,
            claim.id,
            findings.Finding.of("checks", "target_in_evidence"),
            "right",
        )
    assert err.value.code == "conflict_of_interest"


async def test_a_right_type_reading_becomes_a_training_label(api, signup, session, redis, store):
    [result] = await filed(session, redis, store, "arabic-1-genuine")
    claim = await session.get_one(Claim, uuid.UUID(result.claim_id))
    line = next(c for c in claim.ai_checks["checks"] if c["code"] == "type_confident")
    headers, _ = await staff(signup, session, MOD)
    target = ("claim", claim.id)
    assert target not in {g.target for g in await training.gold_labels(session, CLAIM_TYPE)}
    r = await put(api, headers, claim.id, check_ref("type_confident"), "right")
    assert r.status_code == 200, r.text
    gold = {g.target: g for g in await training.gold_labels(session, CLAIM_TYPE)}
    assert gold[target].label == line["detail_params"]["type"]
    assert claim.title in gold[target].text
    r = await put(api, headers, claim.id, check_ref("type_confident"), "wrong")
    assert target not in {g.target for g in await training.gold_labels(session, CLAIM_TYPE)}


def test_the_routes_are_documented():
    from fastapi.routing import APIRoute

    from app.api.v1 import ai_findings

    routes = [r for r in ai_findings.router.routes if isinstance(r, APIRoute)]
    assert len(routes) == 3
    for route in routes:
        assert route.summary and route.response_model is not None, route.name
        assert (route.description or "").startswith("Staff (moderator, admin)"), route.name
        assert "Errors:" in (route.description or ""), route.name
    put_doc = next(r.description for r in routes if "PUT" in r.methods)
    assert "finding_not_found" in put_doc and "conflict_of_interest" in put_doc
