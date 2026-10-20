# ruff: noqa: E402

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])


import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import (
    CurrentUser,
    CurrentUserAllowSuspended,
    DbSession,
    OptionalUser,
    RedisDep,
    require_role,
)
from app.models.users import User
from app.services.ai import helpers as ai_helpers
from app.services.ai import provider as ai_provider
from app.services.ai.assistant import AssistantService, client_key, help_topics

StaffUser = Annotated[User, Depends(require_role("moderator", "admin"))]
Engine = Literal["internal", "external", "rules"]


def _ip_key(request: Request) -> str:
    return client_key(request.client.host if request.client else None)


class AssistantPageIn(BaseModel):
    route: str = Field(
        max_length=200, pattern=r"^/[\w\-/]*$", description="web app route, e.g. /claims/123"
    )
    entity_id: uuid.UUID | None = None


class AssistantIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    conversation_id: uuid.UUID | None = None
    page: AssistantPageIn | None = None
    language: Literal["ar", "fr", "en"] | None = None


class AssistantActionOut(BaseModel):
    id: str
    label: str
    route: str


class AssistantSourceOut(BaseModel):
    id: str
    title: str


class AssistantAnswerOut(BaseModel):
    conversation_id: uuid.UUID
    message_id: uuid.UUID
    answer: str
    actions: list[AssistantActionOut]
    sources: list[AssistantSourceOut]
    suggestions: list[str]
    engine: Engine
    language: str


@router.post("/assistant", response_model=AssistantAnswerOut)
async def assistant_ask(
    body: AssistantIn,
    request: Request,
    user: OptionalUser,
    session: DbSession,
    redis: RedisDep,
) -> AssistantAnswerOut:
    """Ask the website assistant (signed in or not). Knows how the site works and, for
    a signed-in user, their own claims, deadlines, notifications, stores and orders."""
    svc = AssistantService(session, redis)
    reply = await svc.ask(
        user,
        body.message,
        conversation_id=body.conversation_id,
        page=body.page.model_dump(mode="json") if body.page else None,
        client_key=_ip_key(request),
        ui_language=body.language,
    )
    await session.commit()
    lang = reply.labels_language
    return AssistantAnswerOut(
        conversation_id=reply.conversation_id,
        message_id=reply.message_id,
        answer=reply.answer,
        actions=[AssistantActionOut(id=a.id, label=a.label, route=a.route) for a in reply.actions],
        sources=[AssistantSourceOut(id=t.id, title=t.title_in(lang)) for t in reply.sources],
        suggestions=reply.suggestions,
        engine=reply.engine,
        language=reply.language,
    )


class AssistantMessageOut(BaseModel):
    id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    actions: list[AssistantActionOut]
    suggestions: list[str]
    engine: Engine | None
    created_at: datetime


class AssistantConversationOut(BaseModel):
    conversation_id: uuid.UUID
    messages: list[AssistantMessageOut]


@router.get("/assistant/conversations/{conversation_id}", response_model=AssistantConversationOut)
async def assistant_conversation(
    conversation_id: uuid.UUID, user: OptionalUser, session: DbSession, redis: RedisDep
) -> AssistantConversationOut:
    """A conversation's messages (to restore the chat). Only its owner (signed-out
    conversations: whoever has the id)."""
    rows = await AssistantService(session, redis).conversation(user, conversation_id)
    return AssistantConversationOut(
        conversation_id=conversation_id,
        messages=[
            AssistantMessageOut(
                id=m.id,
                role=m.role,
                content=m.content,
                actions=[AssistantActionOut(**a) for a in (m.meta or {}).get("actions", [])],
                suggestions=(m.meta or {}).get("suggestions", []),
                engine=(m.meta or {}).get("engine"),
                created_at=m.created_at,
            )
            for m in rows
        ],
    )


class AssistantFeedbackIn(BaseModel):
    message_id: uuid.UUID
    helpful: bool


class AssistantFeedbackOut(BaseModel):
    message_id: uuid.UUID
    helpful: bool
    recorded_at: datetime


@router.post("/assistant/feedback", response_model=AssistantFeedbackOut)
async def assistant_feedback(
    body: AssistantFeedbackIn,
    request: Request,
    user: OptionalUser,
    session: DbSession,
    redis: RedisDep,
) -> AssistantFeedbackOut:
    """'Was this helpful?' on an answer (the internal help model learns from it)."""
    row = await AssistantService(session, redis).feedback(
        user, body.message_id, body.helpful, _ip_key(request)
    )
    await session.commit()
    await session.refresh(row)
    return AssistantFeedbackOut(
        message_id=body.message_id, helpful=body.helpful, recorded_at=row.created_at
    )


class HelpTopicOut(BaseModel):
    id: str
    title: str
    answer: str
    actions: list[AssistantActionOut]


@router.get("/help/topics", response_model=list[HelpTopicOut])
async def help_topics_list(lang: Literal["ar", "fr", "en"] = "en") -> list[HelpTopicOut]:
    """The help center: every topic the assistant knows, in one language (public)."""
    return [
        HelpTopicOut(
            id=t.id,
            title=t.title_in(lang),
            answer=t.answer_in(lang),
            actions=[AssistantActionOut(id=a.id, label=a.label, route=a.route) for a in acts],
        )
        for t, acts in help_topics(lang)
    ]


class TranslateIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    target: Literal["ar", "fr", "en"]


class AiTranslationTermOut(BaseModel):
    term: str = Field(description="a word of the reading, in its canonical spelling")
    meaning: str = Field(description="what the glossary says it means")


class AiTranslationOut(BaseModel):
    translated: str | None
    target: str
    source_language: str | None
    engine: Literal["external", "internal", "none"] = Field(
        description="external: an AI provider translated it; internal: the plain reading of the "
        "Derja / Arabizi word list (no AI key; see `note`); none: nothing"
    )
    cached: bool
    reason: str | None
    note: Literal["simple_reading"] | None = Field(
        default=None,
        description="`simple_reading`: `translated` is the spellings unified and the glossary "
        "words in their canonical form, not a translation; `terms` says what those words mean",
    )
    terms: list[AiTranslationTermOut] = Field(
        default_factory=list, description="glossary words found in a simple reading, with meanings"
    )


@router.post("/translate", response_model=AiTranslationOut)
async def translate(
    body: TranslateIn,
    request: Request,
    user: OptionalUser,
    session: DbSession,
    redis: RedisDep,
) -> AiTranslationOut:
    """Translate a text (Derja / Arabizi / French / English / Arabic) for the reader.
    Phone numbers are masked. Without an AI provider, a Derja / Arabizi / Arabic text gets the
    internal engine's simple reading (`engine: internal`, `note: simple_reading`: spellings unified
    and glossary words explained, not a translation); anything else: translated null (not an
    error)."""
    who = f"u:{user.id}" if user else f"ip:{_ip_key(request)}"
    await ai_helpers.check_rate(session, redis, f"translate:{who}", "ai_translate_per_hour")
    t = await ai_helpers.translate(session, redis, body.text, body.target)
    await session.commit()
    return AiTranslationOut(
        translated=t.translated,
        target=t.target,
        source_language=t.source_language,
        engine=t.engine,
        cached=t.cached,
        reason=t.reason,
        note=t.note,  # type: ignore[arg-type]
        terms=[AiTranslationTermOut(term=w, meaning=m) for w, m in t.terms],
    )


class ClaimHelperIn(BaseModel):
    story: str = Field(min_length=20, max_length=4000, description="what happened, any language")
    direction: Literal["buyer_to_seller", "seller_to_buyer", "to_delivery"] = "buyer_to_seller"
    target_hint: str | None = Field(
        default=None, max_length=512, description="store link / delivery company (optional)"
    )
    type: str | None = Field(
        default=None, max_length=32, description="the claim type the person picked (optional)"
    )
    incident_date: date | None = Field(default=None, description="the date field, if filled")
    amount: Decimal | None = Field(default=None, ge=0, description="the amount field, if filled")
    platform: str | None = Field(default=None, max_length=32, description="the platform, if known")
    carrier_code: str | None = Field(
        default=None, max_length=32, description="to_delivery: the delivery company, if chosen"
    )
    evidence_kinds: list[str] | None = Field(
        default=None,
        max_length=20,
        description="the evidence kinds of the files uploaded so far (null: say nothing about "
        "the proofs, no evidence check)",
    )
    photos: int | None = Field(
        default=None, ge=0, le=20, description="how many of those files are photos or screenshots"
    )


class ClaimHelperMissingOut(BaseModel):
    """One thing the claim still lacks: the form field it goes to and a code (never text: the
    page words it)."""

    field: Literal["story", "incident_date", "amount", "platform", "carrier", "evidence"] = Field(
        description="the claim window's field: story, incident_date, amount, platform, carrier "
        "(the delivery company) or evidence (the proofs)"
    )
    code: str = Field(
        description="date | amount | payment_method | platform | product | chat_confirmation | "
        "received_item | other_side_answer | delivery_company | tracking | call_logs | "
        "returned_parcel (the fact asked about), date_in_future, photo_required (no photo or "
        "screenshot among the files), required_evidence (the picked type needs another kind of "
        "proof)"
    )


class ClaimHelperTypeOut(BaseModel):
    code: str
    description: str
    confidence: float | None
    explanation: list[str]
    source: Literal["internal", "external"]


class ClaimHelperEventOut(BaseModel):
    at: str | None
    event: str


class ClaimHelperDraftOut(BaseModel):
    title: str
    text: str
    timeline: list[ClaimHelperEventOut]
    type_suggestion: ClaimHelperTypeOut | None
    required_evidence: list[list[str]]
    label_words_found: list[str]


class AiClaimHelpOut(BaseModel):
    questions: list[str]
    draft: ClaimHelperDraftOut
    engine: Engine
    missing: list[ClaimHelperMissingOut] = Field(
        description="per form field, what the claim still lacks, as codes (rules: also when the "
        "AI is off); the window shows each as a chip that goes to the field"
    )


@router.post("/claim-helper", response_model=AiClaimHelpOut)
async def claim_helper(
    body: ClaimHelperIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> AiClaimHelpOut:
    """Turn a story into a claim draft (title, factual text, storyline, suggested type
    and its required evidence) + questions about missing facts + `missing`: per form field what
    the claim still lacks, as codes, judged against the fields and proofs the window already
    holds (send them: `type`, `incident_date`, `amount`, `platform`, `carrier_code`,
    `evidence_kinds`, `photos`). Rules-based, so it answers when the AI is off too. Nothing is
    filed."""
    h = await ai_helpers.claim_helper(
        session,
        redis,
        user,
        body.story,
        body.direction,
        body.target_hint,
        known=ai_helpers.ClaimKnown(
            type_code=body.type,
            incident_date=body.incident_date,
            amount=body.amount,
            platform=body.platform,
            carrier_code=body.carrier_code,
            evidence_kinds=body.evidence_kinds,
            photos=body.photos,
        ),
    )
    await session.commit()
    d, ts = h.draft, h.draft.type_suggestion
    return AiClaimHelpOut(
        questions=h.questions,
        draft=ClaimHelperDraftOut(
            title=d.title,
            text=d.text,
            timeline=[ClaimHelperEventOut(**e) for e in d.timeline],
            type_suggestion=ClaimHelperTypeOut(
                code=ts.code,
                description=ts.description,
                confidence=ts.confidence,
                explanation=ts.explanation,
                source=ts.source,
            )
            if ts
            else None,
            required_evidence=d.required_evidence,
            label_words_found=d.label_words_found,
        ),
        engine=h.engine,
        missing=[ClaimHelperMissingOut(field=m.field, code=m.code) for m in h.missing],
    )


class DraftReplyIn(BaseModel):
    claim_id: uuid.UUID
    evidence_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    notes: str | None = Field(default=None, max_length=1000, description="your facts, any language")


class AiReplyDraftOut(BaseModel):
    claim_id: uuid.UUID
    role: Literal["claimant", "respondent"]
    entry_type: str | None
    can_post: bool
    draft: str
    cited_evidence_ids: list[uuid.UUID]
    attach_evidence_ids: list[uuid.UUID]
    missing: list[str]
    engine: Literal["external", "rules"]


@router.post("/draft-reply", response_model=AiReplyDraftOut)
async def draft_reply(
    body: DraftReplyIn, user: CurrentUserAllowSuspended, session: DbSession, redis: RedisDep
) -> AiReplyDraftOut:
    """Calm, factual reply draft for a party of a claim, citing evidence ids. Never
    admits or denies anything for you: your positions stay as [placeholders]."""
    r = await ai_helpers.draft_reply(
        session, redis, user, body.claim_id, body.evidence_ids, body.notes
    )
    await session.commit()
    return AiReplyDraftOut(
        claim_id=r.claim_id,
        role=r.role,
        entry_type=r.entry_type,
        can_post=r.can_post,
        draft=r.draft,
        cited_evidence_ids=r.cited_evidence_ids,
        attach_evidence_ids=r.attach_evidence_ids,
        missing=r.missing,
        engine=r.engine,
    )


class PostCaptionIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=1000)
    language: Literal["ar", "fr", "en", "derja"] | None = None


class AiCaptionOut(BaseModel):
    caption: str
    hashtags: list[str]
    engine: Literal["external", "rules"]


@router.post("/post-caption", response_model=AiCaptionOut)
async def post_caption(
    body: PostCaptionIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> AiCaptionOut:
    """Caption for a store post (verified stores). No phone numbers, no labels."""
    c = await ai_helpers.post_caption(session, redis, user, body.title, body.notes, body.language)
    await session.commit()
    return AiCaptionOut(caption=c.caption, hashtags=c.hashtags, engine=c.engine)


class SummarizeClaimIn(BaseModel):
    claim_id: uuid.UUID


class AiBriefPointOut(BaseModel):
    text: str
    cites: list[str]


class AiEvidenceNoteOut(BaseModel):
    evidence_id: uuid.UUID
    shows: str
    does_not_show: str | None


class AiClaimBriefOut(BaseModel):
    claim_id: uuid.UUID
    summary: str
    points: list[AiBriefPointOut]
    evidence_notes: list[AiEvidenceNoteOut]
    missing: list[str]
    engine: Literal["external", "rules"]
    notice: str = "AI brief with citations: facts to check, never a decision."


@router.post("/summarize-claim", response_model=AiClaimBriefOut)
async def summarize_claim(
    body: SummarizeClaimIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> AiClaimBriefOut:
    """Neutral case brief for a moderator (staff only, not on their own claims):
    summary, cited key facts, what each evidence shows / doesn't show, what's missing."""
    b = await ai_helpers.summarize_claim(session, redis, user, body.claim_id)
    await session.commit()
    return AiClaimBriefOut(
        claim_id=b.claim_id,
        summary=b.summary,
        points=[AiBriefPointOut(text=p.text, cites=p.cites) for p in b.points],
        evidence_notes=[
            AiEvidenceNoteOut(
                evidence_id=n.evidence_id, shows=n.shows, does_not_show=n.does_not_show
            )
            for n in b.evidence_notes
        ],
        missing=b.missing,
        engine=b.engine,
    )


class AiProviderStatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    configured: bool
    in_order: bool
    model: str
    calls_today: int
    errors_today: int
    skipped_budget_today: int
    used_today: int
    per_day: int | None
    per_minute: int | None
    cooling_down: bool


class AiProvidersStatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ai_enabled: bool
    external_enabled: bool
    order: list[str]
    providers: list[AiProviderStatusOut]
    any_available: bool
    cache_hits_today: int
    cache_misses_today: int
    cache_hit_rate: float | None
    cache_entries: int
    cache_total_hits: int


@router.get("/status", response_model=AiProvidersStatusOut)
async def ai_status(_staff: StaffUser, session: DbSession, redis: RedisDep) -> AiProvidersStatusOut:
    """External AI providers: configured, usage and budget today, cache hit rate (staff)."""
    return AiProvidersStatusOut.model_validate(await ai_provider.status(session, redis))


from app.api.v1.ai_dashboard import router as _a2_dashboard_router

router.include_router(_a2_dashboard_router)


import uuid as _uuid
from datetime import datetime as _datetime
from typing import Annotated as _Annotated
from typing import Any as _Any
from typing import Literal as _Literal

from fastapi import Depends as _Depends
from fastapi import Query as _Query
from pydantic import BaseModel as _BaseModel
from pydantic import Field as _Field

from app.api.deps import DbSession as _DbSession
from app.api.deps import RedisDep as _RedisDep
from app.api.deps import require_role as _require_role
from app.api.v1.community_schemas import Page as _Page
from app.models.ai import WatcherAlert as _WatcherAlert
from app.models.users import User as _User
from app.services.ai import watcher as _watcher

_WatchStaff = _Annotated[_User, _Depends(_require_role("moderator", "admin"))]


class WatcherAlertOut(_BaseModel):
    """A platform-watcher finding (staff only). Facts and ids, never a verdict."""

    id: _uuid.UUID
    kind: str
    severity: str
    subject_type: str | None
    subject_id: _uuid.UUID | None
    detail: dict[str, _Any]
    created_at: _datetime
    resolved_at: _datetime | None
    resolved_by: _uuid.UUID | None
    auto_resolved: bool

    @classmethod
    def of(cls, a: _WatcherAlert) -> "WatcherAlertOut":
        return cls(
            id=a.id,
            kind=a.kind,
            severity=a.severity,
            subject_type=a.subject_type,
            subject_id=a.subject_id,
            detail=a.detail,
            created_at=a.created_at,
            resolved_at=a.resolved_at,
            resolved_by=a.resolved_by,
            auto_resolved=bool(a.detail.get("auto_resolved")),
        )


class WatcherResolveIn(_BaseModel):
    note: str | None = _Field(default=None, max_length=1000, description="what was done")


class WatcherRunOut(_BaseModel):
    raised: int
    updated: int
    resolved: int
    findings: int


class BriefingItemOut(_BaseModel):
    """One fact of the rules briefing, for the screen to word (`lines` has it in English)."""

    code: str = _Field(
        description="alerts_attention | claims_waiting | final_review_waiting | "
        "content_reports | calm | last_24h"
    )
    params: dict[str, _Any] = _Field(
        default_factory=dict,
        description="its values: n, kinds, oldest_hours, ai, claims, fast_tracked, posts, comments",
    )


class BriefingOut(_BaseModel):
    text: str
    engine: str
    lines: list[str]
    items: list[BriefingItemOut] = _Field(default_factory=list)
    stats: dict[str, _Any]
    first_alert_ids: list[_uuid.UUID]
    generated_at: _datetime


@router.get("/admin/watcher", response_model=_Page[WatcherAlertOut])
async def watcher_alerts(
    _staff: _WatchStaff,
    session: _DbSession,
    status: _Literal["open", "resolved", "all"] = "open",
    kind: str | None = _Query(default=None, max_length=48),
    cursor: str | None = None,
    limit: int = _Query(default=50, ge=1, le=200),
) -> _Page[WatcherAlertOut]:
    """Platform-watcher alerts, newest first (spikes, vote rings, new-account filings,
    failing background jobs, moderation backlogs, and the nightly staff access review
    `staff_access`: a staff member who opened many original files compared with the cases they
    handled, or many outside their own cases). Staff only."""
    rows, next_cursor = await _watcher.list_alerts(
        session, status=status, kind=kind, cursor=cursor, limit=limit
    )
    return _Page[WatcherAlertOut](
        items=[WatcherAlertOut.of(a) for a in rows], next_cursor=next_cursor
    )


@router.post("/admin/watcher/run", response_model=WatcherRunOut)
async def watcher_run(_staff: _WatchStaff, session: _DbSession) -> WatcherRunOut:
    """Run the watcher now, the staff access review included (it also runs every hour; the
    staff access review runs at night)."""
    summary = await _watcher.run(session)
    await session.commit()
    return WatcherRunOut(**summary)


@router.post("/admin/watcher/{alert_id}/resolve", response_model=WatcherAlertOut)
async def watcher_resolve(
    alert_id: _uuid.UUID, body: WatcherResolveIn, staff: _WatchStaff, session: _DbSession
) -> WatcherAlertOut:
    """Mark an alert as handled (audited). The same finding isn't raised again during
    the cooldown (setting ai_watch_cooldown_hours). A `staff_access` alert is closed by an
    admin who is not its subject (`403 admin_only_alert`, `403 own_access_alert`)."""
    alert = await _watcher.resolve(session, staff, alert_id, body.note)
    await session.commit()
    return WatcherAlertOut.of(alert)


@router.get("/admin/briefing", response_model=BriefingOut)
async def admin_briefing(
    _staff: _WatchStaff,
    session: _DbSession,
    redis: _RedisDep,
    language: _Literal["fr", "ar", "en"] | None = _Query(
        default=None, description="the AI text's language (default: the account's language)"
    ),
) -> BriefingOut:
    """Short summary for the admin: what needs attention now, last 24 h in numbers.
    Written by the external AI provider when available (in `language`), else by rules;
    the rules facts also come as codes + values (`items`) for the screen to word."""
    lang = language or (_staff.language if _staff.language in ("fr", "ar", "en") else "fr")
    b = await _watcher.briefing(session, redis, language=lang)
    await session.commit()
    return BriefingOut(
        text=b.text,
        engine=b.engine,
        lines=b.lines,
        items=[BriefingItemOut(**item) for item in b.items],
        stats=b.stats,
        first_alert_ids=b.first_alert_ids,
        generated_at=b.generated_at,
    )


from app.api.v1.ai_findings import router as _findings_router

router.include_router(_findings_router)
