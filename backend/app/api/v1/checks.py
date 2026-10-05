"""Vérifier, the reader's side (build map section 4, VER-3 and VER-4): my checks (private) and the
shared report of a store (public). Sharing a store's report is `POST /lookup/store/share`.

Only stores are kept and shared: a phone number is never in "recent checks" and never shared.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Request, Response, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.lookup import ChangeOut
from app.core.crypto import get_crypto
from app.services.checks import Check, ChecksService, StoreRef

router = APIRouter(prefix="/api/v1", tags=["checks"])


def get_service(session: DbSession, redis: RedisDep) -> ChecksService:
    return ChecksService(session, redis, get_crypto())


Service = Annotated[ChecksService, Depends(get_service)]


class CheckStoreOut(BaseModel):
    """A store as the checks show it. Public facts about the store, never its owner."""

    profile_id: uuid.UUID | None
    name: str
    url: str = Field(description="the store's page elsewhere")
    platform: str | None
    handle: str | None
    verified: bool = Field(description="its owner proved it (a code on its page, or born here)")
    verification_kind: Literal["social", "native"] | None = Field(
        description='social: "Vérifiée"; native: "Vérifiée sur TrustLinkTN"'
    )

    @classmethod
    def of(cls, s: StoreRef) -> "CheckStoreOut":
        return cls(**s.__dict__)


class SummaryItemOut(BaseModel):
    code: Literal[
        "reviewed_claims",
        "under_review",
        "public_disputes",
        "answered",
        "settled",
        "confirmed_orders",
        "photos_elsewhere",
    ]
    n: int


class MyCheckOut(BaseModel):
    """One store you follow or checked: today's public state and what is new since your last
    check. Never a phone number, never a buyer."""

    id: uuid.UUID | None = Field(
        description="your kept check (forget it: DELETE /me/checks/{id}); null = never checked"
    )
    store: CheckStoreOut
    tier: str = Field(description="today's evidence tier, as in the lookup")
    summary: list[SummaryItemOut] = Field(description="today's counts that are not zero")
    checked_at: datetime | None = Field(description="your last check; null = never checked")
    changes: list[ChangeOut] = Field(description="new since that check (empty: nothing new)")

    @classmethod
    def of(cls, c: Check) -> "MyCheckOut":
        return cls(
            id=c.id,
            store=CheckStoreOut.of(c.store),
            tier=c.tier,
            summary=[SummaryItemOut(code=code, n=n) for code, n in c.summary],  # type: ignore[arg-type]
            checked_at=c.checked_at,
            changes=[ChangeOut(**ch.__dict__) for ch in c.changes],
        )


class MyChecksOut(BaseModel):
    followed: list[MyCheckOut] = Field(description="the stores you follow, newest follow first")
    recent: list[MyCheckOut] = Field(
        description="your other store checks, newest first (at most `my_checks_recent_max`)"
    )


@router.get("/me/checks", response_model=MyChecksOut, summary="My checks")
async def my_checks(user: CurrentUser, svc: Service) -> MyChecksOut:
    """Private to you. `followed`: the stores you follow; `recent`: the other stores you checked
    (signed in), newest first. Each with today's tier and counts and `changes` since your last
    check. A phone number is never kept here.

    Errors: `401 unauthorized`."""
    mine = await svc.my_checks(user)
    return MyChecksOut(
        followed=[MyCheckOut.of(c) for c in mine.followed],
        recent=[MyCheckOut.of(c) for c in mine.recent],
    )


@router.delete(
    "/me/checks/{check_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Forget a check",
)
async def forget_check(check_id: uuid.UUID, user: CurrentUser, svc: Service) -> Response:
    """Forget one kept check: it leaves your list (the next check of that store starts again, with
    no "since your last check"). Only your own.

    Errors: `404 check_not_found`."""
    await svc.forget(user, check_id)
    await svc.s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- the shared report (public) ----------


class SharedCountsOut(BaseModel):
    public_disputes: int
    resolved: int = Field(description="settled by both sides")
    unanswered: int = Field(description="no answer from the store yet")
    confirmed_orders: int = Field(description="delivered orders the buyer confirmed")


class SharedReportOut(BaseModel):
    """The neutral preview of a store's report: its public state and the counts of its public
    disputes. No evidence, no person, no claim text."""

    store: CheckStoreOut
    tier: str = Field(description="the public evidence tier")
    counts: SharedCountsOut
    as_of: datetime = Field(description="when these counts were read")


@router.get(
    "/public/checks/{code}", response_model=SharedReportOut, summary="A shared store report"
)
async def shared_report(
    request: Request,
    svc: Service,
    code: Annotated[str, Path(min_length=4, max_length=32, description="the share code")],
) -> SharedReportOut:
    """Public, no sign-in (rate-limited per IP). The preview behind a share link
    (`/check/s/<code>`).

    Errors: `404 not_found` (unknown code, or the store has nothing public any more), `429
    rate_limited`."""
    report = await svc.shared(code, ip=request.client.host if request.client else None)
    await svc.s.commit()
    return SharedReportOut(
        store=CheckStoreOut.of(report.store),
        tier=report.tier,
        counts=SharedCountsOut(**report.counts.__dict__),
        as_of=report.as_of,
    )
