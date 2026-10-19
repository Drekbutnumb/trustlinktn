import asyncio
import logging
import re
import time
import uuid
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.ids import uuid7 as _uuid7
from app.models.ai import AiPrediction
from app.services.ai import numbers
from app.services.ai.derja import normalize_derja as _normalize
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

CLAIM_TYPE = "claim_type"
ACCUSATION = "accusation"
HELP_INTENT = "help_intent"
MODEL_NAMES = (CLAIM_TYPE, ACCUSATION, HELP_INTENT)
ACCUSATION_LABELS = ("accusation", "insult", "neutral")
_LONG_NUMBER = re.compile(r"\+?\d(?:[\s.-]?\d){5,}")


@dataclass
class Prediction:
    label: str
    confidence: float
    explanation: list[str]
    model: str
    scores: dict[str, float] = field(default_factory=dict)
    latency_ms: int = 0
    prediction_id: uuid.UUID | None = None

    def score(self, label: str) -> float:
        return self.scores.get(label, 0.0)

    @property
    def flagged(self) -> bool:
        return self.label not in ("neutral", "")

    def as_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["prediction_id"] = str(self.prediction_id) if self.prediction_id else None
        return d


@dataclass
class SimilarItem:
    id: uuid.UUID
    score: float
    title: str
    meta: dict[str, Any] = field(default_factory=dict)


def normalize_derja(text: str) -> str:
    return _normalize(text)


def help_intents() -> dict[str, str]:
    from app.services.ai.training import seed_help_intents

    return seed_help_intents()


async def classify_claim_type(
    session: AsyncSession,
    text: str,
    *,
    direction: str | None = None,
    reporter_role: str | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    log: bool = True,
) -> Prediction | None:
    from app.services.ai import registry

    allowed = await registry.claim_type_candidates(session, direction, reporter_role)
    return await _predict(
        session, CLAIM_TYPE, text, allowed=allowed, target=(target_type, target_id), log=log
    )


async def detect_accusation(
    session: AsyncSession,
    text: str,
    *,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    log: bool = True,
) -> Prediction | None:
    return await _predict(
        session, ACCUSATION, text, chunked=True, target=(target_type, target_id), log=log
    )


async def help_intent(
    session: AsyncSession,
    text: str,
    *,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    log: bool = True,
) -> Prediction | None:
    return await _predict(session, HELP_INTENT, text, target=(target_type, target_id), log=log)


async def similar(
    session: AsyncSession,
    kind: Literal["claims", "posts"],
    text: str,
    *,
    limit: int = 5,
    exclude_id: uuid.UUID | None = None,
    post_kind: str | None = None,
    min_score: float | None = None,
) -> list[SimilarItem]:
    if not get_settings().ai_enabled or not text.strip():
        return []
    from app.services.ai import similarity

    try:
        return await similarity.search(
            session,
            kind,
            text,
            limit=limit,
            exclude_id=exclude_id,
            post_kind=post_kind,
            min_score=min_score,
        )
    except Exception:
        logger.exception("similarity search failed")
        return []


async def predict(
    session: AsyncSession,
    name: str,
    text: str,
    *,
    direction: str | None = None,
    reporter_role: str | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    log: bool = True,
) -> Prediction | None:
    target = {"target_type": target_type, "target_id": target_id, "log": log}
    if name == CLAIM_TYPE:
        return await classify_claim_type(
            session, text, direction=direction, reporter_role=reporter_role, **target
        )
    if name == ACCUSATION:
        return await detect_accusation(session, text, **target)
    if name == HELP_INTENT:
        return await help_intent(session, text, **target)
    raise ValueError(f"unknown model: {name}")


async def record_teacher(
    session: AsyncSession,
    name: str,
    text: str,
    label: str,
    *,
    provider: str,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    local: Prediction | None = None,
) -> bool | None:
    from app.services.ai import teacher

    try:
        return await teacher.record(
            session,
            name,
            text,
            label,
            provider=provider,
            target_type=target_type,
            target_id=target_id,
            local=local,
        )
    except Exception:
        logger.exception("could not record the teacher's %s label", name)
        return None


async def trust_local(session: AsyncSession, name: str, local: Prediction | None) -> bool:
    from app.services.ai import teacher

    try:
        return await teacher.trust_local(session, name, local)
    except Exception:
        logger.exception("trust_local failed for %s", name)
        return False


async def _predict(
    session: AsyncSession,
    name: str,
    text: str,
    *,
    allowed: set[str] | None = None,
    chunked: bool = False,
    target: tuple[str | None, uuid.UUID | None] = (None, None),
    log: bool = True,
) -> Prediction | None:
    if not get_settings().ai_enabled or not text or not text.strip():
        return None
    from app.services.ai import registry

    started = time.perf_counter()
    try:
        model = await registry.active_or_bootstrap(session, name)
        if model is None:
            return None
        terms = int(await get_setting(session, "ai_explanation_terms"))
        result = await asyncio.to_thread(
            model.predict, text, allowed=allowed, chunked=chunked, explain_terms=terms
        )
    except Exception:
        logger.exception("internal model %s failed", name)
        return None
    if result is None:
        return None
    label, confidence, scores, explanation = result
    pred = Prediction(
        label=label,
        confidence=round(confidence, 4),
        explanation=explanation,
        model=model.tag,
        scores={k: round(v, 4) for k, v in scores.items()},
        latency_ms=int((time.perf_counter() - started) * 1000),
    )
    if log:
        pred.prediction_id = await _log(session, name, pred, text, target)
    return pred


async def _log(
    session: AsyncSession,
    task: str,
    pred: Prediction,
    text: str,
    target: tuple[str | None, uuid.UUID | None],
) -> uuid.UUID:
    chars = int(await get_setting(session, "ai_prediction_preview_chars"))
    top = dict(list(pred.scores.items())[:3])
    row = AiPrediction(
        id=uuid7(),
        task=task,
        source="internal",
        model=pred.model,
        target_type=target[0],
        target_id=target[1],
        output={
            "label": pred.label,
            "scores": top,
            "explanation": pred.explanation,
            "input_preview": preview(text, chars),
        },
        confidence=pred.confidence,
        latency_ms=pred.latency_ms,
        created_at=datetime.now(UTC),
    )
    session.add(row)
    return row.id


def preview(text: str, chars: int) -> str:
    flat = " ".join(text.split())
    parts, at = [], 0
    for m in _LONG_NUMBER.finditer(numbers.blanked(flat)):
        parts += [flat[at : m.start()], "•••"]
        at = m.end()
    return ("".join(parts) + flat[at:])[:chars]


def uuid7() -> uuid.UUID:
    return _uuid7()
