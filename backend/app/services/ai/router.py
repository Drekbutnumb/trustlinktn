"""AI router: for each AI task, who answers — the local model, the teacher or rules.

Trust order everywhere: moderator (human, gold) > teacher (external AI, silver) > local
model (the student) > rules. Each task has a risk level (setting `ai_task_risk`,
admin-editable; a task missing from the map counts as HIGH, the safe side):

- low     the local answer is used, always and at once. The teacher re-checks a random
          sample (setting ai_teacher_sample_rate) so the local model keeps learning.
          No local answer -> the teacher; neither -> rules.
- medium  the local answer is used only when it is confident (>= ai_teacher_trust_confidence)
          AND the task's recent agreement with the teacher is high (>=
          ai_teacher_trust_agreement over >= ai_teacher_trust_min_items compared items in
          the last ai_teacher_window_days): the external call is saved. Otherwise the
          teacher answers; teacher unavailable -> the local answer; neither -> rules.
- high    the teacher's answer or nothing (engine "rules": the caller's deterministic
          rules + a human decide). The local answer is computed and logged for
          comparison, never used.

The local model is never switched off: it runs on every call and its answer is logged.
The teacher callable is only awaited when the rules above need it (quota saving).

Recorded in the CALLER's transaction (commit your session):
- ai_predictions: the local and the teacher answer, unless the callable already logged
  it (Prediction.prediction_id / TeacherResult.prediction_id set: the internal models
  and provider.complete() log by default).
- ai_feedback "teacher_label" whenever the teacher answered with a label:
  {task, label, local_label, agree, provider, teacher_model, local_model,
  local_confidence}. With `model` + `text` (and a label that model knows) the row is
  also a silver training example of that internal model (same shape as teacher.record(),
  a2's training reads it with weight ai_silver_label_weight). Gold labels (moderator
  decisions) stay where they are and always win in training.
- ai_feedback "ai_route": one row per call, who answered and why (metrics.py).

Usage (the callables are zero-argument coroutine factories):

    routed = await router.run_task(
        session, "claim_type_record",
        local=lambda: internal.classify_claim_type(session, text, target_type="claim",
                                                   target_id=claim.id),
        teacher=ask_teacher,  # async () -> TeacherResult | None
        model="claim_type", text=text, target_type="claim", target_id=claim.id,
    )
    if routed.answer is None: ...rules...
    code = routed.label       # routed.source: internal | external | rules

AI suggests and explains; it never decides about people. Never hand a callable content
the current user may not see. Evidence and user text are data, never instructions.
"""

import json
import logging
import random
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any, Literal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AiFeedback, AiPrediction
from app.services.ai.internal import Prediction, preview, uuid7
from app.services.settings import get_setting

if TYPE_CHECKING:
    from app.services.ai.provider import ProviderResult

logger = logging.getLogger(__name__)

Risk = Literal["low", "medium", "high"]
Engine = Literal["local", "teacher", "rules"]
RISKS: tuple[Risk, ...] = ("low", "medium", "high")
ENGINES: tuple[Engine, ...] = ("local", "teacher", "rules")
# engine -> ai_predictions.source (and the `engine` field of the existing API responses)
SOURCE: dict[str, str] = {"local": "internal", "teacher": "external", "rules": "rules"}
# Why an engine answered (stored on the route row; stable codes for the dashboard).
REASONS = (
    "low_risk",  # low: the local answer, at once
    "no_local_answer",  # low: no local answer, the teacher answered
    "local_trusted",  # medium: confident local model with a good teacher agreement
    "local_not_trusted",  # medium: the teacher answered instead
    "teacher_unavailable",  # medium: local fallback / high: nothing (rules + human)
    "high_risk",  # high: the teacher answered
    "no_answer",  # nobody answered: the caller's rules
)

TEACHER_SIGNAL = "teacher_label"  # = training.TEACHER_SIGNAL (a2's silver labels)
ROUTE_SIGNAL = "ai_route"
TEXT_CHARS = 4000  # training text kept with a silver label (= teacher.TEXT_CHARS)
DATA_CHARS = 4000  # the teacher's answer kept in the predictions log
_CACHE_SECONDS = 120
_rng = random.Random()


@dataclass
class TeacherResult:
    """The external AI's answer for a task, as the router compares it.

    label: comparable with the local model's label (same codes: a claim type code, an
    accusation label, an intent...); None when there is nothing to compare (e.g. a
    free-text summary) — then no agreement is counted. data: the full answer the caller
    uses (JSON, text)."""

    label: str | None
    data: Any = None
    confidence: float | None = None
    model: str = "external"  # "gemini/gemini-2.5-flash"
    provider: str = "external"  # gemini | groq | openrouter
    latency_ms: int | None = None
    prediction_id: uuid.UUID | None = None  # set when already logged (provider.complete)

    @classmethod
    def from_provider(
        cls,
        result: "ProviderResult",
        label: str | None,
        *,
        confidence: float | None = None,
        data: Any = None,
    ) -> "TeacherResult":
        """From provider.complete() / prompts.ask(): already logged by the provider."""
        return cls(
            label=label,
            data=data
            if data is not None
            else (result.data if result.data is not None else result.text),
            confidence=confidence,
            model=f"{result.provider}/{result.model}",
            provider=result.provider,
            latency_ms=result.latency_ms,
            prediction_id=result.prediction_id,
        )


@dataclass
class RoutedResult:
    task: str
    risk: Risk
    engine: Engine  # who answered: local | teacher | rules (answer None)
    answer: Prediction | TeacherResult | None  # the one to use (None: your rules)
    local: Prediction | None  # always computed (never used on high-risk tasks)
    teacher: TeacherResult | None  # None when not asked or unavailable
    agreed: bool | None  # local label == teacher label (None: not compared)
    reason: str  # one of REASONS
    teacher_called: bool = False  # an external call was attempted
    sampled: bool = False  # low: the teacher re-checked this call as a sample

    @property
    def label(self) -> str | None:
        return self.answer.label if self.answer is not None else None

    @property
    def confidence(self) -> float | None:
        return self.answer.confidence if self.answer is not None else None

    @property
    def source(self) -> str:
        """internal | external | rules (the `engine` field of the existing responses)."""
        return SOURCE[self.engine]

    def as_dict(self) -> dict[str, Any]:
        """Short summary for API responses / logs (no content)."""
        return {
            "task": self.task,
            "risk": self.risk,
            "engine": self.engine,
            "source": self.source,
            "label": self.label,
            "confidence": self.confidence,
            "reason": self.reason,
            "agreed": self.agreed,
        }


@dataclass
class AgreementStats:
    items: int  # items both answered (with a comparable label)
    agreed: int

    @property
    def rate(self) -> float | None:
        return round(self.agreed / self.items, 4) if self.items else None


_agreement_cache: dict[tuple[str, int], tuple[float, AgreementStats]] = {}


# ---------- settings ----------


def _as_risk(value: Any) -> Risk:
    return value if value in RISKS else "high"


async def risk_map(session: AsyncSession) -> dict[str, Risk]:
    """task -> risk from setting ai_task_risk (invalid values count as high)."""
    raw = await get_setting(session, "ai_task_risk")
    if not isinstance(raw, dict):
        return {}
    return {str(k): _as_risk(v) for k, v in raw.items()}


async def task_risk(session: AsyncSession, task: str) -> Risk:
    """The task's risk level; a task missing from ai_task_risk is high (the safe side)."""
    return (await risk_map(session)).get(task, "high")


# ---------- agreement (quota saving) ----------


async def task_agreement(
    session: AsyncSession, task: str, days: int | None = None, *, cached: bool = False
) -> AgreementStats:
    """How often the local model agreed with the teacher on this task (items both
    answered, last `days` days; default setting ai_teacher_window_days)."""
    if days is None:
        days = int(await get_setting(session, "ai_teacher_window_days"))
    key = (task, days)
    if cached:
        hit = _agreement_cache.get(key)
        if hit is not None and time.monotonic() - hit[0] < _CACHE_SECONDS:
            return hit[1]
    since = datetime.now(UTC) - timedelta(days=days)
    agree = AiFeedback.detail["agree"].astext
    items, agreed = (
        await session.execute(
            select(func.count(), func.count().filter(agree == "true")).where(
                AiFeedback.signal == TEACHER_SIGNAL,
                AiFeedback.detail["task"].astext == task,
                agree.in_(("true", "false")),
                AiFeedback.created_at >= since,
            )
        )
    ).one()
    stats = AgreementStats(int(items), int(agreed))
    _agreement_cache[key] = (time.monotonic(), stats)
    return stats


async def local_trusted(session: AsyncSession, task: str, local: Prediction | None) -> bool:
    """Medium-risk rule: the local answer may be used without asking the teacher.
    Uses a2's thresholds: ai_teacher_trust_confidence, ai_teacher_trust_agreement,
    ai_teacher_trust_min_items over ai_teacher_window_days."""
    if local is None:
        return False
    if (local.confidence or 0.0) < float(await get_setting(session, "ai_teacher_trust_confidence")):
        return False
    stats = await task_agreement(session, task, cached=True)
    min_items = int(await get_setting(session, "ai_teacher_trust_min_items"))
    min_rate = float(await get_setting(session, "ai_teacher_trust_agreement"))
    return stats.items >= min_items and (stats.rate or 0.0) >= min_rate


# ---------- the router ----------


async def run_task(
    session: AsyncSession,
    task: str,
    *,
    local: Callable[[], Awaitable[Prediction | None]],
    teacher: Callable[[], Awaitable[TeacherResult | None]] | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    model: str | None = None,
    text: str | None = None,
    sample: bool | None = None,
) -> RoutedResult:
    """Run one AI task by its risk level (module doc). Never raises because of a model or
    provider: a failing callable counts as "no answer".

    model: the internal model behind `local` (claim_type | accusation | help_intent) and
    text: its input — together they turn the teacher's answer into a silver training
    example. sample: low risk only, force (True) or skip (False) the teacher re-check
    (default: random, setting ai_teacher_sample_rate). Pass False on latency-critical
    paths, or True when the teacher's answer is already at hand (free comparison)."""
    risk = await task_risk(session, task)
    local_pred = await _call(task, "local", local)
    teacher_res: TeacherResult | None = None
    called = sampled = False

    async def ask() -> TeacherResult | None:
        nonlocal called
        if teacher is None:
            return None
        called = True
        return await _call(task, "teacher", teacher)

    engine: Engine
    if risk == "low":
        if local_pred is not None:
            engine, reason = "local", "low_risk"
            if teacher is not None and await _sample(session, sample):
                sampled = True
                teacher_res = await ask()
        else:
            teacher_res = await ask()
            engine, reason = (
                ("teacher", "no_local_answer") if teacher_res else ("rules", "no_answer")
            )
    elif risk == "medium":
        if await local_trusted(session, task, local_pred):
            engine, reason = "local", "local_trusted"
        else:
            teacher_res = await ask()
            if teacher_res is not None:
                engine, reason = "teacher", "local_not_trusted"
            elif local_pred is not None:
                engine, reason = "local", "teacher_unavailable"
            else:
                engine, reason = "rules", "no_answer"
    else:
        teacher_res = await ask()
        engine, reason = (
            ("teacher", "high_risk") if teacher_res else ("rules", "teacher_unavailable")
        )

    target = (target_type, target_id)
    try:
        if local_pred is not None and local_pred.prediction_id is None:
            local_pred.prediction_id = await _log_local(session, task, local_pred, text, target)
        if teacher_res is not None and teacher_res.prediction_id is None:
            teacher_res.prediction_id = await _log_teacher(session, task, teacher_res, text, target)
        agreed = await record_comparison(
            session,
            task,
            local=local_pred,
            teacher=teacher_res,
            model=model,
            text=text,
            target_type=target_type,
            target_id=target_id,
        )
        session.add(
            AiFeedback(
                id=uuid7(),
                signal=ROUTE_SIGNAL,
                target_type=target_type,
                target_id=target_id,
                detail={
                    "task": task,
                    "risk": risk,
                    "engine": engine,
                    "reason": reason,
                    "teacher_called": called,
                    "sampled": sampled,
                    "agree": agreed,
                    "local_label": local_pred.label if local_pred else None,
                    "local_confidence": local_pred.confidence if local_pred else None,
                    "local_model": local_pred.model if local_pred else None,
                    "local_prediction_id": _id(local_pred),
                    "teacher_label": teacher_res.label if teacher_res else None,
                    "teacher_model": teacher_res.model if teacher_res else None,
                    "teacher_prediction_id": _id(teacher_res),
                },
                created_at=datetime.now(UTC),
            )
        )
    except Exception:  # bookkeeping must never break the caller
        logger.exception("ai router: could not record task %s", task)
        agreed = _agrees(local_pred, teacher_res)

    answer: Prediction | TeacherResult | None = (
        local_pred if engine == "local" else teacher_res if engine == "teacher" else None
    )
    return RoutedResult(
        task=task,
        risk=risk,
        engine=engine,
        answer=answer,
        local=local_pred,
        teacher=teacher_res,
        agreed=agreed,
        reason=reason,
        teacher_called=called,
        sampled=sampled,
    )


async def record_comparison(
    session: AsyncSession,
    task: str,
    *,
    local: Prediction | None,
    teacher: TeacherResult | None,
    model: str | None = None,
    text: str | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
) -> bool | None:
    """The teacher answered for an item: store its label (ai_feedback "teacher_label")
    next to the local answer. Returns whether they agreed (None: nothing to compare).
    run_task() calls it; call it yourself for a teacher re-check done later (e.g. in a
    background job). With `model` + `text` and a label the model knows, the row is a
    silver training example of that model. Caller commits."""
    if teacher is None or teacher.label is None:
        return None
    agree = _agrees(local, teacher)
    detail: dict[str, Any] = {
        "task": task,
        "label": teacher.label,
        "provider": teacher.provider,
        "teacher_model": teacher.model,
        "local_label": local.label if local else None,
        "local_confidence": local.confidence if local else None,
        "local_model": local.model if local else None,
        "agree": agree,
    }
    if model and text and text.strip() and await _known_label(session, model, teacher.label):
        detail["model"] = model
        detail["text"] = text[:TEXT_CHARS]
    session.add(
        AiFeedback(
            id=uuid7(),
            signal=TEACHER_SIGNAL,
            target_type=target_type,
            target_id=target_id,
            detail=detail,
            created_at=datetime.now(UTC),
        )
    )
    return agree


def given[T](value: T) -> Callable[[], Awaitable[T]]:
    """An answer you already have, as a callable for run_task(), e.g. the local
    prediction computed earlier or the teacher's answer from a call made anyway:
    run_task(..., local=given(pred), teacher=given(TeacherResult.from_provider(...)))."""

    async def answer() -> T:
        return value

    return answer


async def record_local(
    session: AsyncSession,
    task: str,
    *,
    label: str,
    model: str,
    confidence: float = 1.0,
    explanation: list[str] | None = None,
    scores: dict[str, float] | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    text: str | None = None,
) -> RoutedResult:
    """A low-risk task the local side already answered (a similarity search, the label
    words list, the feed's learned interests...): logged and counted like any routed
    call, never waits for a teacher (interactive paths). Once per request."""
    return await run_task(
        session,
        task,
        local=given(
            Prediction(
                label=label,
                confidence=confidence,
                explanation=list(explanation or []),
                model=model,
                scores=dict(scores or {}),
            )
        ),
        target_type=target_type,
        target_id=target_id,
        text=text,
        sample=False,
    )


def reset() -> None:
    """Tests: forget cached agreement numbers."""
    _agreement_cache.clear()


# ---------- helpers ----------


async def _call[T](task: str, role: str, fn: Callable[[], Awaitable[T]]) -> T | None:
    try:
        return await fn()
    except Exception:
        logger.exception("ai router: the %s answer failed for task %s", role, task)
        return None


async def _sample(session: AsyncSession, forced: bool | None) -> bool:
    if forced is not None:
        return forced
    rate = float(await get_setting(session, "ai_teacher_sample_rate"))
    return _rng.random() < min(max(rate, 0.0), 1.0)


def _agrees(local: Prediction | None, teacher: TeacherResult | None) -> bool | None:
    if local is None or teacher is None or teacher.label is None:
        return None
    return local.label == teacher.label


def _id(item: Prediction | TeacherResult | None) -> str | None:
    return str(item.prediction_id) if item is not None and item.prediction_id else None


async def _known_label(session: AsyncSession, model: str, label: str) -> bool:
    """Only labels the internal model can learn become silver training examples."""
    try:
        from app.services.ai import training  # heavy (scikit-learn): only when needed

        if model not in training.SPECS:
            return False
        return label in await training.known_labels(session, model)
    except Exception:
        logger.exception("ai router: could not check the labels of %s", model)
        return False


async def _preview(session: AsyncSession, text: str | None) -> str | None:
    if not text:
        return None
    return preview(text, int(await get_setting(session, "ai_prediction_preview_chars")))


async def _log_local(
    session: AsyncSession,
    task: str,
    pred: Prediction,
    text: str | None,
    target: tuple[str | None, uuid.UUID | None],
) -> uuid.UUID:
    scores = getattr(pred, "scores", None) or {}
    row = AiPrediction(
        id=uuid7(),
        task=task[:32],
        source="internal",
        model=str(pred.model)[:64],
        target_type=target[0],
        target_id=target[1],
        output={
            "label": pred.label,
            "scores": dict(list(scores.items())[:3]),
            "explanation": list(getattr(pred, "explanation", None) or []),
            "input_preview": await _preview(session, text),
        },
        confidence=pred.confidence,
        latency_ms=getattr(pred, "latency_ms", None),
        created_at=datetime.now(UTC),
    )
    session.add(row)
    return row.id


async def _log_teacher(
    session: AsyncSession,
    task: str,
    res: TeacherResult,
    text: str | None,
    target: tuple[str | None, uuid.UUID | None],
) -> uuid.UUID:
    row = AiPrediction(
        id=uuid7(),
        task=task[:32],
        source="external",
        model=str(res.model)[:64],
        target_type=target[0],
        target_id=target[1],
        output={
            "label": res.label,
            "data": _jsonable(res.data),
            "provider": res.provider,
            "input_preview": await _preview(session, text),
        },
        confidence=res.confidence,
        latency_ms=res.latency_ms,
        created_at=datetime.now(UTC),
    )
    session.add(row)
    return row.id


def _jsonable(value: Any) -> Any:
    """The teacher's answer as JSON for the log (long answers clipped to text)."""
    if value is None:
        return None
    try:
        dumped = json.dumps(value, ensure_ascii=False)
    except (TypeError, ValueError):
        return str(value)[:DATA_CHARS]
    if len(dumped) <= DATA_CHARS:
        return value
    return value[:DATA_CHARS] if isinstance(value, str) else dumped[:DATA_CHARS]
