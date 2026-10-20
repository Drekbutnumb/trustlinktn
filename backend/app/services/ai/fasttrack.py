import logging
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import IdentifierCrypto
from app.models.ai import AiPrediction
from app.models.claims import Claim
from app.services.ai import internal, router, teacher
from app.services.ai.checks import (
    CHECKS_VERSION,
    ChecksResult,
    load_material,
    pending_images,
    run_checks,
)
from app.services.ai.internal import Prediction, uuid7
from app.services.evidence_strength import apply_strength_levels
from app.services.moderation import ModerationService
from app.services.settings import get_setting

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Reason:
    code: str
    text: str
    params: dict = field(default_factory=dict)

    def as_json(self) -> dict:
        return {"code": self.code, "params": dict(self.params)}


REASON_CODES = (
    "fast_track_off",
    "more_evidence_requested",
    "confidence_low",
    "required_check",
    "images_processing",
    "moderator_on_it",
    "unverified_not_published",
    "teacher_unread_images",
    "teacher_type_unconfirmed",
    "teacher_reads_type",
    "teacher_disagreed",
)


def _required_check(code: str, check) -> Reason:
    state = (
        "not_run" if check is None else "could_not_run" if check.passed is None else "not_passed"
    )
    return Reason(
        "required_check",
        f"{code}: {check.detail if check else 'not run'}",
        {"check": code, "state": state, "detail_code": check.detail_code if check else None},
    )


def _images_processing(count: int) -> Reason:
    return Reason("images_processing", f"{count} image(s) still being processed", {"count": count})


MORE_EVIDENCE = Reason("more_evidence_requested", "a moderator asked for more evidence")
MODERATOR_ON_IT = Reason("moderator_on_it", "a moderator is already reviewing it")
NOT_PUBLISHED = Reason(
    "unverified_not_published",
    "not published as Non vérifié (turned off, or a moderator is on it)",
)
TEACHER_DISAGREED = Reason("teacher_disagreed", "the external AI did not agree")


def reason_texts(reasons: list[Reason]) -> list[str]:
    return [r.text for r in reasons]


def reason_codes(reasons: list[Reason]) -> list[dict]:
    return [r.as_json() for r in reasons]


def _reasons_of(data: dict | None) -> list[Reason]:
    texts = [str(t) for t in (data or {}).get("reasons") or []]
    codes = [c for c in (data or {}).get("reason_codes") or [] if isinstance(c, dict)]
    if len(codes) != len(texts):
        return [Reason("teacher_disagreed", t) for t in texts]
    return [
        Reason(str(c.get("code")), t, dict(c.get("params") or {}))
        for c, t in zip(codes, texts, strict=True)
    ]


@dataclass
class Decision:
    eligible: bool
    reasons: list[Reason] = field(default_factory=list)

    def as_json(self) -> dict:
        return {"reasons": reason_texts(self.reasons), "reason_codes": reason_codes(self.reasons)}


async def store_checks(
    session: AsyncSession, claim: Claim, crypto: IdentifierCrypto
) -> ChecksResult:
    return (await _store_checks(session, claim, crypto))[0]


async def _store_checks(
    session: AsyncSession, claim: Claim, crypto: IdentifierCrypto
) -> tuple[ChecksResult, uuid.UUID]:
    started = time.perf_counter()
    result = await run_checks(session, claim, crypto)
    claim.ai_checks = result.as_json()
    claim.ai_confidence = result.confidence
    await apply_strength_levels(session, claim, result)
    row_id = uuid7()
    session.add(
        AiPrediction(
            id=row_id,
            task="claim_checks",
            source="rules",
            model=CHECKS_VERSION,
            target_type="claim",
            target_id=claim.id,
            output={
                "checks": {c.code: c.passed for c in result.checks},
                "type_suggestion": result.type_suggestion,
                "evidence_pending": result.evidence_pending,
            },
            confidence=result.confidence,
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
    )
    await session.flush()
    return result, row_id


FAST_TRACK = "fast_track"
LEAVE = "leave_for_moderator"


def _external_reading(ev) -> dict | None:
    reading = (ev.extracted_fields or {}).get("reading")
    if isinstance(reading, dict) and isinstance(reading.get("external"), dict):
        return reading["external"]
    return None


def tainted(result: ChecksResult) -> bool:
    check = result.get("no_instruction_text")
    return check is not None and check.passed is False


async def teacher_view(
    session: AsyncSession, claim: Claim, result: ChecksResult, *, eligible: bool = True
) -> router.TeacherResult | None:
    if tainted(result):
        return None
    material = await load_material(session, claim)
    images = material.images
    readings = {ev.id: r for ev in images if (r := _external_reading(ev)) is not None}
    if not readings:
        return None
    reasons: list[Reason] = []
    unread = len(images) - len(readings)
    if unread:
        reasons.append(
            Reason(
                "teacher_unread_images",
                f"{unread} image(s) not read by the external AI",
                {"count": unread},
            )
        )
    type_label = None
    if eligible and claim.claim_type_code is None and result.effective_type:
        answer = await teacher.classify(
            session,
            internal.CLAIM_TYPE,
            teacher.claim_text(claim, material.entries),
            context=teacher.claim_context(claim.direction),
            direction=claim.direction,
            reporter_role=claim.reporter_role,
            target_type="claim",
            target_id=claim.id,
        )
        if answer is None:
            reasons.append(
                Reason(
                    "teacher_type_unconfirmed", "the external AI could not confirm the claim type"
                )
            )
        else:
            type_label = answer.label
            if answer.label != result.effective_type:
                read = answer.label or "none of the types"
                reasons.append(
                    Reason(
                        "teacher_reads_type",
                        f"the external AI reads the claim type as {read}",
                        {"type": answer.label or None},
                    )
                )
    first = next(iter(readings.values()))
    provider = str(first.get("provider") or "external")
    return router.TeacherResult(
        label=None if not eligible else LEAVE if reasons else FAST_TRACK,
        data={
            "read_evidence_ids": [str(i) for i in readings],
            "unread_images": unread,
            "claim_type": type_label,
            "reasons": reason_texts(reasons),
            "reason_codes": reason_codes(reasons),
        },
        model=f"{provider}/{first.get('model') or 'vision'}",
        provider=provider,
    )


async def route(
    session: AsyncSession,
    claim: Claim,
    result: ChecksResult,
    decision: Decision,
    checks_id: uuid.UUID | None = None,
) -> tuple[router.RoutedResult, Decision]:
    local = Prediction(
        label=FAST_TRACK if decision.eligible else LEAVE,
        confidence=float(result.confidence or 0.0),
        explanation=reason_texts(decision.reasons)[:8],
        model=CHECKS_VERSION,
        prediction_id=checks_id,
    )
    view = await teacher_view(session, claim, result, eligible=decision.eligible)
    routed = await router.run_task(
        session,
        "fast_track",
        local=router.given(local),
        teacher=router.given(view) if view is not None else None,
        target_type="claim",
        target_id=claim.id,
        tainted=tainted(result),
    )
    if decision.eligible and routed.engine == "teacher" and routed.label != FAST_TRACK:
        data = routed.teacher.data if routed.teacher is not None else None
        why = _reasons_of(data if isinstance(data, dict) else None) or [TEACHER_DISAGREED]
        decision = Decision(False, why)
    return routed, decision


async def decide(session: AsyncSession, claim: Claim, result: ChecksResult) -> Decision:
    reasons: list[Reason] = []
    if not await get_setting(session, "ai_fast_track_enabled"):
        reasons.append(Reason("fast_track_off", "fast-track is turned off"))
    if claim.more_evidence_requested_at is not None:
        reasons.append(MORE_EVIDENCE)
    threshold = float(await get_setting(session, "ai_fast_track_threshold"))
    if result.confidence is None or result.confidence < threshold:
        shown = "none" if result.confidence is None else f"{result.confidence:.2f}"
        reasons.append(
            Reason(
                "confidence_low",
                f"confidence {shown} is below {threshold:.2f}",
                {"confidence": result.confidence, "threshold": threshold},
            )
        )
    for code in await get_setting(session, "ai_fast_track_required_checks"):
        check = result.get(code)
        if check is None or check.passed is not True:
            reasons.append(_required_check(code, check))
    for code in await get_setting(session, "ai_fast_track_blocking_checks"):
        check = result.get(code)
        if check is not None and check.passed is False:
            reasons.append(_required_check(code, check))
    if result.evidence_pending:
        reasons.append(_images_processing(result.evidence_pending))
    return Decision(not reasons, reasons)


async def publish_blockers(
    session: AsyncSession, claim: Claim, result: ChecksResult
) -> list[Reason]:
    reasons: list[Reason] = []
    if claim.more_evidence_requested_at is not None:
        reasons.append(MORE_EVIDENCE)
    for code in await get_setting(session, "ai_fast_track_required_checks"):
        check = result.get(code)
        if check is None or check.passed is not True:
            reasons.append(_required_check(code, check))
    if result.evidence_pending:
        reasons.append(_images_processing(result.evidence_pending))
    return reasons


async def analyze_claim(
    session: AsyncSession, claim_id: uuid.UUID, crypto: IdentifierCrypto, *, wait: bool = True
) -> str:
    if not get_settings().ai_enabled:
        return "disabled"
    claim = await session.get(Claim, claim_id, with_for_update=True)
    if claim is None or claim.status != "submitted" or claim.fast_tracked_at is not None:
        return "ignored"
    if wait and pending_images(await load_material(session, claim)):
        minutes = int(await get_setting(session, "ai_evidence_wait_minutes"))
        if claim.created_at > datetime.now(UTC) - timedelta(minutes=minutes):
            return "waiting"
    result, checks_id = await _store_checks(session, claim, crypto)
    status = await _route_and_publish(session, claim, crypto, result, checks_id)
    await follow_up(session, claim, crypto)
    return status


async def _route_and_publish(
    session: AsyncSession,
    claim: Claim,
    crypto: IdentifierCrypto,
    result: ChecksResult,
    checks_id: uuid.UUID,
) -> str:
    routed, decision = await route(
        session, claim, result, await decide(session, claim, result), checks_id
    )
    claim.ai_checks = {
        **claim.ai_checks,
        "route": {
            "engine": routed.engine,
            "reason": routed.reason,
            "teacher_label": routed.teacher.label if routed.teacher else None,
        },
    }
    if decision.eligible:
        type_code = result.effective_type if claim.claim_type_code is None else None
        checks = {**claim.ai_checks, "decision": "fast_tracked", **Decision(True).as_json()}
        done = await ModerationService(session, crypto).fast_track(
            claim.id, result.confidence or 0.0, checks, type_code=type_code
        )
        if done is not None:
            return "fast_tracked"
        decision.reasons.append(MODERATOR_ON_IT)
    elif not await publish_blockers(session, claim, result):
        type_code = result.effective_type if claim.claim_type_code is None else None
        checks = {
            **claim.ai_checks,
            "decision": "published_unverified",
            **decision.as_json(),
        }
        done = await ModerationService(session, crypto).publish_unverified(
            claim.id, result.confidence, checks, type_code=type_code
        )
        if done is not None:
            return "published_unverified"
        decision.reasons.append(NOT_PUBLISHED)
    claim.ai_checks = {
        **claim.ai_checks,
        "decision": "left_for_moderator",
        **decision.as_json(),
    }
    await session.flush()
    return "checked"


async def recheck_claim(session: AsyncSession, claim: Claim, crypto: IdentifierCrypto) -> None:
    result = await store_checks(session, claim, crypto)
    decision = await decide(session, claim, result)
    claim.ai_checks = {**claim.ai_checks, "decision": "rechecked", **decision.as_json()}
    await session.flush()
    await follow_up(session, claim, crypto)


async def follow_up(session: AsyncSession, claim: Claim, crypto: IdentifierCrypto) -> None:
    from app.services.ai import brief, name_masks

    for step, run in (
        ("name boxes", lambda: name_masks.propose_for_claim(session, claim, crypto)),
        ("reasoning brief", lambda: brief.refresh(session, claim)),
    ):
        try:
            async with session.begin_nested():
                await run()
        except Exception:
            logger.exception("ai follow-up: %s failed for claim %s", step, claim.id)


async def fast_track_stats(session: AsyncSession, days: int = 30) -> dict[str, float | int | None]:
    since = datetime.now(UTC) - timedelta(days=days)
    fast = Claim.fast_tracked_at.is_not(None)
    row = (
        await session.execute(
            select(
                func.count().filter(Claim.ai_checks.is_not(None)),
                func.count().filter(fast),
                func.count().filter(
                    fast, Claim.reviewed_by.is_not(None), Claim.status != "removed_by_moderation"
                ),
                func.count().filter(
                    fast, Claim.status == "removed_by_moderation", Claim.outcome_code.is_(None)
                ),
                func.count().filter(
                    fast, Claim.reviewed_by.is_(None), Claim.status != "removed_by_moderation"
                ),
                func.avg(Claim.ai_confidence),
            ).where(Claim.created_at >= since)
        )
    ).one()
    checked, fast_tracked, confirmed, pulled_back, pending, avg_conf = row
    decided = confirmed + pulled_back
    return {
        "days": days,
        "checked": checked,
        "fast_tracked": fast_tracked,
        "confirmed": confirmed,
        "pulled_back": pulled_back,
        "waiting_final_review": pending,
        "confirm_rate": round(confirmed / decided, 3) if decided else None,
        "avg_confidence": round(float(avg_conf), 3) if avg_conf is not None else None,
    }
