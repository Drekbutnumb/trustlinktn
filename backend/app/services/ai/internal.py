"""Internal models: the public API the rest of the system calls.

Local scikit-learn models trained on our own data (seed examples + moderators' labels),
CPU only, a few ms per call:

    classify_claim_type(session, text, direction=None, reporter_role=None)
        -> Prediction | None      label: an active claim_types.code
    detect_accusation(session, text)
        -> Prediction | None      label: "accusation" | "insult" | "neutral"
    help_intent(session, text)
        -> Prediction | None      label: an intent code (see HELP_INTENTS)
    similar(session, "claims" | "posts", text, limit=5, exclude_id=None, post_kind=None)
        -> list[SimilarItem]      TF-IDF cosine, best first
    normalize_derja(text) -> str  Derja / Arabizi / French canonical form
    predict(session, name, text, ...) -> Prediction | None   any of the three by name

Teacher / student (the external AI teaches the local models, see teacher.py):
    record_teacher(session, name, text, label, provider=..., local=pred)
        the external AI answered: its label becomes a silver training example
    trust_local(session, name, pred) -> bool
        quota saving: the local answer is good enough to skip the external AI

Rules:
- A prediction is a suggestion with the words that drove it (explanation), never a
  verdict about a person. Callers decide what to do with it (thresholds are theirs).
- None = no model available (not trained and training impossible, or AI disabled):
  callers fall back to rules / external providers. Model problems never raise.
- Every prediction is logged in ai_predictions (source "internal", model "name@vN")
  in the CALLER's transaction: commit your session. Pass target_type/target_id to link
  the log to a claim, post, comment or assistant message; log=False for dry runs.
- The first call trains a missing model from the seed files (a few seconds, once);
  afterwards models are loaded once per process and cached by version.
- similar() returns ids + scores of ALL matching items (claims of every status, visible
  posts): the caller filters by what the current user may see before showing anything.
"""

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
_LONG_NUMBER = re.compile(r"\+?\d(?:[\s.-]?\d){5,}")  # phone, card, account numbers


@dataclass
class Prediction:
    label: str
    confidence: float  # probability of `label` (0..1), calibrated
    explanation: list[str]  # the words / phrases of the text that pushed towards `label`
    model: str  # "claim_type@v3"
    scores: dict[str, float] = field(default_factory=dict)  # every candidate, best first
    latency_ms: int = 0
    prediction_id: uuid.UUID | None = None  # the ai_predictions row (when logged)

    def score(self, label: str) -> float:
        return self.scores.get(label, 0.0)

    @property
    def flagged(self) -> bool:
        """detect_accusation: the text accuses or insults someone (any label but neutral)."""
        return self.label not in ("neutral", "")

    def as_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["prediction_id"] = str(self.prediction_id) if self.prediction_id else None
        return d


@dataclass
class SimilarItem:
    id: uuid.UUID
    score: float  # cosine similarity 0..1
    title: str
    # posts: post_kind, price, currency, community_id, store_profile_id, created_at
    # claims: status, visibility, claim_type_code, direction, target_cluster_id, created_at
    meta: dict[str, Any] = field(default_factory=dict)


def normalize_derja(text: str) -> str:
    """Canonical form of a Derja / Arabizi / French text (current glossary)."""
    return _normalize(text)


def help_intents() -> dict[str, str]:
    """Intent code -> short description (the help_intent model's classes)."""
    from app.services.ai.training import seed_help_intents

    return seed_help_intents()


# ---------- the three classifiers ----------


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
    """Suggest a claim type for a free-form claim (title + what happened).

    direction (buyer_to_seller | seller_to_buyer | to_delivery) and reporter_role
    (buyer | store, delivery reports) keep only the types that fit, like the form."""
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
    """Does the text accuse or insult someone? label accusation | insult | neutral.

    Long texts are scored sentence by sentence: the most accusing sentence decides (one
    accusation in a long friendly post still counts). Use `pred.flagged` or
    `pred.score("accusation")` against your threshold."""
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
    """What the user is asking the assistant about (intent codes: help_intents())."""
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
    """Most similar claims (title + opening text) or visible posts (title + body).

    post_kind: only that kind of post (e.g. "store_post"). min_score: default setting
    ai_similar_min_score. Not logged (a retrieval step: log what you derive from it)."""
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
    except Exception:  # never break the caller (e.g. a post being created)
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
    """Any of the three models by name (claim_type | accusation | help_intent)."""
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


# ---------- the external AI as teacher ----------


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
    """The external AI answered `label` for this text (its answer is the one you use).
    Stores it as a silver training example next to the local model's answer (`local`
    if you have it, else computed and logged now). Returns whether the local model
    agreed (None: unknown label / no local model). Commit your session.

    accusation labels: accusation | insult | neutral; claim_type: an active type code;
    help_intent: an intent code (help_intents())."""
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
    except Exception:  # learning must never break the caller
        logger.exception("could not record the teacher's %s label", name)
        return None


async def trust_local(session: AsyncSession, name: str, local: Prediction | None) -> bool:
    """Quota saving: True when the local answer may be used without calling the
    external AI (the model's recent agreement with the teacher >= setting
    ai_teacher_trust_agreement over >= ai_teacher_trust_min_items items, and this
    prediction's confidence >= ai_teacher_trust_confidence). Otherwise ask the teacher."""
    from app.services.ai import teacher

    try:
        return await teacher.trust_local(session, name, local)
    except Exception:
        logger.exception("trust_local failed for %s", name)
        return False


# ---------- shared plumbing ----------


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
        # CPU work off the event loop (the first call per version also builds the
        # explainer over the whole n-gram vocabulary). The model is read-only.
        result = await asyncio.to_thread(
            model.predict, text, allowed=allowed, chunked=chunked, explain_terms=terms
        )
    except Exception:
        logger.exception("internal model %s failed", name)
        return None
    if result is None:  # nothing allowed / empty after normalization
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
        # the moment of the prediction, not the start of the caller's transaction
        created_at=datetime.now(UTC),
    )
    session.add(row)
    return row.id


def preview(text: str, chars: int) -> str:
    """Short input preview for the staff dashboard: long digit runs (phone numbers,
    card or account numbers) are masked before cutting (no half number left). Dates,
    times and amounts with their currency stay readable (numbers.py)."""
    flat = " ".join(text.split())
    parts, at = [], 0
    for m in _LONG_NUMBER.finditer(numbers.blanked(flat)):
        parts += [flat[at : m.start()], "•••"]
        at = m.end()
    return ("".join(parts) + flat[at:])[:chars]


def uuid7() -> uuid.UUID:
    """Time-ordered id (same shape as Postgres uuidv7()) so the caller gets the
    prediction id without a flush; increasing within the process (app.core.ids)."""
    return _uuid7()
