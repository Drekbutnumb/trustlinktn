"""Moderators' queue of reported Marché content: comments under a product and products (CAT-8).

The community's own queue (`/moderation/content`) keeps posts and comments; this one is for what is
reported on the Marché (`target_type` `pcomment` or `product`). Logic: app.services.catalogue.
market_moderation. Reports and removals never touch a store's level, facts or ratings.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from app.api.deps import DbSession, require_role
from app.api.v1.community_moderation import ModReportOut, ReasonCountOut
from app.api.v1.community_schemas import Page
from app.models.users import User
from app.services.catalogue.comments import author_deleted, removed_by
from app.services.catalogue.market_moderation import MarketReportItem, MarketReportsService
from app.services.community.present import member_name

router = APIRouter(prefix="/api/v1", tags=["community moderation"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Target = Literal["pcomment", "product"]


class MarketReportAuthorOut(BaseModel):
    """The account behind the content (moderators only). Never a phone number."""

    user_id: uuid.UUID
    display_name: str
    status: str
    joined_at: datetime


class MarketReportItemOut(BaseModel):
    target_type: Target
    target_id: uuid.UUID
    product_id: uuid.UUID
    product_name: str
    store_name: str
    status: str  # a comment: visible | hidden | removed; a product: its status
    removed_by: Literal["author", "moderator"] | None = Field(
        default=None,
        description="a removed comment: who removed it (author: its author deleted it, or the "
        "account was deleted); null otherwise, and for a comment removed before this was kept",
    )
    author_deleted: bool = Field(
        default=False,
        description="its author deleted it, even if a moderator's removal took it over since: it "
        "can't be restored (`409 not_restorable`)",
    )
    body: str | None  # the comment's text (null for a product)
    kind: str | None  # comment | question (null for a product)
    author: MarketReportAuthorOut | None
    reasons: list[ReasonCountOut]
    report_count: int  # reports from members
    reports: list[ModReportOut]
    first_reported_at: datetime | None
    last_reported_at: datetime | None
    decided_at: datetime | None
    can_decide: bool
    cannot_decide_reason: str | None  # own_content


def _out(i: MarketReportItem) -> MarketReportItemOut:
    t = i.target
    is_comment = i.target_type == "pcomment"
    return MarketReportItemOut(
        target_type=i.target_type,  # type: ignore[arg-type]
        target_id=t.id,
        product_id=i.product.id,
        product_name=i.product.name,
        store_name=i.store_name,
        status=t.status,
        removed_by=removed_by(t) if is_comment else None,
        author_deleted=author_deleted(t) if is_comment else False,
        body=t.body if is_comment else None,
        kind=t.kind if is_comment else None,
        author=MarketReportAuthorOut(
            user_id=i.author.id,
            display_name=member_name(i.author),
            status=i.author.status,
            joined_at=i.author.created_at,
        )
        if i.author is not None
        else None,
        reasons=[ReasonCountOut(code=r.code, label=r.label, count=r.count) for r in i.reasons],
        report_count=i.user_report_count,
        reports=[
            ModReportOut(
                id=r.id,
                source=r.source,
                reason=r.reason_code,
                note=r.note,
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


class MarketDecisionIn(BaseModel):
    action: Literal["remove", "hide", "restore", "dismiss"]
    reason: str | None = Field(
        default=None, max_length=2000, description="written reason; required for remove / hide"
    )


class MarketDecisionOut(BaseModel):
    target_type: Target
    target_id: uuid.UUID
    action: str
    previous_status: str
    status: str
    reports_closed: int


@router.get(
    "/moderation/market", response_model=Page[MarketReportItemOut], summary="Marché report queue"
)
async def list_market_reports(
    moderator: Staff,
    session: DbSession,
    status_: Annotated[Literal["open", "actioned", "dismissed"], Query(alias="status")] = "open",
    target_type: Target | None = None,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> Page[MarketReportItemOut]:
    """Moderator or admin. Reported comments under a product and reported products, one item per
    target, with the reasons, the report count and the author's account facts (never a phone
    number; reporters are never shown). open: oldest report first; actioned / dismissed: history,
    latest decision first. `can_decide` is false on your own content.

    Errors: `403 forbidden`, `422 invalid_cursor`."""
    items, next_cursor = await MarketReportsService(session).queue(
        moderator, status=status_, target_type=target_type, cursor=cursor, limit=limit
    )
    return Page[MarketReportItemOut](items=[_out(i) for i in items], next_cursor=next_cursor)


@router.get(
    "/moderation/market/{target_type}/{target_id}",
    response_model=MarketReportItemOut,
    summary="One reported comment or product of the Marché",
)
async def get_market_report_case(
    target_type: Target, target_id: uuid.UUID, moderator: Staff, session: DbSession
) -> MarketReportItemOut:
    """Moderator or admin. One comment under a product, or one product, with every report (any
    status). Errors: `403 forbidden`, `404 not_found`."""
    return _out(await MarketReportsService(session).item(moderator, target_type, target_id))


@router.post(
    "/moderation/market/{target_type}/{target_id}/decision",
    response_model=MarketDecisionOut,
    summary="Decide on a reported comment or product of the Marché",
)
async def decide_market_report(
    target_type: Target,
    target_id: uuid.UUID,
    body: MarketDecisionIn,
    moderator: Staff,
    session: DbSession,
) -> MarketDecisionOut:
    """Moderator or admin, never on their own content. A comment: remove | hide (written reason
    required) | restore | dismiss (the reports). A product: dismiss only; take a product down with
    `POST /admin/products/{id}/remove`. A comment its author deleted (`removed_by` author): remove
    takes the removal over, restore is refused. Closes the open reports, tells the author
    (`content.removed` / `content.hidden` / `content.restored`) and the reporters, audited.

    Errors: `403 forbidden`, `403 own_content`, `404 not_found`, `409 not_visible`,
    `not_restorable`, `no_open_reports`, `use_product_removal`; `422 reason_required`,
    `invalid_action`."""
    target, previous, closed = await MarketReportsService(session).decide(
        moderator, target_type, target_id, body.action, body.reason
    )
    await session.commit()
    return MarketDecisionOut(
        target_type=target_type,
        target_id=target.id,
        action=body.action,
        previous_status=previous,
        status=target.status,
        reports_closed=closed,
    )
