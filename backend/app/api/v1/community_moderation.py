"""Community safety: content reports, the live text check, posting limits and the
moderators' content queue. Logic lives in app.services.community.{filters, limits,
moderation}; these routes only translate."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep, require_role
from app.api.v1.community_schemas import (
    CommunityRefOut,
    MediaOut,
    Page,
    ReportReasonOut,
    StoreRefOut,
)
from app.core.config import get_settings
from app.core.rate_limit import hit
from app.models.users import User
from app.services.ai.community_ai import ai_note_parts
from app.services.community.filters import check_text
from app.services.community.limits import posting_status
from app.services.community.moderation import ContentModerationService, QueueItem
from app.services.community.present import Presenter, body_preview, member_name
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1", tags=["community moderation"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
TargetType = Literal["post", "comment"]


# ---------- members: report, text check, limits ----------


class ContentReportIn(BaseModel):
    # post | comment (communities); pcomment = a comment under a product, product = a product of
    # the Marché (CAT-8): reports never touch a store's level, facts or ratings.
    target_type: Literal["post", "comment", "pcomment", "product"]
    target_id: uuid.UUID
    reason: str = Field(
        min_length=2, max_length=24, description="a code from GET /content-reports/reasons"
    )
    note: str | None = Field(default=None, max_length=1000, description='required for "other"')


class ContentReportOut(BaseModel):
    id: uuid.UUID
    target_type: str
    target_id: uuid.UUID
    reason: str
    status: str  # open | actioned | dismissed
    created_at: datetime
    # This report was the one too many: the content is hidden until a moderator decides.
    content_hidden: bool


class TextCheckIn(BaseModel):
    text: str = Field(max_length=20_000)


class SpanOut(BaseModel):
    start: int
    end: int  # exclusive, like JS String.slice


class CheckMentionOut(BaseModel):
    """A store named in the text. profile_id only for a currently verified store (the
    post shows its fact card); other store links are still recognized."""

    profile_id: uuid.UUID | None
    platform: str
    handle: str | None
    url: str
    verified: bool
    # How: "social" (a code on its page elsewhere) | "native" (born on TrustLinkTN, e-mail).
    verification_kind: Literal["social", "native"] | None = None


class TextCheckOut(BaseModel):
    allowed: bool
    blocked_code: str | None  # phone_number_not_allowed | accusation_not_allowed
    message: str | None
    suggest: str | None  # file_claim | remove_phone
    spans: list[SpanOut]  # parts to highlight
    label_words: list[str]  # found even when allowed ("warn" mode)
    mentions: list[CheckMentionOut]


class ActionLimitsOut(BaseModel):
    action: str  # post | comment | reaction
    per_hour: int | None  # null = no limit (staff)
    per_day: int | None
    used_hour: int
    used_day: int
    allowed: bool
    retry_after_seconds: int | None


class PostingLimitsOut(BaseModel):
    can_post: bool
    can_comment: bool
    can_react: bool
    reason: str | None  # account_suspended | posting_paused | rate_limited
    paused_until: datetime | None  # after several removals by moderators
    new_account: bool  # stricter limits until new_account_until
    new_account_until: datetime | None
    actions: list[ActionLimitsOut]


@router.get(
    "/content-reports/reasons",
    response_model=list[ReportReasonOut],
    summary="Reasons to report content",
)
async def list_content_report_reasons(session: DbSession) -> list[ReportReasonOut]:
    """Public, no sign-in. The reasons a member can pick when reporting a post or
    comment (lookup table; also in `getCommunityReference`)."""
    reasons = await ContentModerationService(session).reasons()
    return [ReportReasonOut.of(r) for r in reasons]


@router.post(
    "/content-reports",
    response_model=ContentReportOut,
    status_code=status.HTTP_201_CREATED,
    summary="Report a post, a comment, a product or a comment under a product",
)
async def report_content(
    body: ContentReportIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> ContentReportOut:
    """Signed-in, active member. Reports a post or comment to the moderators (once per
    target; not your own content). Enough reports from different established members
    hide it until a moderator decides (`content_hidden` true). `pcomment` (a comment under a
    product) works the same way; `product` (a published product of the Marché) is only queued
    for the moderators: a product is never hidden by reports.

    Errors: `404 not_found` (unknown or not visible), `403 own_content`, `409
    already_reported`, `422 invalid_reason`, `note_required` (reason "other"),
    `invalid_target`; `429 rate_limited`."""
    result = await ContentModerationService(session, redis).report(
        user, body.target_type, body.target_id, body.reason, body.note
    )
    await session.commit()
    r = result.report
    return ContentReportOut(
        id=r.id,
        target_type=r.target_type,
        target_id=r.target_id,
        reason=r.reason_code,
        status=r.status,
        created_at=r.created_at,
        content_hidden=result.content_hidden,
    )


@router.post("/content-check", response_model=TextCheckOut, summary="Check a text before posting")
async def check_content_text(
    body: TextCheckIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> TextCheckOut:
    """Signed-in, active member. Live check while typing a post or comment (debounce
    it: rate-limited), same rules as publishing: phone numbers
    (`phone_number_not_allowed`) and labels on people (`accusation_not_allowed`) are
    refused, with `suggest` = `file_claim` (accusations belong in a claim with
    evidence) or `remove_phone`, and `spans` to highlight. Store links / @handles
    become mentions. Always 200: the verdict is in `allowed`.

    Errors: `429 rate_limited`."""
    limit = int(await get_setting(session, "community_text_checks_per_user_per_hour"))
    await hit(redis, f"community:textcheck:{user.id}", limit, 3600)
    check = await check_text(session, body.text)
    if get_settings().ai_enabled:  # AI task label_hint (low risk): counted on the dashboard
        from app.services.ai import router as ai_router

        await ai_router.record_local(
            session,
            "label_hint",
            label="label_words" if check.label_words else "none",
            explanation=check.label_words,
            model="label_words@normalized",
            text=body.text,
        )
        await session.commit()
    return TextCheckOut(
        allowed=not check.blocked,
        blocked_code=check.blocked_code,
        message=check.message,
        suggest=check.suggest,
        spans=[SpanOut(start=s, end=e) for s, e in check.spans],
        label_words=check.label_words,
        mentions=[CheckMentionOut(**m) for m in check.mentions],
    )


@router.get(
    "/me/posting-limits", response_model=PostingLimitsOut, summary="My community posting limits"
)
async def get_my_posting_limits(
    user: CurrentUser, session: DbSession, redis: RedisDep
) -> PostingLimitsOut:
    """Signed-in, active member. Can I post / comment / react now, how much is left
    this hour and today, until when a posting pause lasts (after removals by
    moderators), and whether the stricter new-account limits apply."""
    st = await posting_status(session, redis, user)
    return PostingLimitsOut(
        can_post=st.can_post,
        can_comment=st.can_comment,
        can_react=st.can_react,
        reason=st.reason,
        paused_until=st.paused_until,
        new_account=st.new_account,
        new_account_until=st.new_account_until,
        actions=[
            ActionLimitsOut(
                action=a.action,
                per_hour=a.per_hour,
                per_day=a.per_day,
                used_hour=a.used_hour,
                used_day=a.used_day,
                allowed=a.allowed,
                retry_after_seconds=a.retry_after_seconds,
            )
            for a in st.actions
        ],
    )


# ---------- moderators: content queue ----------


class ModAuthorOut(BaseModel):
    """The account behind the content (moderators only). Never a phone number."""

    user_id: uuid.UUID
    display_name: str
    role: str
    status: str  # active | suspended | deleted
    joined_at: datetime
    recent_removals: int  # content removed by moderators within the removal window
    store: StoreRefOut | None = None  # posted as this store


class ReasonCountOut(BaseModel):
    code: str
    label: str
    count: int


class ModReportOut(BaseModel):
    """One report. The reporter's identity is not shown."""

    id: uuid.UUID
    source: str  # user | ai | animateur (an animateur hid the content until a moderator decides)
    reason: str
    note: str | None  # a person's own words, or the AI's line in plain English (word note_code)
    note_code: str | None = Field(
        default=None,
        description="an AI report's note as a code (services/ai/community_ai.py AI_NOTE_CODES): "
        "reads_as | photo_registered_elsewhere | photo_seen_earlier; null for a person's note",
    )
    note_params: dict = Field(
        default_factory=dict,
        description="reads_as: label (accusation | insult), confidence (null: the external AI's "
        "answer), words; photo_*: count, where (the store page, platform and handle, or null)",
    )
    status: str  # open | actioned | dismissed
    created_at: datetime
    decided_at: datetime | None
    decision_note: str | None


def _note_parts(source: str, note: str | None) -> dict[str, Any]:
    """note_code + note_params of an AI report's note (a person's note stays words only)."""
    parts = ai_note_parts(note) if source == "ai" else None
    return {"note_code": parts.code, "note_params": parts.params} if parts else {}


class ModContentOut(BaseModel):
    kind: str  # comment, or the post kind (discussion | question | store_post)
    title: str  # the post's title (for a comment: the post it belongs to)
    body: str  # preview in the queue, full in GET /moderation/content/{type}/{id}
    price: Decimal | None = None
    currency: str | None = None
    media: list[MediaOut]
    mentions: list[dict[str, Any]]
    ai_facts: dict[str, Any] | None  # AI facts and flags (staff see all of them)
    created_at: datetime
    edited_at: datetime | None
    removal_reason: str | None


class ModerationItemOut(BaseModel):
    target_type: str  # post | comment
    target_id: uuid.UUID
    post_id: uuid.UUID
    community: CommunityRefOut
    status: str  # visible | hidden | removed
    auto_hidden: bool  # hidden by member reports or by an animateur, waiting for a decision
    # Who hid it: reports | animateur | moderator; null when it is not hidden.
    hidden_by: Literal["reports", "animateur", "moderator"] | None = None
    # Who removed it: author (a delete, or the account's deletion) | moderator; null when it is
    # not removed.
    removed_by: Literal["author", "moderator"] | None = None
    # The author deleted it, even if a moderator's removal took it over since: it can't be
    # restored (`409 not_restorable`).
    author_deleted: bool = False
    content: ModContentOut
    author: ModAuthorOut | None
    reasons: list[ReasonCountOut]  # most frequent first
    report_count: int  # reports from members
    ai_flagged: bool  # the AI filed a report too
    reports: list[ModReportOut]
    first_reported_at: datetime | None
    last_reported_at: datetime | None
    decided_at: datetime | None
    can_decide: bool
    cannot_decide_reason: str | None  # own_content


class ModerationStatsOut(BaseModel):
    open_items: int
    open_user_items: int
    open_ai_items: int
    auto_hidden: int


class DecisionIn(BaseModel):
    action: Literal["remove", "hide", "restore", "dismiss"]
    reason: str | None = Field(
        default=None, max_length=2000, description="written reason; required for remove/hide"
    )
    reason_code: str | None = Field(
        default=None, max_length=24, description="report reason code told to the author"
    )


class DecisionOut(BaseModel):
    target_type: str
    target_id: uuid.UUID
    action: str
    previous_status: str
    status: str
    reports_closed: int
    reason_code: str | None


def _presenter(request: Request, session: DbSession, settings: AppSettings, user: User):
    return Presenter(
        session, user, s3_public=request.app.state.s3_public, bucket=settings.s3_bucket_evidence
    )


async def _items_out(
    items: list[QueueItem], presenter: Presenter, full_body: bool
) -> list[ModerationItemOut]:
    preview = int(await get_setting(presenter.s, "community_body_preview_chars"))
    verified = await presenter.verified_profiles(i.store.id for i in items if i.store)
    out = []
    for i in items:
        t = i.target
        is_post = i.target_type == "post"
        store = None
        if i.store is not None:
            store = StoreRefOut(
                profile_id=i.store.id,
                platform=i.store.platform_code,
                handle=i.store.current_handle,
                url=i.store.url,
                verified=i.store.id in verified,
                verification_kind=verified.get(i.store.id),
            )
        author = None
        if i.author is not None:
            author = ModAuthorOut(
                user_id=i.author.id,
                display_name=member_name(i.author),
                role=i.author.role_code,
                status=i.author.status,
                joined_at=i.author.created_at,
                recent_removals=i.author_recent_removals,
                store=store,
            )
        body = t.body if full_body else body_preview(t.body, preview)
        out.append(
            ModerationItemOut(
                target_type=i.target_type,
                target_id=t.id,
                post_id=i.post.id,
                community=CommunityRefOut(
                    id=i.community.id,
                    slug=i.community.slug,
                    name=i.community.name,
                    icon=i.community.icon,
                ),
                status=t.status,
                auto_hidden=i.auto_hidden,
                hidden_by=i.hidden_by,
                removed_by=i.removed_by,
                author_deleted=i.author_deleted,
                content=ModContentOut(
                    kind=i.post.kind if is_post else "comment",
                    title=i.post.title,
                    body=body,
                    price=i.post.price if is_post else None,
                    currency=i.post.currency if is_post else None,
                    media=await presenter.media(i.media),
                    mentions=(i.post.mentions or []) if is_post else [],
                    ai_facts=t.ai_facts,
                    created_at=t.created_at,
                    edited_at=t.edited_at,
                    removal_reason=t.removal_reason,
                ),
                author=author,
                reasons=[
                    ReasonCountOut(code=r.code, label=r.label, count=r.count) for r in i.reasons
                ],
                report_count=i.user_report_count,
                ai_flagged=any(r.source == "ai" for r in i.reports),
                reports=[
                    ModReportOut(
                        id=r.id,
                        source=r.source,
                        reason=r.reason_code,
                        note=r.note,
                        **_note_parts(r.source, r.note),
                        status=r.status,
                        created_at=r.created_at,
                        decided_at=r.decided_at,
                        decision_note=r.decision_note,
                    )
                    for r in i.reports
                ],
                first_reported_at=i.first_reported_at,
                last_reported_at=i.last_reported_at,
                decided_at=i.decided_at,
                can_decide=i.can_decide,
                cannot_decide_reason=i.cannot_decide_reason,
            )
        )
    return out


@router.get(
    "/moderation/content", response_model=Page[ModerationItemOut], summary="Content report queue"
)
async def list_content_queue(
    moderator: Staff,
    request: Request,
    session: DbSession,
    settings: AppSettings,
    status_: Annotated[Literal["open", "actioned", "dismissed"], Query(alias="status")] = "open",
    source: Literal["user", "ai", "animateur"] | None = None,
    target_type: TargetType | None = None,
    cursor: Annotated[
        str | None, Query(max_length=2048, description="next_cursor of the previous page")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> Page[ModerationItemOut]:
    """Moderator or admin. Reported posts and comments, one item per target, with a
    preview, the reasons, the report count, AI flags and the author (account facts,
    never a phone number; reporters are never shown). open: oldest report first;
    actioned / dismissed: history, latest decision first. source=ai: AI flags only;
    source=animateur: content an animateur hid until a moderator decides.
    `can_decide` false on your own content.

    Errors: `403 forbidden`, `422 invalid_cursor`."""
    items, next_cursor = await ContentModerationService(session).queue(
        moderator,
        status=status_,
        source=source,
        target_type=target_type,
        cursor=cursor,
        limit=limit,
    )
    presenter = _presenter(request, session, settings, moderator)
    return Page[ModerationItemOut](
        items=await _items_out(items, presenter, full_body=False), next_cursor=next_cursor
    )


@router.get(
    "/moderation/content/stats", response_model=ModerationStatsOut, summary="Content queue counts"
)
async def get_content_queue_stats(_: Staff, session: DbSession) -> ModerationStatsOut:
    """Moderator or admin. Counters for the moderation dashboard badge (open items,
    from members / from the AI, auto-hidden). Errors: `403 forbidden`."""
    st = await ContentModerationService(session).stats()
    return ModerationStatsOut(
        open_items=st.open_items,
        open_user_items=st.open_user_items,
        open_ai_items=st.open_ai_items,
        auto_hidden=st.auto_hidden,
    )


@router.get(
    "/moderation/content/{target_type}/{target_id}",
    response_model=ModerationItemOut,
    summary="One reported post or comment",
)
async def get_content_case(
    target_type: TargetType,
    target_id: uuid.UUID,
    moderator: Staff,
    request: Request,
    session: DbSession,
    settings: AppSettings,
) -> ModerationItemOut:
    """Moderator or admin. One post or comment with its full text and every report
    (any status). Errors: `403 forbidden`, `404 not_found`."""
    item = await ContentModerationService(session).item(moderator, target_type, target_id)
    presenter = _presenter(request, session, settings, moderator)
    return (await _items_out([item], presenter, full_body=True))[0]


@router.post(
    "/moderation/content/{target_type}/{target_id}/decision",
    response_model=DecisionOut,
    summary="Decide on reported content",
)
async def decide_content(
    target_type: TargetType,
    target_id: uuid.UUID,
    body: DecisionIn,
    moderator: Staff,
    session: DbSession,
) -> DecisionOut:
    """Moderator or admin, never on their own content. remove | hide (written reason
    required) | restore | dismiss (the reports). Closes the open reports, notifies the
    author (`content.removed` / `content.hidden` / `content.restored`) and the
    reporters, audited.

    Errors: `403 forbidden`, `403 own_content`, `404 not_found`, `409 not_visible`,
    `not_restorable`, `no_open_reports`, `conflict`; `422 reason_required`,
    `invalid_action`."""
    result = await ContentModerationService(session).decide(
        moderator, target_type, target_id, body.action, body.reason, body.reason_code
    )
    await session.commit()
    return DecisionOut(
        target_type=result.target_type,
        target_id=result.target.id,
        action=result.action,
        previous_status=result.previous_status,
        status=result.target.status,
        reports_closed=result.reports_closed,
        reason_code=result.reason_code,
    )
