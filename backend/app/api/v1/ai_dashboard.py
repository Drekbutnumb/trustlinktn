"""AI dashboard routes (a2): internal models, versions, retraining, playground, "teach"
examples, the predictions log, the Derja glossary, the AI router (who answered each
task: local model / external AI / rules). Mounted under /api/v1/ai by
app/api/v1/ai.py (section a2). Staff read; admins retrain and switch versions.
"""

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Path, Query
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import DbSession, RedisDep, require_role
from app.api.v1.community_schemas import Page
from app.models.ai import AiFeedback, AiModel, AiPrediction, DerjaTerm
from app.models.users import User
from app.services.ai import dashboard, metrics, training
from app.services.ai.helpers import mask_phones
from app.services.ai.internal import Prediction

router = APIRouter(prefix="/admin")
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Admin = Annotated[User, Depends(require_role("admin"))]
ModelName = Annotated[
    str,
    Path(pattern=r"^[a-z_]{2,48}$", description="claim_type | accusation | help_intent"),
]


# ---------- schemas ----------


class AiClassMetricOut(BaseModel):
    label: str
    samples: int  # training examples of this class
    precision: float
    recall: float
    f1: float
    support: int  # holdout examples of this class


class AiComparedOut(BaseModel):
    version: int
    macro_f1: float


class AiModelMetricsOut(BaseModel):
    """Measured on a holdout (examples kept aside during training)."""

    model_config = ConfigDict(extra="ignore")

    accuracy: float | None = None
    macro_f1: float | None = None
    mean_confidence: float | None = None
    confident_share: float | None = None  # holdout predictions with >= 0.7 confidence
    confident_accuracy: float | None = None  # how often those were right
    classes: int = 0
    holdout: int = 0
    samples_seed: int = 0
    samples_real: int = 0  # gold: moderators' labels, staff examples, helpful answers
    samples_silver: int = 0  # the external AI's answers (lower weight)
    skipped_classes: list[str] = Field(default_factory=list)  # too few examples
    per_class: list[AiClassMetricOut] = Field(default_factory=list)
    features: int | None = None
    train_seconds: float | None = None
    algo: str | None = None
    compared_with: AiComparedOut | None = None  # the version active when this one trained


class AiModelVersionOut(BaseModel):
    id: uuid.UUID
    name: str
    version: int
    tag: str  # "claim_type@v3" (as in the predictions log)
    active: bool
    samples: int
    metrics: AiModelMetricsOut
    trained_at: datetime
    trained_by: uuid.UUID | None  # null = automatic (first use, nightly)
    notes: str | None  # why it was (not) activated, in English (word it from note_code)
    note_code: str | None = Field(
        default=None,
        description="first_version | activated | kept_inactive (null: an older free note)",
    )
    note_params: dict[str, Any] = Field(
        default_factory=dict,
        description="the values of the note: event (first_use | nightly | dashboard | "
        "command_line | ...), macro_f1, compared_macro_f1, compared_version, tolerance",
    )

    @classmethod
    def of(cls, m: AiModel) -> "AiModelVersionOut":
        note_code, note_params = training.note_of(m)
        return cls(
            id=m.id,
            name=m.name,
            version=m.version,
            tag=f"{m.name}@v{m.version}",
            active=m.active,
            samples=m.samples,
            metrics=AiModelMetricsOut.model_validate(m.metrics or {}),
            trained_at=m.created_at,
            trained_by=m.trained_by,
            notes=m.notes,
            note_code=note_code,
            note_params=note_params,
        )


class AiLabelOut(BaseModel):
    code: str
    description: str


class AiTeacherWeekOut(BaseModel):
    week: str  # Monday of the week (ISO date)
    items: int
    agreement: float | None


class AiTeacherStatsOut(BaseModel):
    """How often the local model agreed with the external AI (the teacher)."""

    items_30d: int
    agreement_30d: float | None
    weekly: list[AiTeacherWeekOut]  # oldest first: the local AI getting better
    local_trusted: bool  # recent agreement high enough to skip confident external calls


class AiGoldStatsOut(BaseModel):
    """How often the local model's first answer matched the final human decision."""

    items_30d: int
    accuracy_30d: float | None


class AiModelOut(BaseModel):
    name: str  # claim_type | accusation | help_intent
    title: str
    description: str
    status: Literal["active", "not_trained"]  # not_trained: trains on first use
    active: AiModelVersionOut | None
    latest: AiModelVersionOut | None  # may be newer than the active one (kept inactive)
    versions: int
    labels: list[AiLabelOut]  # the classes it can predict
    real_labels: int  # gold labels available now (moderators, staff examples, helpful)
    teacher_labels: int  # silver labels (external AI answers) the next training uses
    predictions_24h: int
    teacher: AiTeacherStatsOut
    gold: AiGoldStatsOut

    @classmethod
    def of(cls, s: dashboard.ModelSummary) -> "AiModelOut":
        return cls(
            name=s.name,
            title=s.title,
            description=s.description,
            status="active" if s.active else "not_trained",
            active=AiModelVersionOut.of(s.active) if s.active else None,
            latest=AiModelVersionOut.of(s.latest) if s.latest else None,
            versions=s.versions,
            labels=[AiLabelOut(code=c, description=d) for c, d in s.labels],
            real_labels=s.real_labels,
            teacher_labels=s.teacher_labels,
            predictions_24h=s.predictions_24h,
            teacher=AiTeacherStatsOut.model_validate(s.teacher),
            gold=AiGoldStatsOut.model_validate(s.gold),
        )


class AiRetrainOut(BaseModel):
    version: AiModelVersionOut | None
    activated: bool
    reason: str  # in English, e.g. "activated: macro-F1 0.86 vs 0.84 (v2)"
    reason_code: str | None = Field(
        default=None,
        description="first_version | activated | kept_inactive | no_new_data | already_active",
    )
    reason_params: dict[str, Any] = Field(
        default_factory=dict, description="the values of the reason (as a version's note_params)"
    )


class AiScoreOut(BaseModel):
    label: str
    score: float


class AiPredictionOut(BaseModel):
    label: str
    confidence: float
    explanation: list[str]  # the user's words that drove the prediction
    model: str
    scores: list[AiScoreOut]  # every candidate, best first
    latency_ms: int
    prediction_id: uuid.UUID | None  # ai_predictions row (null for a dry run)

    @classmethod
    def of(cls, p: Prediction) -> "AiPredictionOut":
        return cls(
            label=p.label,
            confidence=p.confidence,
            explanation=p.explanation,
            model=p.model,
            scores=[AiScoreOut(label=k, score=v) for k, v in p.scores.items()],
            latency_ms=p.latency_ms,
            prediction_id=p.prediction_id,
        )


class AiTryIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    version: int | None = Field(default=None, ge=1, description="a given version (dry run)")
    direction: Literal["buyer_to_seller", "seller_to_buyer", "to_delivery"] | None = None
    reporter_role: Literal["buyer", "store"] | None = None


class AiTryOut(BaseModel):
    prediction: AiPredictionOut | None  # null: no model / nothing to classify
    normalized: str  # the text as the model reads it (Derja normalization)
    version: int | None


class AiExampleIn(BaseModel):
    text: str = Field(min_length=3, max_length=2000)
    label: str = Field(min_length=1, max_length=48)


class AiExampleOut(BaseModel):
    id: uuid.UUID
    model: str
    text: str
    label: str
    added_by: uuid.UUID | None
    created_at: datetime

    @classmethod
    def of(cls, f: AiFeedback) -> "AiExampleOut":
        d = f.detail or {}
        return cls(
            id=f.id,
            model=d.get("model", ""),
            text=d.get("text", ""),
            label=d.get("label", ""),
            added_by=f.user_id,
            created_at=f.created_at,
        )


# The log is open to every moderator, including one who is a party to a claim: evidence
# readings and users' private texts (assistant answers, claim drafts...) never go out.
_EVIDENCE_TASKS = {"evidence_read"}
_PRIVATE_TEXT_TASKS = {"assistant", "claim_helper", "draft_reply", "translate", "summarize_claim"}
# metadata kept from a private-text answer (ids, codes, languages; never free text)
_PRIVATE_TEXT_META = {"action_ids", "sources", "type_code", "source_language", "language"}


def _masked(value: Any) -> Any:
    if isinstance(value, str):
        return mask_phones(value)
    if isinstance(value, list):
        return [_masked(v) for v in value]
    if isinstance(value, dict):
        return {k: _masked(v) for k, v in value.items()}
    return value


def _evidence_counts(reading: dict[str, Any]) -> dict[str, Any]:
    """A reading of evidence: counts only, plus the model's neutral description."""
    out: dict[str, Any] = {}
    for key, value in reading.items():
        if key == "description" and isinstance(value, str):
            out[key] = value
        elif key == "text" and isinstance(value, str):
            out["chars"] = len(value)
        elif isinstance(value, list):
            out[key] = len(value)
        elif isinstance(value, (int, float, bool)) or value is None:
            out[key] = value
    return out


def _redacted(task: str, output: dict[str, Any]) -> dict[str, Any]:
    out = dict(output)
    if task in _EVIDENCE_TASKS:
        data = out.pop("data", None)
        text = out.pop("text", None)
        out = _evidence_counts(out)
        if isinstance(data, dict):
            out["data"] = _evidence_counts(data)
        elif isinstance(text, str):
            out["chars"] = len(text)
    elif task in _PRIVATE_TEXT_TASKS:
        data = out.pop("data", None)
        out.pop("text", None)
        for key in ("summary", "missing", "input_preview", "explanation"):
            out.pop(key, None)
        if isinstance(data, dict):
            out["data"] = {k: v for k, v in data.items() if k in _PRIVATE_TEXT_META}
    return _masked(out)


class AiPredictionLogOut(BaseModel):
    id: uuid.UUID
    task: str  # claim_type | accusation | help_intent | assistant | ...
    source: str  # internal | external | rules
    model: str
    target_type: str | None
    target_id: uuid.UUID | None
    label: str | None  # output.label when the output has one
    confidence: float | None
    explanation: list[str]
    input_preview: str | None  # internal models: start of the text (numbers masked)
    output: dict[str, Any]
    latency_ms: int | None
    created_at: datetime

    @classmethod
    def of(cls, p: AiPrediction) -> "AiPredictionLogOut":
        out = _redacted(p.task, p.output or {})
        label = out.get("label")
        explanation = out.get("explanation")
        return cls(
            id=p.id,
            task=p.task,
            source=p.source,
            model=p.model,
            target_type=p.target_type,
            target_id=p.target_id,
            label=label if isinstance(label, str) else None,
            confidence=p.confidence,
            explanation=[str(e) for e in explanation] if isinstance(explanation, list) else [],
            input_preview=out.get("input_preview"),
            output=out,
            latency_ms=p.latency_ms,
            created_at=p.created_at,
        )


class AiGlossaryTermIn(BaseModel):
    term: str = Field(min_length=1, max_length=64, description="as people write it")
    normalized: str = Field(min_length=1, max_length=64, description="canonical word")
    meaning: str | None = Field(default=None, max_length=300)
    category: str | None = Field(default=None, pattern=r"^[a-z_]{2,32}$")
    active: bool = True  # false = kept as a suggestion, not applied


class AiGlossaryTermOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    term: str
    normalized: str
    meaning: str | None
    category: str | None
    active: bool
    added_by: uuid.UUID | None  # null = starter glossary
    created_at: datetime

    @classmethod
    def of(cls, t: DerjaTerm) -> "AiGlossaryTermOut":
        return cls.model_validate(t)


class AiProviderSummaryOut(BaseModel):
    name: str
    configured: bool
    model: str
    calls_today: int
    errors_today: int
    per_day: int | None
    cooling_down: bool


class AiProvidersSummaryOut(BaseModel):
    """External providers (details: GET /ai/status)."""

    external_enabled: bool
    any_available: bool
    order: list[str]
    providers: list[AiProviderSummaryOut]
    cache_hit_rate: float | None  # today
    cache_entries: int
    cache_total_hits: int

    @classmethod
    def of(cls, s: Any) -> "AiProvidersSummaryOut | None":
        if s is None:
            return None
        return cls(
            external_enabled=bool(getattr(s, "external_enabled", False)),
            any_available=bool(getattr(s, "any_available", False)),
            order=list(getattr(s, "order", [])),
            providers=[
                AiProviderSummaryOut(
                    name=p.name,
                    configured=p.configured,
                    model=p.model,
                    calls_today=p.calls_today,
                    errors_today=p.errors_today,
                    per_day=p.per_day,
                    cooling_down=p.cooling_down,
                )
                for p in getattr(s, "providers", [])
            ],
            cache_hit_rate=getattr(s, "cache_hit_rate", None),
            cache_entries=int(getattr(s, "cache_entries", 0)),
            cache_total_hits=int(getattr(s, "cache_total_hits", 0)),
        )


class AiTaskCountOut(BaseModel):
    task: str
    source: str
    count: int
    avg_confidence: float | None
    avg_latency_ms: float | None


class AiFastTrackStatsOut(BaseModel):
    analyzed: int  # claims the evidence checks ran on
    fast_tracked: int
    awaiting_final_review: int
    confirmed: int  # final review done: kept
    pulled_back: int  # removed after fast-track
    fast_tracked_7d: int
    avg_confidence: float | None
    threshold: float | None  # setting ai_fast_track_threshold


class AiGlossaryStatsOut(BaseModel):
    terms: int
    active: int
    suggested: int  # inactive terms waiting for a staff decision
    by_category: dict[str, int]
    seed_terms: int  # starter glossary size


class AiSignalCountOut(BaseModel):
    signal: str
    count: int


class AiOverviewOut(BaseModel):
    ai_enabled: bool
    providers: AiProvidersSummaryOut | None  # null if the status can't be read right now
    models: list[AiModelOut]
    predictions_24h: list[AiTaskCountOut]
    fast_track: AiFastTrackStatsOut
    glossary: AiGlossaryStatsOut
    feedback_7d: list[AiSignalCountOut]


# ---------- routes ----------


@router.get("/overview", response_model=AiOverviewOut, summary="AI dashboard overview")
async def get_ai_overview(_: Staff, session: DbSession, redis: RedisDep) -> AiOverviewOut:
    """AI dashboard home: providers, internal models (active version, metrics, samples,
    agreement with the external AI, accuracy on human decisions), predictions in the last
    24 h per task, fast-track numbers, glossary, feedback.

    Staff (moderator, admin). Errors: unauthorized, forbidden."""
    o = await dashboard.overview(session, redis)
    await session.commit()
    return AiOverviewOut(
        ai_enabled=o.ai_enabled,
        providers=AiProvidersSummaryOut.of(o.providers),
        models=[AiModelOut.of(m) for m in o.models],
        predictions_24h=[AiTaskCountOut(**p) for p in o.predictions_24h],
        fast_track=AiFastTrackStatsOut(**o.fast_track),
        glossary=AiGlossaryStatsOut(**o.glossary),
        feedback_7d=[AiSignalCountOut(**f) for f in o.feedback_7d],
    )


@router.get("/models", response_model=list[AiModelOut], summary="List internal models")
async def list_ai_models(_: Staff, session: DbSession) -> list[AiModelOut]:
    """The internal models with their active and latest versions. Staff."""
    return [AiModelOut.of(m) for m in await dashboard.models(session)]


@router.get("/models/{name}", response_model=AiModelOut, summary="Get an internal model")
async def get_ai_model(name: ModelName, _: Staff, session: DbSession) -> AiModelOut:
    """One internal model (active and latest version, classes, labels waiting for the
    next training, teacher agreement). Staff. Errors: model_not_found."""
    return AiModelOut.of(await dashboard.model(session, name))


@router.get(
    "/models/{name}/versions",
    response_model=list[AiModelVersionOut],
    summary="List versions of a model",
)
async def list_ai_model_versions(
    name: ModelName, _: Staff, session: DbSession
) -> list[AiModelVersionOut]:
    """Every version of a model, newest first, with its holdout metrics and why it
    was (not) activated. Staff. Errors: model_not_found."""
    return [AiModelVersionOut.of(v) for v in await dashboard.versions(session, name)]


@router.post("/models/{name}/retrain", response_model=AiRetrainOut, summary="Retrain a model")
async def retrain_ai_model(name: ModelName, admin: Admin, session: DbSession) -> AiRetrainOut:
    """Train a new version now (seeds + gold + silver labels, a few seconds). It becomes
    active unless its macro-F1 drops below the active version's (setting
    ai_activation_tolerance); otherwise it is kept, inactive.

    Admin only, audited. Errors: model_not_found, not_enough_data."""
    result = await dashboard.retrain(session, admin, name)
    await session.commit()
    return AiRetrainOut(
        version=AiModelVersionOut.of(result.row) if result.row else None,
        activated=result.activated,
        reason=result.reason,
        reason_code=result.code,
        reason_params=result.params,
    )


@router.post(
    "/models/{name}/versions/{version}/activate",
    response_model=AiModelVersionOut,
    summary="Activate a model version",
)
async def activate_ai_model_version(
    name: ModelName,
    version: Annotated[int, Path(ge=1)],
    admin: Admin,
    session: DbSession,
) -> AiModelVersionOut:
    """Make a version the active one (e.g. a kept-inactive version, or a rollback).
    Takes effect at the next prediction.

    Admin only, audited. Errors: model_not_found, model_version_not_found."""
    row = await dashboard.activate(session, admin, name, version)
    await session.commit()
    return AiModelVersionOut.of(row)


@router.post("/models/{name}/predict", response_model=AiTryOut, summary="Try a model (playground)")
async def try_ai_model(name: ModelName, body: AiTryIn, _: Staff, session: DbSession) -> AiTryOut:
    """Playground: the model's answer for a text, with the words that drove it and the
    text as the model reads it. `version` tries a specific (e.g. inactive) version as a
    dry run; the active version's answer is logged (target_type "playground").

    Staff. Errors: model_not_found, model_version_not_found."""
    r = await dashboard.try_model(
        session,
        name,
        body.text,
        version=body.version,
        direction=body.direction,
        reporter_role=body.reporter_role,
    )
    await session.commit()
    return AiTryOut(
        prediction=AiPredictionOut.of(r.prediction) if r.prediction else None,
        normalized=r.normalized,
        version=r.version,
    )


@router.post(
    "/models/{name}/examples",
    response_model=AiExampleOut,
    status_code=201,
    summary="Teach a model (add a labelled example)",
)
async def add_ai_model_example(
    name: ModelName, body: AiExampleIn, staff: Staff, session: DbSession
) -> AiExampleOut:
    """Teach the model: a text and its right label (a class of this model). Used from
    the next training as a gold label.

    Staff, audited. Errors: model_not_found, invalid_label, invalid_text."""
    row = await dashboard.add_example(session, staff, name, body.text, body.label)
    await session.commit()
    return AiExampleOut.of(row)


@router.get(
    "/models/{name}/examples",
    response_model=Page[AiExampleOut],
    summary="List examples staff added to a model",
)
async def list_ai_model_examples(
    name: ModelName,
    _: Staff,
    session: DbSession,
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> Page[AiExampleOut]:
    """Examples staff added to this model, newest first. Staff. Errors:
    model_not_found, invalid_cursor."""
    rows, next_cursor = await dashboard.list_examples(session, name, cursor, limit)
    return Page[AiExampleOut](items=[AiExampleOut.of(r) for r in rows], next_cursor=next_cursor)


@router.get("/predictions", response_model=Page[AiPredictionLogOut], summary="AI predictions log")
async def list_ai_predictions(
    _: Staff,
    session: DbSession,
    task: str | None = Query(default=None, max_length=32),
    source: Literal["internal", "external", "rules"] | None = None,
    target_type: str | None = Query(default=None, max_length=24),
    target_id: uuid.UUID | None = None,
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> Page[AiPredictionLogOut]:
    """Every AI output, newest first (internal models, external providers, rules), with
    label, confidence and explanation. Filter by task, source or target.

    Staff. Errors: invalid_cursor."""
    rows, next_cursor = await dashboard.list_predictions(
        session,
        task=task,
        source=source,
        target_type=target_type,
        target_id=target_id,
        cursor=cursor,
        limit=limit,
    )
    return Page[AiPredictionLogOut](
        items=[AiPredictionLogOut.of(r) for r in rows], next_cursor=next_cursor
    )


@router.get(
    "/glossary", response_model=Page[AiGlossaryTermOut], summary="List Derja glossary terms"
)
async def list_derja_terms(
    _: Staff,
    session: DbSession,
    q: str | None = Query(default=None, max_length=64),
    category: str | None = Query(default=None, max_length=32),
    active: bool | None = None,
    cursor: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
) -> Page[AiGlossaryTermOut]:
    """Derja / Arabizi glossary, alphabetical (search in term, canonical word,
    meaning). active=false lists the pending terms (e.g. found by the external AI) to
    confirm. Staff. Errors: invalid_cursor."""
    rows, next_cursor = await dashboard.list_glossary(
        session, q=q, category=category, active=active, cursor=cursor, limit=limit
    )
    await session.commit()  # the starter glossary is copied in on first open
    return Page[AiGlossaryTermOut](
        items=[AiGlossaryTermOut.of(r) for r in rows], next_cursor=next_cursor
    )


@router.post("/glossary", response_model=AiGlossaryTermOut, summary="Add or update a Derja term")
async def upsert_derja_term(
    body: AiGlossaryTermIn, staff: Staff, session: DbSession
) -> AiGlossaryTermOut:
    """Add a Derja term, or confirm / correct / deactivate one (same `term`). Models use
    it from their next training.

    Staff, audited. Errors: invalid_term."""
    row = await dashboard.upsert_term(
        session,
        staff,
        term=body.term,
        normalized=body.normalized,
        meaning=body.meaning,
        category=body.category,
        active=body.active,
    )
    await session.commit()
    return AiGlossaryTermOut.of(row)


# ---------- AI router: who answered each task (router-wiring) ----------


class AiRouterEnginesOut(BaseModel):
    local: int  # answered by the local model
    teacher: int  # answered by the external AI
    rules: int  # nobody: the caller's rules (+ a human on high-risk tasks)


class AiRouterTaskOut(BaseModel):
    """One AI task (or the totals, task "all") over the window."""

    task: str  # help_answer | claim_type_prefill | accusation_flag | fast_track | ... | all
    risk: Literal["low", "medium", "high"] | None  # setting ai_task_risk; null for "all"
    calls: int
    engines: AiRouterEnginesOut
    local_share: float | None  # share answered locally (null: no calls)
    teacher_calls: int  # external calls made (answers, sampled re-checks, failed tries)
    saved_calls: int  # calls answered without asking the external AI
    compared: int  # items the local model and the teacher both labelled
    agreed: int
    agreement: float | None  # agreed / compared (null: nothing compared yet)
    local_trusted: bool  # medium risk: the local model may answer alone right now


class AiRouterDayOut(BaseModel):
    day: date  # Tunisian day
    calls: int
    local: int
    teacher: int
    rules: int
    teacher_calls: int
    local_share: float | None
    compared: int
    agreed: int
    agreement: float | None


class AiRouterSettingsOut(BaseModel):
    """The thresholds behind the routing (admin settings), to explain the numbers."""

    model_config = ConfigDict(extra="ignore")

    ai_teacher_sample_rate: float  # low risk: share of calls the teacher re-checks
    ai_teacher_trust_confidence: float  # medium risk: local confidence needed
    ai_teacher_trust_agreement: float  # medium risk: recent agreement needed
    ai_teacher_trust_min_items: int  # ... over at least this many compared items
    ai_teacher_window_days: int  # ... in the last N days
    ai_silver_label_weight: float  # teacher labels in training, x a human label


class AiRouterOverviewOut(BaseModel):
    days: int
    since: datetime  # start of the first day (Tunis midnight)
    settings: AiRouterSettingsOut
    totals: AiRouterTaskOut
    tasks: list[AiRouterTaskOut]  # ordered low -> medium -> high risk
    daily: list[AiRouterDayOut]  # oldest first, one point per day (zeros included)


@router.get(
    "/router",
    response_model=AiRouterOverviewOut,
    summary="AI router: who answered each task",
)
async def get_ai_router_overview(
    _: Staff,
    session: DbSession,
    days: int = Query(default=14, ge=1, le=90, description="window in days, today included"),
) -> AiRouterOverviewOut:
    """Per AI task (risk level from setting ai_task_risk): calls answered by the local
    model, the external AI (the teacher) or rules; the share handled locally; external
    calls made and saved; the local model's agreement with the teacher; whether a
    medium-risk task is trusted to the local model right now. Plus totals and a daily
    series for charts. Per-model accuracy on human decisions: GET /ai/admin/models.

    Staff (moderator, admin). Errors: unauthorized, forbidden, validation_error."""
    return AiRouterOverviewOut.model_validate((await metrics.overview(session, days)).as_dict())
