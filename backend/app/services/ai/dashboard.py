"""AI dashboard (staff): internal models, versions, retraining, the predictions log,
"teach the model" examples, the Derja glossary, provider and fast-track numbers.

Reading is for staff (moderators + admins); retraining and activating a version are
admin actions (audited). Everything here is about models and text, never about people.
"""

import asyncio
import base64
import binascii
import json
import logging
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import func, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.ai import AiFeedback, AiModel, AiPrediction, DerjaTerm
from app.models.claims import Claim, ClaimType
from app.models.users import User
from app.services.ai import derja, internal, registry, teacher, training
from app.services.ai.textmodel import TrainingError
from app.services.audit import audit
from app.services.settings import get_setting

logger = logging.getLogger(__name__)


class ModelNotFoundError(NotFoundError):
    code = "model_not_found"


class NotEnoughDataError(AppError):
    status_code = 422
    code = "not_enough_data"


def spec(name: str) -> training.ModelSpec:
    if name not in training.SPECS:
        raise ModelNotFoundError(f"unknown model: {name}")
    return training.SPECS[name]


# ---------- cursors (opaque: base64 of the sort values of the last item) ----------


def encode_cursor(*values: Any) -> str:
    raw = json.dumps(
        [v.isoformat() if isinstance(v, datetime) else str(v) for v in values]
    ).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str | None, size: int) -> list[str] | None:
    if not cursor:
        return None
    try:
        values = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
    except (ValueError, binascii.Error) as exc:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from exc
    if not isinstance(values, list) or len(values) != size:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor")
    return [str(v) for v in values]


def _time_id_cursor(cursor: str | None) -> tuple[datetime, uuid.UUID] | None:
    values = decode_cursor(cursor, 2)
    if values is None:
        return None
    try:
        return datetime.fromisoformat(values[0]), uuid.UUID(values[1])
    except ValueError as exc:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from exc


# ---------- models ----------


@dataclass
class ModelSummary:
    name: str
    title: str
    description: str
    active: AiModel | None
    latest: AiModel | None
    versions: int
    labels: list[tuple[str, str]]  # (code, description)
    real_labels: int  # gold: moderators' decisions, staff examples, helpful answers
    teacher_labels: int  # silver: the external AI's answers
    predictions_24h: int
    teacher: dict[str, Any] = field(default_factory=dict)  # agreement with the external AI
    gold: dict[str, Any] = field(default_factory=dict)  # accuracy on human decisions


STATS_DAYS = 30


async def label_descriptions(session: AsyncSession, name: str) -> list[tuple[str, str]]:
    if name == internal.CLAIM_TYPE:
        rows = (
            await session.execute(
                select(ClaimType.code, ClaimType.description)
                .where(ClaimType.active.is_(True))
                .order_by(ClaimType.code)
            )
        ).all()
        return [(c, d) for c, d in rows]
    described = training.seed_labels(name)
    known = await training.known_labels(session, name)
    return [(label, described.get(label, "")) for label in known]


async def _predictions_24h_by_task(session: AsyncSession) -> dict[str, int]:
    since = datetime.now(UTC) - timedelta(hours=24)
    rows = (
        await session.execute(
            select(AiPrediction.task, func.count())
            .where(AiPrediction.created_at >= since, AiPrediction.source == "internal")
            .group_by(AiPrediction.task)
        )
    ).all()
    return {t: n for t, n in rows}


async def models(session: AsyncSession) -> list[ModelSummary]:
    rows = (
        await session.scalars(select(AiModel).order_by(AiModel.name, AiModel.version.desc()))
    ).all()
    by_name: dict[str, list[AiModel]] = {}
    for r in rows:
        by_name.setdefault(r.name, []).append(r)
    counts = await _predictions_24h_by_task(session)
    window = int(await get_setting(session, "ai_teacher_window_days"))
    min_items = int(await get_setting(session, "ai_teacher_trust_min_items"))
    min_agreement = float(await get_setting(session, "ai_teacher_trust_agreement"))
    out = []
    for name, s in training.SPECS.items():
        versions = by_name.get(name, [])
        gold_n, silver_n = await training.count_labels(session, name)
        agreed = await teacher.agreement(session, name, STATS_DAYS)
        recent = await teacher.agreement(session, name, window)
        gold = await teacher.gold_accuracy(session, name, STATS_DAYS)
        out.append(
            ModelSummary(
                name=name,
                title=s.title,
                description=s.description,
                active=next((v for v in versions if v.active), None),
                latest=versions[0] if versions else None,
                versions=len(versions),
                labels=await label_descriptions(session, name),
                real_labels=gold_n,
                teacher_labels=silver_n,
                predictions_24h=counts.get(name, 0),
                teacher={
                    "items_30d": agreed.items,
                    "agreement_30d": agreed.rate,
                    "weekly": await teacher.weekly(session, name),
                    # the local answer is trusted to save external calls (when confident)
                    "local_trusted": recent.items >= min_items
                    and (recent.rate or 0.0) >= min_agreement,
                },
                gold={"items_30d": gold.items, "accuracy_30d": gold.rate},
            )
        )
    return out


async def model(session: AsyncSession, name: str) -> ModelSummary:
    spec(name)
    return next(m for m in await models(session) if m.name == name)


async def versions(session: AsyncSession, name: str) -> list[AiModel]:
    spec(name)
    return await registry.versions(session, name)


async def retrain(session: AsyncSession, admin: User, name: str) -> training.TrainResult:
    spec(name)
    try:
        result = await training.train_model(session, name, trained_by=admin.id, notes="dashboard")
    except TrainingError as exc:
        raise NotEnoughDataError(str(exc)) from exc
    row = result.row
    audit(
        session,
        admin.id,
        "ai_model.retrain",
        "ai_model",
        row.id if row else name,
        {"name": name, "version": row.version if row else None, "activated": result.activated},
    )
    return result


async def activate(session: AsyncSession, admin: User, name: str, version: int) -> AiModel:
    """Make this version the active one (a newer one, or a rollback)."""
    spec(name)
    before = await registry.active_row(session, name)
    row = await registry.activate(session, name, version)
    audit(
        session,
        admin.id,
        "ai_model.activate",
        "ai_model",
        row.id,
        {"name": name, "version": version, "previous": before.version if before else None},
    )
    return row


@dataclass
class TryResult:
    prediction: internal.Prediction | None
    normalized: str
    version: int | None


async def try_model(
    session: AsyncSession,
    name: str,
    text: str,
    *,
    version: int | None = None,
    direction: str | None = None,
    reporter_role: str | None = None,
) -> TryResult:
    """Playground: run a model on a text. The active version is logged like any
    prediction (target_type "playground"); a given (inactive) version is a dry run."""
    spec(name)
    if version is not None:
        row = await session.scalar(
            select(AiModel).where(AiModel.name == name, AiModel.version == version)
        )
        if row is None:
            raise NotFoundError("model version not found", code="model_version_not_found")
        loaded = await registry.load(row)
        allowed = (
            await registry.claim_type_candidates(session, direction, reporter_role)
            if name == internal.CLAIM_TYPE
            else None
        )
        terms = int(await get_setting(session, "ai_explanation_terms"))
        # CPU work off the event loop (the first call per version builds the explainer)
        result = await asyncio.to_thread(
            loaded.predict,
            text,
            allowed=allowed,
            chunked=name == internal.ACCUSATION,
            explain_terms=terms,
        )
        pred = None
        if result is not None:
            label, confidence, scores, explanation = result
            pred = internal.Prediction(
                label=label,
                confidence=round(confidence, 4),
                explanation=explanation,
                model=loaded.tag,
                scores={k: round(v, 4) for k, v in scores.items()},
            )
        return TryResult(pred, loaded.normalize(text), loaded.version)

    target = {"target_type": "playground"}
    if name == internal.CLAIM_TYPE:
        pred = await internal.classify_claim_type(
            session, text, direction=direction, reporter_role=reporter_role, **target
        )
    elif name == internal.ACCUSATION:
        pred = await internal.detect_accusation(session, text, **target)
    else:
        pred = await internal.help_intent(session, text, **target)
    loaded = await registry.active_model(session, name)
    normalized = loaded.normalize(text) if loaded else derja.normalize_derja(text)
    return TryResult(pred, normalized, loaded.version if loaded else None)


# ---------- teach: staff examples ----------


async def add_example(
    session: AsyncSession, staff: User, name: str, text: str, label: str
) -> AiFeedback:
    spec(name)
    text = " ".join(text.split())
    if label not in await training.known_labels(session, name):
        raise ValidationFailedError(f"unknown label for {name}: {label}", code="invalid_label")
    if not derja.normalize_derja(text):
        raise ValidationFailedError("the text has no words", code="invalid_text")
    row = AiFeedback(
        user_id=staff.id,
        signal=training.EXAMPLE_SIGNAL,
        target_type="ai_model",
        detail={"model": name, "text": text, "label": label},
    )
    session.add(row)
    await session.flush()
    audit(session, staff.id, "ai_model.example", "ai_model", name, {"label": label})
    return row


async def list_examples(
    session: AsyncSession, name: str, cursor: str | None, limit: int
) -> tuple[list[AiFeedback], str | None]:
    spec(name)
    q = select(AiFeedback).where(
        AiFeedback.signal == training.EXAMPLE_SIGNAL,
        AiFeedback.detail["model"].astext == name,
    )
    after = _time_id_cursor(cursor)
    if after is not None:
        q = q.where(tuple_(AiFeedback.created_at, AiFeedback.id) < after)
    rows = list(
        (
            await session.scalars(
                q.order_by(AiFeedback.created_at.desc(), AiFeedback.id.desc()).limit(limit + 1)
            )
        ).all()
    )
    return _page(rows, limit)


def _page(rows: list, limit: int) -> tuple[list, str | None]:
    if len(rows) <= limit:
        return rows, None
    rows = rows[:limit]
    return rows, encode_cursor(rows[-1].created_at, rows[-1].id)


# ---------- predictions log ----------


async def list_predictions(
    session: AsyncSession,
    *,
    task: str | None,
    source: str | None,
    target_type: str | None,
    target_id: uuid.UUID | None,
    cursor: str | None,
    limit: int,
) -> tuple[list[AiPrediction], str | None]:
    q = select(AiPrediction)
    if task:
        q = q.where(AiPrediction.task == task)
    if source:
        q = q.where(AiPrediction.source == source)
    if target_type:
        q = q.where(AiPrediction.target_type == target_type)
    if target_id:
        q = q.where(AiPrediction.target_id == target_id)
    after = _time_id_cursor(cursor)
    if after is not None:
        q = q.where(tuple_(AiPrediction.created_at, AiPrediction.id) < after)
    rows = list(
        (
            await session.scalars(
                q.order_by(AiPrediction.created_at.desc(), AiPrediction.id.desc()).limit(limit + 1)
            )
        ).all()
    )
    return _page(rows, limit)


# ---------- glossary ----------


async def list_glossary(
    session: AsyncSession,
    *,
    q: str | None,
    category: str | None,
    active: bool | None,
    cursor: str | None,
    limit: int,
) -> tuple[list[DerjaTerm], str | None]:
    """Alphabetical by term. The starter glossary is copied into the table the first
    time a model is trained (or the first time this list is opened)."""
    await derja.seed_table_if_empty(session)
    stmt = select(DerjaTerm)
    if q:
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            or_(
                DerjaTerm.term.ilike(like),
                DerjaTerm.normalized.ilike(like),
                DerjaTerm.meaning.ilike(like),
            )
        )
    if category:
        stmt = stmt.where(DerjaTerm.category == category)
    if active is not None:
        stmt = stmt.where(DerjaTerm.active.is_(active))
    after = decode_cursor(cursor, 1)
    if after is not None:
        stmt = stmt.where(DerjaTerm.term > after[0])
    rows = list((await session.scalars(stmt.order_by(DerjaTerm.term).limit(limit + 1))).all())
    if len(rows) <= limit:
        return rows, None
    rows = rows[:limit]
    return rows, encode_cursor(rows[-1].term)


async def upsert_term(
    session: AsyncSession,
    staff: User,
    *,
    term: str,
    normalized: str,
    meaning: str | None,
    category: str | None,
    active: bool,
) -> DerjaTerm:
    """Add a term, or confirm / correct / deactivate an existing one. Applies to the
    models from their next training (a running model keeps its glossary)."""
    term = " ".join(term.casefold().split())
    canonical = "".join(derja.tokens(normalized))
    if not derja.tokens(term) or not canonical:
        raise ValidationFailedError("term and normalized form need letters", code="invalid_term")
    await derja.seed_table_if_empty(session)
    row = await session.get(DerjaTerm, term)
    created = row is None
    if row is None:
        row = DerjaTerm(term=term, added_by=staff.id)
        session.add(row)
    row.normalized = canonical
    row.meaning = meaning
    row.category = category
    row.active = active
    await session.flush()
    derja.invalidate_glossary()
    audit(
        session,
        staff.id,
        "derja_term.add" if created else "derja_term.update",
        "derja_term",
        term,
        {"normalized": canonical, "active": active},
    )
    return row


# ---------- overview ----------


@dataclass
class Overview:
    ai_enabled: bool
    providers: Any  # a1's provider.status() (AiStatus) or None
    models: list[ModelSummary]
    predictions_24h: list[dict[str, Any]]
    fast_track: dict[str, Any]
    glossary: dict[str, Any]
    feedback_7d: list[dict[str, Any]] = field(default_factory=list)


async def _providers(session: AsyncSession, redis: Redis | None) -> Any:
    try:
        from app.services.ai import provider

        return await provider.status(session, redis)
    except Exception:  # the dashboard shows the rest without provider numbers
        logger.exception("provider status unavailable")
        return None


async def _fast_track(session: AsyncSession) -> dict[str, Any]:
    ft = Claim.fast_tracked_at.is_not(None)
    removed = Claim.status == "removed_by_moderation"
    week = datetime.now(UTC) - timedelta(days=7)
    row = (
        await session.execute(
            select(
                func.count().filter(Claim.ai_confidence.is_not(None)),
                func.count().filter(ft),
                func.count().filter(ft, Claim.reviewed_by.is_(None), ~removed),
                func.count().filter(ft, Claim.reviewed_by.is_not(None), ~removed),
                func.count().filter(ft, removed),
                func.count().filter(Claim.fast_tracked_at >= week),
                func.avg(Claim.ai_confidence),
            )
        )
    ).one()
    try:
        threshold = float(await get_setting(session, "ai_fast_track_threshold"))
    except KeyError:
        threshold = None
    return {
        "analyzed": row[0],
        "fast_tracked": row[1],
        "awaiting_final_review": row[2],
        "confirmed": row[3],
        "pulled_back": row[4],
        "fast_tracked_7d": row[5],
        "avg_confidence": round(float(row[6]), 3) if row[6] is not None else None,
        "threshold": threshold,
    }


async def overview(session: AsyncSession, redis: Redis | None) -> Overview:
    since = datetime.now(UTC) - timedelta(hours=24)
    preds = (
        await session.execute(
            select(
                AiPrediction.task,
                AiPrediction.source,
                func.count(),
                func.avg(AiPrediction.confidence),
                func.avg(AiPrediction.latency_ms),
            )
            .where(AiPrediction.created_at >= since)
            .group_by(AiPrediction.task, AiPrediction.source)
            .order_by(func.count().desc())
        )
    ).all()
    terms = (
        await session.execute(
            select(DerjaTerm.category, DerjaTerm.active, func.count()).group_by(
                DerjaTerm.category, DerjaTerm.active
            )
        )
    ).all()
    by_category: dict[str, int] = {}
    for cat, is_active, n in terms:
        if is_active:
            by_category[cat or "other"] = by_category.get(cat or "other", 0) + n
    feedback = (
        await session.execute(
            select(AiFeedback.signal, func.count())
            .where(AiFeedback.created_at >= datetime.now(UTC) - timedelta(days=7))
            .group_by(AiFeedback.signal)
            .order_by(func.count().desc())
        )
    ).all()
    from app.core.config import get_settings

    return Overview(
        ai_enabled=get_settings().ai_enabled,
        providers=await _providers(session, redis),
        models=await models(session),
        predictions_24h=[
            {
                "task": t,
                "source": s,
                "count": n,
                "avg_confidence": round(float(c), 3) if c is not None else None,
                "avg_latency_ms": round(float(ms), 1) if ms is not None else None,
            }
            for t, s, n, c, ms in preds
        ],
        fast_track=await _fast_track(session),
        glossary={
            "terms": sum(n for _, _, n in terms),
            "active": sum(n for _, a, n in terms if a),
            "suggested": sum(n for _, a, n in terms if not a),
            "by_category": by_category,
            "seed_terms": len(derja.seed_rows()),
        },
        feedback_7d=[{"signal": s, "count": n} for s, n in feedback],
    )
