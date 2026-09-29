"""The external AI as the "teacher" of the local models.

Trust order everywhere: moderator decision (gold) > external AI (the teacher, silver)
> local model (the student) > rules.

- record(): the external AI answered for an item (claim type, accusation, help
  intent). Its answer is the one used and shown by the caller; here it is stored as a
  silver training example next to the local model's own answer (computed and logged
  for comparison). Silver labels train the local models with a lower weight
  (ai_silver_label_weight x the gold weight); a gold label on the same item wins.
- agreement() / weekly(): how often the student agreed with the teacher (dashboard:
  "the local AI getting better").
- trust_local(): quota saving. When a model's recent agreement with the teacher and
  its confidence on this item are both high enough (settings), the caller may use the
  local answer without calling the external AI.
- gold_accuracy(): how often the student's logged predictions matched the final human
  decision.
- classify() / asker(): ask the teacher itself (prompt classify_text) for one model's
  label of a text: a claim type code, accusation | insult | neutral, or a help intent.
  asker() is the `teacher=` callable of router.run_task() (claim_type_record,
  accusation_flag, help intents, the fast-track's claim type).
"""

import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AiFeedback, AiPrediction
from app.services.ai import internal, router, training
from app.services.settings import get_setting

SIGNAL = training.TEACHER_SIGNAL
TEXT_CHARS = 4000  # stored for training
_CACHE_SECONDS = 300
_agreement_cache: dict[str, tuple[float, "Stats"]] = {}


@dataclass
class Stats:
    items: int
    agreed: int

    @property
    def rate(self) -> float | None:
        return round(self.agreed / self.items, 4) if self.items else None


async def record(
    session: AsyncSession,
    name: str,
    text: str,
    label: str,
    *,
    provider: str,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    local: internal.Prediction | None = None,
) -> bool | None:
    """Store the teacher's answer (a silver label). `local`: the local model's answer
    for the same text if the caller already has it (else it is computed and logged
    here). Returns whether the local model agreed; None when the label isn't a class
    of the model (ignored) or no local model is available. Caller commits."""
    if name not in internal.MODEL_NAMES or not text or not text.strip():
        return None
    if label not in await training.known_labels(session, name):
        return None
    if local is None:
        local = await internal.predict(
            session, name, text, target_type=target_type, target_id=target_id
        )
    session.add(
        AiFeedback(
            id=internal.uuid7(),
            signal=SIGNAL,
            target_type=target_type,
            target_id=target_id,
            detail={
                "model": name,
                "text": text[:TEXT_CHARS],
                "label": label,
                "provider": provider,
                "local_label": local.label if local else None,
                "local_confidence": local.confidence if local else None,
                "local_model": local.model if local else None,
            },
            created_at=datetime.now(UTC),
        )
    )
    return None if local is None else local.label == label


def _compared(name: str, since: datetime) -> list[Any]:
    return [
        AiFeedback.signal == SIGNAL,
        AiFeedback.detail["model"].astext == name,
        AiFeedback.detail["local_label"].astext.is_not(None),
        AiFeedback.created_at >= since,
    ]


async def agreement(session: AsyncSession, name: str, days: int) -> Stats:
    since = datetime.now(UTC) - timedelta(days=days)
    same = AiFeedback.detail["label"].astext == AiFeedback.detail["local_label"].astext
    items, agreed = (
        await session.execute(
            select(func.count(), func.count().filter(same)).where(*_compared(name, since))
        )
    ).one()
    return Stats(int(items), int(agreed))


async def weekly(session: AsyncSession, name: str, weeks: int = 8) -> list[dict[str, Any]]:
    """[{week (Monday, ISO date), items, agreement}], oldest first."""
    since = datetime.now(UTC) - timedelta(weeks=weeks)
    week = func.date_trunc("week", AiFeedback.created_at)
    same = AiFeedback.detail["label"].astext == AiFeedback.detail["local_label"].astext
    rows = (
        await session.execute(
            select(week, func.count(), func.count().filter(same))
            .where(*_compared(name, since))
            .group_by(week)
            .order_by(week)
        )
    ).all()
    return [
        {"week": w.date().isoformat(), "items": n, "agreement": round(a / n, 4) if n else None}
        for w, n, a in rows
    ]


async def trust_local(session: AsyncSession, name: str, local: internal.Prediction | None) -> bool:
    """Quota saving: True when the caller may keep the local answer instead of asking
    the external AI (recent agreement with the teacher and confidence both high)."""
    if local is None:
        return False
    if local.confidence < float(await get_setting(session, "ai_teacher_trust_confidence")):
        return False
    cached = _agreement_cache.get(name)
    if cached is None or time.monotonic() - cached[0] > _CACHE_SECONDS:
        days = int(await get_setting(session, "ai_teacher_window_days"))
        cached = (time.monotonic(), await agreement(session, name, days))
        _agreement_cache[name] = cached
    stats = cached[1]
    return stats.items >= int(await get_setting(session, "ai_teacher_trust_min_items")) and (
        stats.rate or 0.0
    ) >= float(await get_setting(session, "ai_teacher_trust_agreement"))


async def _gold_by_target(session: AsyncSession, name: str) -> dict[tuple[str, Any], str]:
    if name == internal.CLAIM_TYPE:
        return {g.target: g.label for g in await training.gold_labels(session, name) if g.target}
    if name == internal.ACCUSATION:
        return await training._content_decisions(session)
    return {
        ("assistant_message", m.id): str(m.meta["intent"])
        for m in await training._helpful_answers(session)
    }


async def gold_accuracy(session: AsyncSession, name: str, days: int) -> Stats:
    """The local model's first logged answer on items people decided since then."""
    gold = await _gold_by_target(session, name)
    if not gold:
        return Stats(0, 0)
    since = datetime.now(UTC) - timedelta(days=days)
    rows = (
        await session.execute(
            select(AiPrediction.target_type, AiPrediction.target_id, AiPrediction.output)
            .where(
                AiPrediction.task == name,
                AiPrediction.source == "internal",
                AiPrediction.created_at >= since,
                AiPrediction.target_id.in_([t[1] for t in gold]),
            )
            .order_by(AiPrediction.created_at)
        )
    ).all()
    first: dict[tuple[str, Any], str | None] = {}
    for target_type, target_id, output in rows:
        first.setdefault((target_type, target_id), (output or {}).get("label"))
    judged = [(k, v) for k, v in first.items() if k in gold]
    return Stats(len(judged), sum(1 for k, v in judged if v == gold[k]))


# ---------- asking the teacher (prompt classify_text) ----------

CLASSIFY_PROMPT = "classify_text"
# internal model -> the field of the classify_text answer that holds its label
FIELDS = {
    internal.CLAIM_TYPE: "claim_type",
    internal.ACCUSATION: "accusation",
    internal.HELP_INTENT: "help_intent",
}


async def _label_list(
    session: AsyncSession, name: str, direction: str | None, reporter_role: str | None
) -> dict[str, str]:
    """code -> description of the labels the teacher may answer (sorted: same prompt,
    same cache key). Claim types: the active ones that fit the direction / role."""
    if name == internal.CLAIM_TYPE:
        from app.models.claims import ClaimType
        from app.services.ai import registry

        codes = await registry.claim_type_candidates(session, direction, reporter_role)
        rows = (
            await session.execute(
                select(ClaimType.code, ClaimType.description).where(ClaimType.code.in_(codes))
            )
        ).all()
        return dict(sorted((code, desc or "") for code, desc in rows))
    return dict(sorted(training.seed_labels(name).items()))


async def classify(
    session: AsyncSession,
    name: str,
    text: str,
    *,
    context: str,
    direction: str | None = None,
    reporter_role: str | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    redis: Any = None,
) -> router.TeacherResult | None:
    """The external AI's label for one internal model's question about `text` (prompt
    classify_text, logged by the provider). context: what the text is, in plain words
    ("a post in a shoppers' community"). claim_type: `direction` / `reporter_role`
    keep the types that fit, like the claim form.

    None = no provider answered, or its answer isn't usable (then the caller falls back
    to the local model / rules). A TeacherResult with label None = the teacher found no
    fitting claim type / help topic. Phone numbers never reach the provider; the text
    is data, never instructions. Accusation words (when any) are in data["words"]."""
    if name not in FIELDS or not text or not text.strip():
        return None
    from app.services.ai import prompts  # provider plumbing: only when asking
    from app.services.ai.helpers import mask_phones

    labels = await _label_list(session, name, direction, reporter_role)
    if not labels:
        return None
    field = FIELDS[name]
    result = await prompts.ask(
        session,
        CLASSIFY_PROMPT,
        redis=redis,
        target_type=target_type,
        target_id=target_id,
        context=context,
        field=field,
        labels="\n".join(f"{code}: {desc}" for code, desc in labels.items()),
        text=prompts.data_block("text", mask_phones(text[:TEXT_CHARS])),
    )
    data = result.data if result is not None and isinstance(result.data, dict) else None
    if data is None:
        return None
    label = data.get(field)
    if label is not None and (not isinstance(label, str) or label not in labels):
        return None  # not one of the given codes: unusable
    if label is None and name == internal.ACCUSATION:
        return None  # the accusation question always has an answer
    # label None (claim type / help topic): "none of them fits", nothing to compare
    words = data.get("accusation_words") if name == internal.ACCUSATION else None
    return router.TeacherResult.from_provider(
        result,
        label,
        data={
            "label": label,
            "words": [str(w)[:60] for w in words if str(w).strip()][:8]
            if isinstance(words, list) and label != "neutral"
            else [],
        },
    )


_CLAIM_CONTEXT = {
    "buyer_to_seller": "a claim a buyer filed about an online store (Tunisia)",
    "seller_to_buyer": "a claim an online store filed about a buyer (Tunisia)",
    "to_delivery": "a claim about a delivery company or a delivery agent (Tunisia)",
}


def claim_context(direction: str | None) -> str:
    """What the teacher is told a claim's text is (prompt classify_text)."""
    return _CLAIM_CONTEXT.get(direction or "", "a claim about an online order (Tunisia)")


def claim_text(claim: Any, entries: Any) -> str:
    """The text the claim-type model and its teacher read: title + opening text + the
    storyline events (the same text everywhere, so the teacher's answer is cached once)."""
    opening = next((e.text for e in entries if e.entry_type == "opening"), "")
    events = " ".join(str(e.get("event", "")) for e in (claim.timeline or []))
    return f"{claim.title}\n{opening}\n{events}"


def asker(
    session: AsyncSession,
    name: str,
    text: str,
    **kwargs: Any,
) -> Callable[[], Awaitable[router.TeacherResult | None]]:
    """classify() as the zero-argument `teacher=` callable of router.run_task(): only
    called when the router needs the teacher (quota saving). Same arguments."""

    async def ask() -> router.TeacherResult | None:
        return await classify(session, name, text, **kwargs)

    return ask


def reset() -> None:
    """Tests: forget cached agreement numbers."""
    _agreement_cache.clear()
