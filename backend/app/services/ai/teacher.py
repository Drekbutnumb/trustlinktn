import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AiFeedback, AiPrediction
from app.services.ai import injection, internal, router, training
from app.services.settings import get_setting

SIGNAL = training.TEACHER_SIGNAL
TEXT_CHARS = 4000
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
    if name not in internal.MODEL_NAMES or not text or not text.strip():
        return None
    if injection.tainted(text):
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


CLASSIFY_PROMPT = "classify_text"
FIELDS = {
    internal.CLAIM_TYPE: "claim_type",
    internal.ACCUSATION: "accusation",
    internal.HELP_INTENT: "help_intent",
}


async def _label_list(
    session: AsyncSession, name: str, direction: str | None, reporter_role: str | None
) -> dict[str, str]:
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
    if name not in FIELDS or not text or not text.strip():
        return None
    from app.services.ai import prompts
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
        return None
    if label is None and name == internal.ACCUSATION:
        return None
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
    return _CLAIM_CONTEXT.get(direction or "", "a claim about an online order (Tunisia)")


def claim_text(claim: Any, entries: Any) -> str:
    opening = next((e.text for e in entries if e.entry_type == "opening"), "")
    events = " ".join(str(e.get("event", "")) for e in (claim.timeline or []))
    return f"{claim.title}\n{opening}\n{events}"


def asker(
    session: AsyncSession,
    name: str,
    text: str,
    **kwargs: Any,
) -> Callable[[], Awaitable[router.TeacherResult | None]]:

    async def ask() -> router.TeacherResult | None:
        return await classify(session, name, text, **kwargs)

    return ask


def reset() -> None:
    _agreement_cache.clear()
