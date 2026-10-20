import asyncio
import json
import logging
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from functools import lru_cache
from hashlib import sha256
from typing import Any

from sqlalchemy import and_, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AiFeedback, AiModel, AssistantMessage
from app.models.claims import Claim, ClaimEntry, ClaimType
from app.models.community import Comment, ContentReport, Post
from app.services.ai import derja, injection, registry
from app.services.ai.internal import ACCUSATION, ACCUSATION_LABELS, CLAIM_TYPE, HELP_INTENT
from app.services.ai.textmodel import ALGO, LoadedModel, Sample, dump_artifact, train
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

EXAMPLE_SIGNAL = "training_example"
TEACHER_SIGNAL = "teacher_label"
REAL_LIMIT = 20_000


@dataclass(frozen=True)
class ModelSpec:
    name: str
    title: str
    description: str
    seed_file: str


SPECS: dict[str, ModelSpec] = {
    CLAIM_TYPE: ModelSpec(
        CLAIM_TYPE,
        "Claim type",
        "Suggests the type of a free-form claim from its title and story (moderators "
        "confirm). Learns from moderators' classifications.",
        "claim_types.json",
    ),
    ACCUSATION: ModelSpec(
        ACCUSATION,
        "Accusation & insult detector",
        "Spots labels, accusations and insults in community posts and claims so people "
        "describe facts instead. Learns from moderators' content decisions.",
        "accusation.json",
    ),
    HELP_INTENT: ModelSpec(
        HELP_INTENT,
        "Help intent",
        "Understands what a user asks the assistant (check a store, file a claim...). "
        "Learns from answers users marked helpful.",
        "help_intents.json",
    ),
}


@dataclass
class TrainResult:
    row: AiModel | None
    activated: bool
    reason: str
    skipped: bool = False
    code: str | None = None
    params: dict[str, Any] = field(default_factory=dict)


TRAIN_EVENTS = {
    "first_use": "first use",
    "nightly": "nightly",
    "dashboard": "dashboard",
    "command_line": "command line",
}
NOTE_CODES = ("first_version", "activated", "kept_inactive", "no_new_data", "already_active")
NOTE_KEY = "note"
_NOTE_TEXT = re.compile(
    r"^(?:(?P<event>[^:]+): )?(?P<what>first version|activated|kept inactive)"
    r"(?:: macro-F1 (?P<new>[\d.]+) (?:vs|<) (?P<old>[\d.]+) \(v(?P<version>\d+)\))?$"
)


def event_code(event: str | None) -> str | None:
    words = " ".join((event or "").split()).casefold()
    if not words:
        return None
    for code, english in TRAIN_EVENTS.items():
        if words in (code, english):
            return code
    return re.sub(r"[^a-z0-9]+", "_", words).strip("_")[:32] or None


def note_text(code: str, params: dict[str, Any]) -> str:
    new, old = params.get("macro_f1"), params.get("compared_macro_f1")
    version = params.get("compared_version")
    if code == "activated":
        return f"activated: macro-F1 {new:.2f} vs {old:.2f} (v{version})"
    if code == "kept_inactive":
        return f"kept inactive: macro-F1 {new:.2f} < {old:.2f} (v{version})"
    return {
        "first_version": "first version",
        "no_new_data": "no new data since the active version",
        "already_active": "already active",
    }.get(code, code.replace("_", " "))


def note_of(row: AiModel) -> tuple[str | None, dict[str, Any]]:
    metrics = row.metrics or {}
    stored = metrics.get(NOTE_KEY)
    if isinstance(stored, dict) and isinstance(stored.get("code"), str):
        params = stored.get("params")
        return stored["code"], dict(params) if isinstance(params, dict) else {}
    m = _NOTE_TEXT.match((row.notes or "").strip())
    if m is None:
        return None, {}
    params: dict[str, Any] = {}
    if m["event"] and (event := event_code(m["event"])):
        params["event"] = event
    if m["new"] is not None:
        compared = metrics.get("compared_with")
        compared = compared if isinstance(compared, dict) else {}
        params.update(
            macro_f1=metrics.get("macro_f1", float(m["new"])),
            compared_macro_f1=compared.get("macro_f1", float(m["old"])),
            compared_version=int(m["version"]),
        )
    return m["what"].replace(" ", "_"), params


@lru_cache
def _seed(name: str) -> dict[str, dict[str, Any]]:
    path = derja.DATA_DIR / SPECS[name].seed_file
    return json.loads(path.read_text(encoding="utf-8"))["labels"]


def seed_labels(name: str) -> dict[str, str]:
    return {label: v.get("description", "") for label, v in _seed(name).items()}


def seed_help_intents() -> dict[str, str]:
    return seed_labels(HELP_INTENT)


def seed_samples(name: str) -> list[Sample]:
    return [
        Sample(text=t, label=label, source="seed")
        for label, v in _seed(name).items()
        for t in v["examples"]
    ]


async def known_labels(session: AsyncSession, name: str) -> list[str]:
    if name == CLAIM_TYPE:
        return sorted(
            (await session.scalars(select(ClaimType.code).where(ClaimType.active.is_(True)))).all()
        )
    if name == ACCUSATION:
        return list(ACCUSATION_LABELS)
    return sorted(seed_labels(name))


@dataclass(frozen=True)
class Label:
    text: str
    label: str
    kind: str
    target: tuple[str, Any] | None = None


def without_injected(labels: list[Label]) -> list[Label]:
    return [lab for lab in labels if lab.kind != "silver" or not injection.tainted(lab.text)]


async def _staff_examples(session: AsyncSession, name: str) -> list[Label]:
    rows = (
        await session.scalars(
            select(AiFeedback.detail)
            .where(
                AiFeedback.signal == EXAMPLE_SIGNAL,
                AiFeedback.detail["model"].astext == name,
            )
            .order_by(AiFeedback.created_at.desc())
            .limit(REAL_LIMIT)
        )
    ).all()
    return [
        Label(d["text"], d["label"], "gold") for d in rows if d and d.get("text") and d.get("label")
    ]


async def _teacher_labels(session: AsyncSession, name: str) -> list[Label]:
    rows = (
        await session.execute(
            select(AiFeedback.target_type, AiFeedback.target_id, AiFeedback.detail)
            .where(
                AiFeedback.signal == TEACHER_SIGNAL,
                AiFeedback.detail["model"].astext == name,
            )
            .order_by(AiFeedback.created_at.desc())
            .limit(REAL_LIMIT)
        )
    ).all()
    return without_injected(
        [
            Label(
                d["text"],
                d["label"],
                "silver",
                (target_type, target_id) if target_type and target_id else None,
            )
            for target_type, target_id, d in rows
            if d and d.get("text") and d.get("label")
        ]
    )


async def _claim_labels(session: AsyncSession) -> list[Label]:
    confirmed = (Claim.classified_by == "moderator") | (
        Claim.classified_by.in_(("user", "ai"))
        & Claim.reviewed_by.is_not(None)
        & (Claim.status != "removed_by_moderation")
    )
    rows = (
        await session.execute(
            select(Claim.id, Claim.claim_type_code, Claim.title, ClaimEntry.text)
            .join(
                ClaimEntry,
                and_(ClaimEntry.claim_id == Claim.id, ClaimEntry.entry_type == "opening"),
            )
            .where(Claim.claim_type_code.is_not(None), confirmed)
            .order_by(Claim.created_at.desc())
            .limit(REAL_LIMIT)
        )
    ).all()
    return [
        Label(f"{title}\n{body}", code, "gold", ("claim", cid)) for cid, code, title, body in rows
    ]


async def _content_decisions(session: AsyncSession) -> dict[tuple[str, Any], str]:
    reports = (
        await session.execute(
            select(
                ContentReport.target_type,
                ContentReport.target_id,
                ContentReport.status,
                ContentReport.reason_code,
            )
            .where(
                ContentReport.status.in_(("actioned", "dismissed")),
                ContentReport.reason_code.in_(("accusation", "offensive")),
            )
            .order_by(ContentReport.created_at.desc())
            .limit(REAL_LIMIT)
        )
    ).all()
    label_of: dict[tuple[str, Any], str] = {}
    rank = {"accusation": 3, "insult": 2, "neutral": 1}
    for target_type, target_id, status, reason in reports:
        label = (
            "neutral"
            if status == "dismissed"
            else ("accusation" if reason == "accusation" else "insult")
        )
        key = (target_type, target_id)
        if rank[label] > rank.get(label_of.get(key, ""), 0):
            label_of[key] = label
    return label_of


async def _content_labels(session: AsyncSession) -> list[Label]:
    label_of = await _content_decisions(session)
    post_ids = [i for t, i in label_of if t == "post"]
    comment_ids = [i for t, i in label_of if t == "comment"]
    texts: dict[tuple[str, Any], str] = {}
    if post_ids:
        stmt = select(Post.id, Post.title, Post.body).where(Post.id.in_(post_ids))
        for pid, title, body in (await session.execute(stmt)).all():
            texts[("post", pid)] = f"{title}\n{body}"
    if comment_ids:
        stmt = select(Comment.id, Comment.body).where(Comment.id.in_(comment_ids))
        for cid, body in (await session.execute(stmt)).all():
            texts[("comment", cid)] = body
    return [Label(texts[k], label, "gold", k) for k, label in label_of.items() if k in texts]


def _as_bool(value: Any) -> bool | None:
    if isinstance(value, bool):
        return value
    if isinstance(value, str) and value.lower() in ("true", "false"):
        return value.lower() == "true"
    return None


async def _helpful_answers(session: AsyncSession) -> list[AssistantMessage]:
    rows = (
        await session.execute(
            select(AiFeedback.signal, AiFeedback.detail, AssistantMessage)
            .join(AssistantMessage, AssistantMessage.id == AiFeedback.target_id)
            .where(
                AssistantMessage.role == "assistant",
                AssistantMessage.meta["intent"].astext.is_not(None),
            )
            .order_by(AiFeedback.created_at.desc())
            .limit(REAL_LIMIT)
        )
    ).all()
    answers: dict[Any, AssistantMessage] = {}
    for signal, detail, message in rows:
        helpful = _as_bool((detail or {}).get("helpful"))
        if helpful is None:
            helpful = signal in ("assistant_helpful", "helpful")
        answers.setdefault(message.id, message if helpful else None)
    return [m for m in answers.values() if m is not None]


async def _assistant_labels(session: AsyncSession) -> list[Label]:
    answers = await _helpful_answers(session)
    if not answers:
        return []
    conversations = {m.conversation_id for m in answers}
    questions = (
        await session.scalars(
            select(AssistantMessage)
            .where(
                AssistantMessage.conversation_id.in_(conversations),
                AssistantMessage.role == "user",
            )
            .order_by(AssistantMessage.created_at)
        )
    ).all()
    out: list[Label] = []
    for answer in answers:
        before = [
            q
            for q in questions
            if q.conversation_id == answer.conversation_id and q.created_at <= answer.created_at
        ]
        if before:
            out.append(
                Label(
                    before[-1].content,
                    str(answer.meta["intent"]),
                    "gold",
                    ("assistant_message", answer.id),
                )
            )
    return out


async def gold_labels(session: AsyncSession, name: str) -> list[Label]:
    labels = await _staff_examples(session, name)
    if name == CLAIM_TYPE:
        from app.services.ai import findings

        labels += await _claim_labels(session)
        labels += [
            Label(text, label, "gold", ("claim", cid))
            for cid, text, label in await findings.type_labels(session)
        ]
    elif name == ACCUSATION:
        labels += await _content_labels(session)
    elif name == HELP_INTENT:
        labels += await _assistant_labels(session)
    return labels


async def real_samples(session: AsyncSession, name: str) -> list[tuple[str, str]]:
    return [(g.text, g.label) for g in await gold_labels(session, name)]


async def count_labels(session: AsyncSession, name: str) -> tuple[int, int]:
    known = set(await known_labels(session, name))
    gold = [g for g in await gold_labels(session, name) if g.label in known]
    targets = {g.target for g in gold if g.target}
    silver = [
        s
        for s in await _teacher_labels(session, name)
        if s.label in known and (s.target is None or s.target not in targets)
    ]
    return len(gold), len(silver)


async def count_real_labels(session: AsyncSession, name: str) -> int:
    return (await count_labels(session, name))[0]


async def dataset(
    session: AsyncSession, name: str, glossary: derja.Glossary
) -> tuple[list[Sample], str]:
    known = set(await known_labels(session, name))
    gold_weight = float(await get_setting(session, "ai_real_label_weight"))
    silver_weight = gold_weight * float(await get_setting(session, "ai_silver_label_weight"))
    by_text: dict[str, Sample] = {}
    for s in seed_samples(name):
        if s.label in known:
            s.norm = derja.normalize_derja(s.text, glossary)
            if s.norm:
                by_text.setdefault(s.norm, s)
    gold = [g for g in await gold_labels(session, name) if g.label in known and g.text.strip()]
    gold_targets = {g.target for g in gold if g.target}
    silver = [
        s
        for s in await _teacher_labels(session, name)
        if s.label in known
        and s.text.strip()
        and (s.target is None or s.target not in gold_targets)
    ]
    for lab, source, weight in [
        *((s, "silver", silver_weight) for s in reversed(silver)),
        *((g, "real", gold_weight) for g in reversed(gold)),
    ]:
        norm = derja.normalize_derja(lab.text, glossary)
        if norm:
            by_text[norm] = Sample(
                text=lab.text, label=lab.label, source=source, weight=weight, norm=norm
            )
    samples = sorted(by_text.values(), key=lambda s: (s.label, s.norm))
    digest = sha256()
    for part in (ALGO, glossary.version, str(gold_weight), str(silver_weight)):
        digest.update(part.encode())
    for s in samples:
        digest.update(f"{s.label}\x1f{s.source}\x1f{s.norm}\x1e".encode())
    return samples, digest.hexdigest()


async def _lock(session: AsyncSession, name: str) -> None:
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": f"ai_model:{name}"}
    )


async def train_model(
    session: AsyncSession,
    name: str,
    *,
    trained_by: Any = None,
    notes: str | None = None,
    only_if_new_data: bool = False,
) -> TrainResult:
    if name not in SPECS:
        raise KeyError(name)
    await _lock(session, name)
    await derja.seed_table_if_empty(session)
    glossary = await derja.load_glossary(session)
    samples, fingerprint = await dataset(session, name, glossary)
    active = await registry.active_row(session, name)
    if only_if_new_data and active is not None and active.metrics.get("fingerprint") == fingerprint:
        return _skipped(active, "no_new_data", notes)

    holdout = float(await get_setting(session, "ai_holdout_fraction"))
    min_per_class = int(await get_setting(session, "ai_min_samples_per_class"))
    pipeline, metrics = await asyncio.to_thread(
        train, samples, holdout_fraction=holdout, min_per_class=min_per_class
    )
    version = await registry.next_version(session, name)
    trained_at = datetime.now(UTC).isoformat()
    data = await asyncio.to_thread(
        dump_artifact,
        pipeline,
        name=name,
        version=version,
        glossary=glossary,
        trained_at=trained_at,
    )
    key = registry.new_storage_key(name, version)
    await registry.upload(key, data)

    new_f1 = metrics["macro_f1"]
    params: dict[str, Any] = {"macro_f1": new_f1}
    if event := event_code(notes):
        params["event"] = event
    if active is None:
        activate, code = True, "first_version"
    else:
        old_f1 = float(active.metrics.get("macro_f1") or 0.0)
        tolerance = float(await get_setting(session, "ai_activation_tolerance"))
        metrics["compared_with"] = {"version": active.version, "macro_f1": old_f1}
        activate = new_f1 >= old_f1 - tolerance
        code = "activated" if activate else "kept_inactive"
        params.update(
            compared_version=active.version, compared_macro_f1=old_f1, tolerance=tolerance
        )
    reason = note_text(code, params)
    metrics.update(fingerprint=fingerprint, glossary=glossary.version, size_bytes=len(data))
    metrics[NOTE_KEY] = {"code": code, "params": params}
    row = AiModel(
        name=name,
        version=version,
        samples=len(samples),
        metrics=metrics,
        storage_key=key,
        active=False,
        trained_by=trained_by,
        notes=f"{notes}: {reason}" if notes else reason,
    )
    session.add(row)
    await session.flush()
    if activate:
        await registry.activate(session, name, version)
    await session.refresh(row)
    registry.remember(
        row,
        LoadedModel.from_artifact(
            row.id,
            {"name": name, "version": version, "pipeline": pipeline, "glossary": glossary.pairs()},
        ),
    )
    logger.info("trained %s v%s (%s samples): %s", name, version, len(samples), reason)
    return TrainResult(row, activate, reason, code=code, params=params)


def _skipped(active: AiModel, code: str, event: str | None) -> TrainResult:
    params = {"event": e} if (e := event_code(event)) else {}
    return TrainResult(
        active, False, note_text(code, params), skipped=True, code=code, params=params
    )


async def ensure_model(session: AsyncSession, name: str) -> TrainResult:
    await _lock(session, name)
    active = await registry.active_row(session, name)
    if active is not None:
        return _skipped(active, "already_active", None)
    return await train_model(session, name, notes="first use")


async def model_stats(session: AsyncSession) -> dict[str, dict[str, Any]]:
    rows = (
        await session.execute(
            select(AiModel.name, func.count(), func.max(AiModel.version)).group_by(AiModel.name)
        )
    ).all()
    return {n: {"versions": c, "latest": v} for n, c, v in rows}


async def warm_models_job(ctx: dict) -> dict[str, str]:
    out: dict[str, str] = {}
    for name in SPECS:
        try:
            async with ctx["session_factory"]() as session:
                result = await ensure_model(session, name)
                await session.commit()
                if result.row is not None:
                    await registry.load(result.row)
                out[name] = result.reason
        except Exception as exc:
            logger.exception("warming the %s model failed", name)
            out[name] = f"error: {exc!r}"
    return out


async def retrain_models_job(ctx: dict) -> dict[str, str]:
    out: dict[str, str] = {}
    async with ctx["session_factory"]() as session:
        if not await get_setting(session, "ai_nightly_retrain"):
            return {"all": "nightly retrain off"}
    for name in SPECS:
        try:
            async with ctx["session_factory"]() as session:
                result = await train_model(session, name, notes="nightly", only_if_new_data=True)
                await session.commit()
                out[name] = result.reason
        except Exception as exc:
            logger.exception("nightly retrain of %s failed", name)
            out[name] = f"error: {exc!r}"
    return out


if __name__ == "__main__":

    async def _main() -> None:
        from app.db import SessionLocal

        for name in SPECS:
            async with SessionLocal() as session:
                result = await train_model(session, name, notes="command line")
                await session.commit()
                m = result.row.metrics if result.row else {}
                print(
                    f"{name}: v{result.row.version if result.row else '-'} "
                    f"acc={m.get('accuracy')} macro_f1={m.get('macro_f1')} "
                    f"samples={result.row.samples if result.row else 0} -> {result.reason}"
                )

    logging.basicConfig(level=logging.INFO)
    asyncio.run(_main())
