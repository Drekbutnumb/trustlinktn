"""AI fast-track: OCR, evidence checks, fast-track, final review, public display."""

import io
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.ai import AiPrediction
from app.models.claims import Claim, Evidence, Redaction
from app.models.images import Notification
from app.models.system import AuditLog, OutboxJob, Setting
from app.models.users import User
from app.services import outbox
from app.services.ai import fasttrack, internal, router, teacher
from app.services.ai.checks import run_checks
from app.services.evidence_processing import process_evidence
from app.services.ocr import RapidOcr, dates_in_text, fold, phones_in_text
from app.services.public_disputes import public_state
from app.services.trust_score import ClaimFacts, ScoreParams, compute
from app.storage import create_s3_client
from tests.db.test_claims import claim_body, upload
from tests.db.test_moderation import staff

BUYER, SELLER, MOD, OTHER = "22111111", "98765432", "22000002", "22333333"
SELLER_WRITTEN = "+216 98 765 432"
TODAY = date.today()


# ---------- helpers ----------


def text_image(lines: list[str], bg=(255, 255, 255), seed: int = 0) -> bytes:
    """A screenshot-like JPEG with readable text (a coloured band and its own size, so
    the pictures differ)."""
    size = (900, 420 + seed * 20)
    img = Image.new("RGB", size, bg)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, size[0], 40 + seed * 17), fill=((seed * 70) % 255, 120, 200))
    font = ImageFont.load_default(size=34)
    for i, line in enumerate(lines):
        draw.text((24, 90 + i * 60), line, fill=(0, 0, 0), font=font)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def evidence_images(phone_in_chat: bool = True) -> list[tuple[str, bytes]]:
    chat = ["Seller: send 89 DT on D17", f"Date {TODAY.strftime('%d/%m/%Y')}"]
    if phone_in_chat:
        chat.insert(0, f"Chat with {SELLER_WRITTEN}")
    return [
        ("listing_screenshot", text_image(["Leather bag 89 DT", "Genuine leather"], seed=1)),
        ("item_photo", text_image(["Plastic bag received"], bg=(230, 220, 200), seed=2)),
        ("chat_screenshot", text_image(chat, bg=(220, 245, 220), seed=3)),
    ]


@pytest.fixture
def s3():
    return create_s3_client()


async def established(session, user_id, days=30):
    await session.execute(
        update(User)
        .where(User.id == user_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=days))
    )
    await session.commit()


async def file_with_images(api, session, s3, bucket, headers, images, **extra) -> uuid.UUID:
    ids = []
    for kind, data in images:
        r = await upload(api, headers, kind, data=data)
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
    for ev_id in ids:
        assert await process_evidence(session, s3, bucket, uuid.UUID(ev_id)) == "done"
    await session.commit()
    body = claim_body(ids, target={"type": "phone", "value": SELLER}, **extra)
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return uuid.UUID(r.json()["id"])


@pytest.fixture
def no_type_model(monkeypatch):
    """The claim-type model is a2's; here it is pinned so the checks are deterministic."""

    async def fixed(session, text, **kw):
        return internal.Prediction("different_product", 0.91, ["plastic", "leather"], "t@v1")

    monkeypatch.setattr(internal, "classify_claim_type", fixed)


async def analyze(session, claim_id, wait=False) -> str:
    result = await fasttrack.analyze_claim(session, claim_id, get_crypto(), wait=wait)
    await session.commit()
    return result


async def phone_facts(api, headers, phone=SELLER):
    r = await api.post("/api/v1/lookup/phone", json={"phone": phone}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["claims_by_buyers"]


# ---------- OCR ----------


def test_phones_dates_fold():
    assert phones_in_text("Call +216 22 123 456 now") == ["+21622123456"]
    assert phones_in_text("22 123 456 85 DT") == ["+21622123456"]
    assert phones_in_text("(+216) 98-765-432 or 0021622123456") == [
        "+21698765432",
        "+21622123456",
    ]
    assert phones_in_text("٢٢١٢٣٤٥٦") == ["+21622123456"]
    assert phones_in_text("on 2026-09-12, total 1 250.500 DT, RIB 08 006 0123456789") == []
    found = dates_in_text("le 12/09/2026, puis 3 mai et 2026-08-30, 12 sept. 2026", 2026)
    assert set(found) == {date(2026, 9, 12), date(2026, 5, 3), date(2026, 8, 30)}
    assert fold("instagram.c0m/Bella_Shop").endswith(fold("bella_shop"))


def test_rapid_ocr_reads_text():
    words = RapidOcr().read(Image.open(io.BytesIO(text_image([f"Tel {SELLER_WRITTEN}"]))))
    assert any(phones_in_text(w.text) == ["+21698765432"] for w in words)
    assert all(w.box.w > 0 and w.box.h > 0 for w in words)


async def test_processing_stores_ocr_and_phone_boxes(api, signup, session, s3, test_bucket):
    headers, _ = await signup(BUYER)
    r = await upload(api, headers, "chat_screenshot", data=text_image([f"Tel {SELLER_WRITTEN}"]))
    ev_id = uuid.UUID(r.json()["id"])
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    ev = await session.get(Evidence, ev_id)
    assert "98" in ev.ocr_text and ev.extracted_fields["ocr"]["engine"] == "rapid"
    assert ev.extracted_fields["ocr"]["words"][0]["box"]
    boxes = (await session.scalars(select(Redaction).where(Redaction.evidence_id == ev_id))).all()
    assert [(b.source, b.kind, b.status) for b in boxes] == [("ocr", "phone", "suggested")]


# ---------- checks + fast-track ----------


async def test_strong_claim_is_fast_tracked(api, signup, session, s3, test_bucket, no_type_model):
    headers, buyer_id = await signup(BUYER)
    _, seller_id = await signup(SELLER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    assert (await session.get(Claim, claim_id)).visibility == "private"  # every claim starts so

    assert await analyze(session, claim_id) == "fast_tracked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert (claim.status, claim.visibility) == ("awaiting_response", "public")
    assert claim.fast_tracked_at and claim.reviewed_by is None and claim.response_deadline
    assert claim.unverified_published_at is None and public_state(claim) == "final_review"
    assert claim.ai_confidence >= 0.9 and claim.ai_checks["decision"] == "fast_tracked"
    checks = {c["code"]: c["passed"] for c in claim.ai_checks["checks"]}
    assert checks["target_in_evidence"] and checks["required_evidence"]
    assert checks["dates_consistent"] and checks["facts_only_wording"]
    # Same side effects as an approval, without a moderator.
    kinds = (
        await session.execute(select(Notification.user_id, Notification.kind, Notification.payload))
    ).all()
    assert {str(u) for u, k, _ in kinds if k == "claim.approved"} == {buyer_id, seller_id}
    assert all(p.get("fast_tracked") for _, k, p in kinds if k == "claim.approved")
    assert await session.scalar(select(func.count()).where(OutboxJob.job_type == "claim.approved"))
    log = await session.scalar(select(AuditLog).where(AuditLog.action == "claim.fast_track"))
    assert log.actor_id is None and log.detail["by"] == "ai"
    assert await session.scalar(select(func.count()).where(AiPrediction.task == "claim_checks"))

    # Public: "under final review" (count + type), not a reviewed claim.
    other, _ = await signup(OTHER)
    facts = await phone_facts(api, other)
    assert facts["tier"] == "under_final_review"
    assert (facts["under_final_review"], facts["reviewed_total"]) == (1, 0)
    assert facts["under_final_review_by_type"] == {"different_product": 1}
    assert facts["by_type"] == {}

    # The moderator's final review.
    mod, mod_id = await staff(signup, session, MOD)
    queue = (await api.get("/api/v1/moderation/claims?stage=final_review", headers=mod)).json()
    assert [q["claim"]["id"] for q in queue] == [str(claim_id)]
    assert queue[0]["fast_track"]["final_review_pending"] is True
    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert case["suggested_target_confirmed"] is True
    assert case["ai_checks"]["decision"] == "fast_tracked"
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/final-review",
        json={"decision": "confirm"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert str(claim.reviewed_by) == mod_id
    assert await session.scalar(
        select(func.count()).where(OutboxJob.job_type == "claim.final_reviewed")
    )
    facts = await phone_facts(api, other)
    assert (facts["under_final_review"], facts["reviewed_total"]) == (0, 1)
    assert facts["tier"] == "single_report"
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/final-review",
        json={"decision": "confirm"},
        headers=mod,
    )
    assert r.json()["error"]["code"] == "not_in_final_review"


async def test_target_missing_leaves_claim_for_moderator(
    api, signup, session, s3, test_bucket, no_type_model
):
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    images = evidence_images(phone_in_chat=False)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, images)
    assert await analyze(session, claim_id) == "checked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert claim.status == "submitted" and claim.fast_tracked_at is None
    assert claim.ai_checks["decision"] == "left_for_moderator"
    assert any(r.startswith("target_in_evidence") for r in claim.ai_checks["reasons"])
    codes = claim.ai_checks["reason_codes"]
    assert len(codes) == len(claim.ai_checks["reasons"])
    assert {
        "code": "required_check",
        "params": {
            "check": "target_in_evidence",
            "state": "not_passed",
            "detail_code": "target_not_found",
        },
    } in codes

    mod, _ = await staff(signup, session, MOD)
    [item] = (await api.get("/api/v1/moderation/claims", headers=mod)).json()
    assert "target_in_evidence" in item["ai_failed_checks"]
    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert case["suggested_target_confirmed"] is False
    assert case["fast_track"] == {
        "fast_tracked_at": None,
        "final_review_pending": False,
        "ai_confidence": claim.ai_confidence,
    }
    r = await api.post(f"/api/v1/moderation/claims/{claim_id}/ai-checks", headers=mod)
    assert r.status_code == 200, r.text
    assert r.json()["decision"] == "rechecked"
    assert (await session.get(Claim, claim_id, populate_existing=True)).status == "submitted"


async def test_new_reporter_and_label_words_are_not_fast_tracked(
    api, signup, session, s3, test_bucket, no_type_model
):
    headers, _ = await signup(BUYER)  # account created today
    claim_id = await file_with_images(
        api,
        session,
        s3,
        test_bucket,
        headers,
        evidence_images(),
        text="This seller is a scammer, he sent a plastic bag instead of leather.",
    )
    assert await analyze(session, claim_id) == "checked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    checks = {c["code"]: c for c in claim.ai_checks["checks"]}
    assert checks["reporter_in_good_standing"]["passed"] is False
    assert checks["facts_only_wording"]["passed"] is False
    assert "scammer" in checks["facts_only_wording"]["data"]["words"]
    assert claim.status == "submitted"


async def test_reused_evidence_fails_the_check(
    api, signup, session, s3, test_bucket, no_type_model
):
    first, first_id = await signup(OTHER)
    await established(session, first_id)
    await file_with_images(api, session, s3, test_bucket, first, evidence_images())
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    claim = await session.get(Claim, claim_id)
    result = await run_checks(session, claim, get_crypto())
    check = result.get("evidence_not_reused")
    assert check.passed is False and len(check.evidence_ids) == 3


async def test_waits_for_evidence_processing(api, signup, session, s3, test_bucket, no_type_model):
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    await session.execute(update(Evidence).values(processing_status="pending"))
    await session.commit()
    assert await analyze(session, claim_id, wait=True) == "waiting"
    assert (await session.get(Claim, claim_id, populate_existing=True)).ai_checks is None
    # Waited long enough: the checks run with what they have.
    session.add(Setting(key="ai_evidence_wait_minutes", value=0))
    await session.commit()
    assert await analyze(session, claim_id, wait=True) == "checked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert claim.ai_checks["evidence_pending"] == 3
    assert any("still being processed" in r for r in claim.ai_checks["reasons"])
    assert {"code": "images_processing", "params": {"count": 3}} in claim.ai_checks["reason_codes"]


async def test_moderator_on_the_case_blocks_fast_track(
    api, signup, session, s3, test_bucket, no_type_model
):
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    mod, _ = await staff(signup, session, MOD)
    await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)  # assigns it
    assert await analyze(session, claim_id) == "checked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert claim.status == "submitted"
    assert "a moderator is already reviewing it" in claim.ai_checks["reasons"]
    assert {"code": "moderator_on_it", "params": {}} in claim.ai_checks["reason_codes"]


async def test_fast_track_can_be_turned_off(api, signup, session, s3, test_bucket, no_type_model):
    """Fast-track off: a claim whose required checks pass goes public as "Non vérifié"
    (weight 0, a moderator's final review); with claims_publish_unverified off too, it
    waits private for a moderator."""
    session.add(Setting(key="ai_fast_track_enabled", value=False))
    session.add(Setting(key="claims_publish_unverified", value=False))
    await session.commit()
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    assert await analyze(session, claim_id) == "checked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert claim.ai_confidence >= 0.9 and claim.status == "submitted"
    assert public_state(claim) is None

    setting = await session.get(Setting, "claims_publish_unverified")
    setting.value = True
    await session.commit()
    assert await analyze(session, claim_id) == "published_unverified"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert claim.status == "awaiting_response" and claim.visibility == "public"
    assert claim.unverified_published_at and claim.fast_tracked_at is None
    assert public_state(claim) == "unverified"
    assert claim.ai_checks["decision"] == "published_unverified"
    assert any("fast-track is turned off" in r for r in claim.ai_checks["reasons"])
    assert claim.ai_checks["reason_codes"][0] == {"code": "fast_track_off", "params": {}}


@pytest.fixture
def type_teacher(monkeypatch):
    """The external AI teacher's claim type (prompt classify_text), pinned."""

    async def classify(session, name, text, **kw):
        assert name == internal.CLAIM_TYPE
        return router.TeacherResult("different_product", model="gemini/flash", provider="gemini")

    monkeypatch.setattr(teacher, "classify", classify)


async def test_unclassified_claim_gets_the_model_type(
    api, signup, session, s3, test_bucket, no_type_model, type_teacher
):
    """Task claim_type_record (medium risk): the teacher confirms the type -> recorded."""
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(
        api, session, s3, test_bucket, headers, evidence_images(), type=None
    )
    assert await analyze(session, claim_id) == "fast_tracked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert (claim.claim_type_code, claim.classified_by) == ("different_product", "ai")


async def test_unclassified_claim_type_needs_the_teacher(
    api, signup, session, s3, test_bucket, no_type_model
):
    """No external AI (no provider key): the local model's type is shown to the
    moderator but never recorded from it alone, so required_evidence can't pass and the
    claim waits for a moderator (prereview finding 5)."""
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(
        api, session, s3, test_bucket, headers, evidence_images(), type=None
    )
    assert await analyze(session, claim_id) == "checked"
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert (claim.claim_type_code, claim.fast_tracked_at) == (None, None)
    assert claim.ai_checks["type_suggestion"]["code"] == "different_product"
    assert claim.ai_checks["effective_type"] is None
    checks = {c["code"]: c for c in claim.ai_checks["checks"]}
    assert checks["required_evidence"]["passed"] is None
    assert checks["type_confident"]["data"]["route"] == {
        "engine": "local",
        "reason": "teacher_unavailable",
        "recorded": None,
    }
    assert any(r.startswith("required_evidence") for r in claim.ai_checks["reasons"])


async def test_pull_back(api, signup, session, s3, test_bucket, no_type_model):
    headers, buyer_id = await signup(BUYER)
    _, seller_id = await signup(SELLER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    assert await analyze(session, claim_id) == "fast_tracked"
    mod, _ = await staff(signup, session, MOD)
    url = f"/api/v1/moderation/claims/{claim_id}/final-review"
    r = await api.post(url, json={"decision": "pull_back"}, headers=mod)
    assert r.json()["error"]["code"] == "reason_required"
    r = await api.post(
        url,
        json={"decision": "pull_back", "reason": "The screenshot shows another number."},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    claim = await session.get(Claim, claim_id, populate_existing=True)
    assert (claim.status, claim.visibility, claim.outcome_code) == (
        "removed_by_moderation",
        "private",
        None,
    )
    assert claim.outcome_reason.startswith("The screenshot")
    told = await session.scalars(
        select(Notification.user_id).where(Notification.kind == "claim.pulled_back")
    )
    assert {str(u) for u in told} == {buyer_id, seller_id}
    other, _ = await signup(OTHER)
    facts = await phone_facts(api, other)
    assert facts["tier"] == "no_reports" and facts["under_final_review"] == 0
    # Not a dismissal: the reporter's next claims still show "under review".
    r = await api.post(
        "/api/v1/claims",
        json=claim_body(
            [(await upload(api, headers, k)).json()["id"] for k in ("listing_screenshot",)],
            target={"type": "phone", "value": "55123456"},
            type=None,
        ),
        headers=headers,
    )
    assert r.status_code == 201, r.text
    assert r.json()["visibility"] == "private"
    case = (await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)).json()
    assert case["reporter"]["dismissed"] == 0


@pytest.fixture
def model_store(test_bucket):
    from app.services.ai import registry

    registry.use_store(bucket=test_bucket)  # trained models go to the test bucket
    yield
    registry.use_store()


async def test_checks_with_the_internal_type_model(
    api, signup, session, s3, test_bucket, model_store
):
    """No pinned model: the internal claim-type model (trained from its seed on first
    use) reads the claim; the check and its suggestion are filled in."""
    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(
        api, session, s3, test_bucket, headers, evidence_images(), type=None
    )
    result = await run_checks(session, await session.get(Claim, claim_id), get_crypto())
    check = result.get("type_confident")
    assert check.passed is not None and result.type_suggestion["code"]
    assert result.type_suggestion["model"].startswith("claim_type@")


async def test_claim_submitted_is_dispatched_to_the_analyzer(api, signup, session):
    session.add(OutboxJob(job_type="claim.submitted", payload={"claim_id": str(uuid.uuid4())}))
    await session.commit()
    calls = []

    async def enqueue(function, **kwargs):
        calls.append((function, kwargs.get("claim_id")))

    assert await outbox.dispatch(session, enqueue) == 1
    assert calls[0][0] == "analyze_claim_job"


async def test_analyze_job_retries_while_evidence_is_processed(
    api, signup, session, s3, test_bucket, engine, no_type_model
):
    from arq.worker import Retry
    from sqlalchemy.ext.asyncio import async_sessionmaker

    from app.services.ai import jobs

    headers, buyer_id = await signup(BUYER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, test_bucket, headers, evidence_images())
    await session.execute(update(Evidence).values(processing_status="pending"))
    await session.commit()
    ctx = {"session_factory": async_sessionmaker(engine, expire_on_commit=False), "job_try": 1}
    with pytest.raises(Retry):
        await jobs.analyze_claim_job(ctx, str(claim_id))
    ctx["job_try"] = jobs.ANALYZE_MAX_TRIES  # last try: runs with what it has
    assert await jobs.analyze_claim_job(ctx, str(claim_id)) == "checked"


# ---------- trust score ----------


def _facts(claim_id: str, final: bool) -> ClaimFacts:
    return ClaimFacts(
        claim_id=claim_id,
        group=claim_id,
        type_weight=1.0,
        strength=2,
        credibility=0.5,
        status="awaiting_response",
        visibility="public",
        outcome_category=None,
        outcome_weight=None,
        age_days=1,
        final_review_pending=final,
    )


def test_final_review_claims_weigh_nothing():
    only_final = compute([_facts("a", True)], ScoreParams(), None)
    assert (only_final.candidate_tier, only_final.score) == ("under_final_review", 0.0)
    assert (only_final.under_final_review, only_final.reviewed) == (1, 0)
    mixed = compute([_facts("a", True), _facts("b", False)], ScoreParams(), None)
    assert mixed.candidate_tier == "single_report" and mixed.reviewed == 1
