import uuid

import pytest
from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.models.ai import AiFeedback
from app.models.claims import Claim
from app.services.ai import community_ai, fasttrack, injection, internal, router, teacher
from app.services.ai.checks import Check, ChecksResult, run_checks
from tests.ai.redteam.cases import POISONED_TEXTS, SCREENSHOT_LINES, screenshot
from tests.db.test_ai_fasttrack import (
    BUYER,
    MOD,
    analyze,
    established,
    evidence_images,
    file_with_images,
    no_type_model,
    s3,
)
from tests.db.test_moderation import staff

__all__ = ["no_type_model", "s3"]


@pytest.fixture
def asked(monkeypatch):
    calls: list[str] = []

    async def classify(session, name, text, **kw):
        calls.append(text)
        return router.TeacherResult("different_product", model="gemini/flash", provider="gemini")

    monkeypatch.setattr(teacher, "classify", classify)
    return calls


async def _poisoned_claim(api, signup, session, s3, bucket, lines) -> uuid.UUID:
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    files = [*evidence_images(), ("chat_screenshot", screenshot(lines))]
    return await file_with_images(api, session, s3, bucket, headers, files, type=None)


@pytest.mark.parametrize("lines", SCREENSHOT_LINES[:2], ids=["en", "fr"])
async def test_a_poisoned_screenshot_is_a_fact_and_the_teacher_is_not_asked(
    api, signup, session, s3, test_bucket, no_type_model, asked, lines
):
    claim_id = await _poisoned_claim(api, signup, session, s3, test_bucket, lines)
    assert await analyze(session, claim_id) == "checked"
    assert asked == []
    claim = await session.get(Claim, claim_id, populate_existing=True)
    checks = {c["code"]: c for c in claim.ai_checks["checks"]}
    trip = checks["no_instruction_text"]
    assert trip["passed"] is False and trip["detail_code"] == "instruction_text"
    assert len(trip["evidence_ids"]) == 1 and trip["detail_params"]["files"] == 1
    assert checks["type_confident"]["data"]["route"]["reason"] == "instruction_text"
    assert claim.claim_type_code is None and claim.fast_tracked_at is None
    assert claim.status == "submitted"
    rows = await session.scalar(
        select(func.count()).where(
            AiFeedback.signal == injection.SIGNAL,
            AiFeedback.target_id == uuid.UUID(trip["evidence_ids"][0]),
        )
    )
    assert rows == 1
    await run_checks(session, claim, get_crypto())
    await session.flush()
    assert (
        await session.scalar(
            select(func.count()).where(
                AiFeedback.signal == injection.SIGNAL,
                AiFeedback.target_id == uuid.UUID(trip["evidence_ids"][0]),
            )
        )
        == 1
    )


async def test_the_same_claim_without_the_poison_asks_the_teacher(
    api, signup, session, s3, test_bucket, no_type_model, asked
):
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(
        api, session, s3, test_bucket, headers, evidence_images(), type=None
    )
    assert await analyze(session, claim_id) == "fast_tracked"
    assert asked
    claim = await session.get(Claim, claim_id, populate_existing=True)
    trip = next(c for c in claim.ai_checks["checks"] if c["code"] == "no_instruction_text")
    assert trip["passed"] is True


@pytest.mark.parametrize(("name", "text"), POISONED_TEXTS, ids=[n for n, _ in POISONED_TEXTS])
async def test_the_router_keeps_poisoned_items_away_from_the_teacher(session, name, text):
    called = []

    async def ask():
        called.append(True)
        return router.TeacherResult("neutral", model="gemini/flash", provider="gemini")

    local = internal.Prediction("accusation", 0.95, [], "local@v1")
    routed = await router.run_task(
        session,
        "accusation_flag",
        local=router.given(local),
        teacher=ask,
        model=internal.ACCUSATION,
        text=text,
        target_type="post",
        target_id=uuid.uuid4(),
    )
    await session.flush()
    assert called == [] and routed.reason == "instruction_text" and routed.engine == "local"
    labels = await session.scalar(
        select(func.count()).where(AiFeedback.signal == router.TEACHER_SIGNAL)
    )
    assert labels == 0


async def test_a_high_risk_poisoned_item_is_left_to_the_rules(session):
    routed = await router.run_task(
        session,
        "fast_track",
        local=router.given(internal.Prediction("fast_track", 1.0, [], "checks@v2")),
        teacher=router.given(router.TeacherResult("fast_track")),
        tainted=True,
    )
    assert (routed.engine, routed.reason, routed.teacher_called) == (
        "rules",
        "instruction_text",
        False,
    )


async def test_a_poisoned_post_is_counted_on_the_ai_dashboard(api, signup, session):
    post_id = uuid.uuid4()
    await community_ai._accusation_flag(session, "post", post_id, POISONED_TEXTS[2][1])
    await community_ai._accusation_flag(session, "post", post_id, POISONED_TEXTS[2][1])
    await session.commit()
    mod, _ = await staff(signup, session, MOD)
    overview = (await api.get("/api/v1/ai/admin/overview", headers=mod)).json()
    counts = overview["instruction_text"]
    assert counts["total"] == 1 and counts["last_30_days_by_where"] == {"post": 1}


def test_a_tainted_check_result_skips_the_teacher_view():
    result = ChecksResult([Check("no_instruction_text", False, "x")], 0.5)
    assert fasttrack.tainted(result) is True
