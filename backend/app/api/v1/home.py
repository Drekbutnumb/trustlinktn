"""The home page, Litiges side (build map section 3, HOME-1 to HOME-5): what the reader has to do,
what is due, the week on the platform, what changed at the stores they follow, and the scan
box's one-line answer for a store link.

Everything is codes and facts: the app writes the words. People, buyers, delivery agents and
phone numbers are never named or listed here; only stores and companies appear.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, CurrentUserAllowSuspended, DbSession, RedisDep
from app.core.crypto import get_crypto
from app.services.home import HomeService
from app.services.home_feed import store_news, week_stats
from app.services.lookup import LookupService

router = APIRouter(prefix="/api/v1", tags=["home"])


def get_home_service(session: DbSession, redis: RedisDep) -> HomeService:
    return HomeService(session, redis, get_crypto())


Home = Annotated[HomeService, Depends(get_home_service)]


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- shapes ----------

TodoKind = Literal[
    "dispute_turn",
    "dispute_late",
    "dispute_proposal",
    "dispute_evidence",
    "order_confirm",
    "orders_to_ship",
    "rating_unanswered",
    "photo_elsewhere",
]
InfoKind = Literal["claim_published", "claim_verified", "order_received", "proposal_accepted"]
PublicState = Literal["unverified", "final_review", "verified"]


class HomeStoreOut(_Out):
    """A store (the only kind of entity the home names)."""

    profile_id: uuid.UUID
    name: str
    slug: str | None = Field(description="its page on TrustLinkTN (/stores/<slug>), if it has one")
    platform: str | None
    verified: bool = Field(description="its owner proved it (a code on its page, or born here)")


class TodoQuoteOut(_Out):
    """The other side's last entry the reader may read (shortened, see setting home_quote_chars)."""

    side: Literal["claimant", "respondent"] = Field(description="who wrote it")
    text: str
    at: datetime
    proofs: int = Field(description="how many files it carries")


class TodoOut(_Out):
    kind: TodoKind = Field(
        description="dispute_turn: your turn in a dispute; dispute_late: a store can still "
        "answer a claim closed as not answered; dispute_proposal: the other side's open "
        "settlement to accept or refuse; dispute_evidence: a moderator asks you for more "
        "evidence; order_confirm: an order to confirm or to say it arrived (see order_status); "
        "orders_to_ship: confirmed orders not shipped yet (count); rating_unanswered: ratings "
        "without a reply (count); photo_elsewhere: an open 'photo used elsewhere' notice"
    )
    category: Literal["dispute", "orders", "store"] = Field(description="the filter it is under")
    at: datetime = Field(description="when it started to wait for you")
    deadline: datetime | None = Field(description="until when (the other items have none)")
    started_at: datetime | None = Field(description="when that clock started (for the ring)")
    claim_id: uuid.UUID | None
    case_number: str | None = Field(description="the public code, while the dispute is public")
    order_id: uuid.UUID | None
    order_reference: str | None
    rating_id: uuid.UUID | None = Field(description="the newest rating without a reply")
    store: HomeStoreOut | None = Field(
        description="the store it is about: the reported store, the order's store, the store "
        "where your photo appears. null for a delivery company or a number"
    )
    title: str | None = Field(description="a dispute's title, an order's first item")
    quote: TodoQuoteOut | None
    count: int | None = Field(description="orders_to_ship, rating_unanswered: how many")
    order_status: str | None = Field(
        description="order_confirm: pending_confirmation (confirm it) | shipped | delivered "
        "(say whether it arrived)"
    )
    amount: Decimal | None = Field(description="order_confirm: the order's total")
    currency: str | None
    notification_id: uuid.UUID | None = Field(
        description="photo_elsewhere: mark this notification read to close the item"
    )


class InfoOut(_Out):
    kind: InfoKind
    at: datetime
    claim_id: uuid.UUID | None
    case_number: str | None
    order_reference: str | None
    public_state: PublicState | None = Field(
        description='claim_published / claim_verified: unverified ("Non vérifié"), '
        'final_review ("Revue finale") or verified ("Vérifié par un modérateur")'
    )


class TodoCountsOut(_Out):
    all: int
    dispute: int
    orders: int
    store: int


class TodoListOut(_Out):
    items: list[TodoOut] = Field(description="soonest deadline first (none last), then newest")
    info: list[InfoOut] = Field(description="the last days' news that needs nothing, newest first")
    counts: TodoCountsOut = Field(description="how many items, in all and per category")


class DeadlineItemOut(_Out):
    kind: Literal["dispute_first_answer", "dispute_turn"]
    mine: bool = Field(description="you must write (à vous); false: you wait for the other side")
    deadline: datetime
    claim_id: uuid.UUID
    case_number: str | None
    title: str | None


class DeadlineDayOut(_Out):
    date: date
    items: list[DeadlineItemOut] = Field(description="soonest first")


class DeadlinesOut(_Out):
    from_date: date = Field(serialization_alias="from", description="today (Africa/Tunis)")
    to_date: date = Field(serialization_alias="to")
    days: list[DeadlineDayOut] = Field(description="every day of the range, even without items")


class PlatformWeekDayOut(_Out):
    date: date
    filed: int
    resolved: int


class WeekStatsOut(_Out):
    from_date: date = Field(serialization_alias="from", description="the first of the 7 Tunis days")
    to_date: date = Field(serialization_alias="to", description="today (Africa/Tunis)")
    filed: int = Field(description="claims filed in the 7 days, every kind, counted not listed")
    answers_due: int = Field(description="first answers whose time ran out in the 7 days")
    answered_in_time: int = Field(description="of answers_due, how many came in time")
    resolved: int = Field(description="disputes settled by both sides in the 7 days")
    days: list[PlatformWeekDayOut]


class StoreNewsItemOut(_Out):
    store: HomeStoreOut
    kind: Literal["dispute_new", "dispute_answered", "dispute_resolved", "dispute_decided"] = Field(
        description="a dispute went public | the store answered | both sides settled | a "
        "moderator decided"
    )
    case_number: str
    at: datetime


class StoreNewsOut(_Out):
    items: list[StoreNewsItemOut] = Field(description="newest first")


class BriefStoreOut(_Out):
    profile_id: uuid.UUID
    name: str
    slug: str | None
    platform: str | None
    verified: bool
    verification_kind: Literal["social", "native"] | None = Field(
        description='social: "Vérifiée" (a code on its page elsewhere); native: "Vérifiée sur '
        'TrustLinkTN" (a store born here)'
    )


class BriefFactsOut(_Out):
    public_disputes: int = Field(description="public disputes against this store")
    resolved: int = Field(description="settled by both sides")
    unanswered: int = Field(description="no answer from the store yet")


class StoreBriefOut(_Out):
    known: bool = Field(description="TrustLinkTN has something public about it; false: all zeros")
    store: BriefStoreOut | None
    tier: str = Field(
        description="the public evidence tier: no_reports | under_review | under_final_review | "
        "resolved | disputed | single_report | multiple_reports | corroborated"
    )
    facts: BriefFactsOut
    link_unresolved: bool = Field(
        description="a share / short link we could not match: ask for the page address "
        "(known: false does not mean 'nothing on record')"
    )


# ---------- routes ----------


@router.get("/me/todo", response_model=TodoListOut, summary="What I have to do (À vous)")
async def get_my_todo(user: CurrentUserAllowSuspended, svc: Home) -> TodoListOut:
    """Signed in (a suspended account too: it can still answer its disputes). Everything the
    reader must do, across their disputes, orders and store, soonest deadline first, with
    `counts` per category for the filters and `info`: the last days' news that needs nothing.

    A dispute is one item at most: the other side's open settlement (`dispute_proposal`), else
    their turn (`dispute_turn`), a moderator's request for evidence (`dispute_evidence`) or a late
    answer still possible (`dispute_late`). `quote` is the other side's last entry, shortened:
    only a party reads it. The app writes the words from `kind`."""
    return TodoListOut.model_validate(await svc.todo(user))


@router.get("/me/deadlines", response_model=DeadlinesOut, summary="My next days' deadlines")
async def get_my_deadlines(
    user: CurrentUserAllowSuspended,
    svc: Home,
    days: int = Query(default=7, ge=1, le=14, description="how many days, today included"),
) -> DeadlinesOut:
    """Signed in. The next `days` Tunis days with what is due in the reader's open disputes:
    the reported side's first answer (`dispute_first_answer`) and every later turn
    (`dispute_turn`). `mine`: the reader must write; otherwise they wait for the other side. A turn
    already late shows today. Orders join later.

    Errors: `422 invalid_input` (`days` not between 1 and 14)."""
    return DeadlinesOut.model_validate(await svc.deadlines(user, days))


@router.get("/stats/week", response_model=WeekStatsOut, summary="The week on the platform")
async def get_week_stats(session: DbSession, redis: RedisDep) -> WeekStatsOut:
    """Anyone, no sign-in. Counts only for the last 7 Tunis days on the whole platform: claims
    filed, first answers due and answered in time, disputes settled by both sides, and the same
    per day. Nothing is listed. Cached a few minutes (setting `home_week_cache_seconds`)."""
    return WeekStatsOut.model_validate(await week_stats(session, redis))


@router.get(
    "/me/following/stores/news",
    response_model=StoreNewsOut,
    summary="What changed at the stores I follow",
)
async def get_followed_stores_news(
    user: CurrentUser,
    session: DbSession,
    days: int = Query(default=14, ge=1, le=60, description="how far back"),
) -> StoreNewsOut:
    """Signed in. The last `days` days on the public disputes of the stores the reader follows,
    newest first: a dispute went public, the store answered, both sides settled, a moderator
    decided. Public disputes only (a private, pulled-back or dismissed claim never shows).
    Products join later.

    Errors: `422 invalid_input` (`days` not between 1 and 60)."""
    items = await store_news(session, get_crypto(), user, days)
    return StoreNewsOut(items=[StoreNewsItemOut.model_validate(i) for i in items])


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.get(
    "/lookup/store/brief",
    response_model=StoreBriefOut,
    summary="The scan box's one line for a store link",
)
async def get_store_brief(
    request: Request,
    session: DbSession,
    redis: RedisDep,
    q: str = Query(min_length=3, max_length=2048, description="a store link (never a number)"),
) -> StoreBriefOut:
    """Anyone, no sign-in (rate-limited per IP, like the store lookup; logged). The short answer
    for a pasted store link: who it is, whether its owner is verified, its public tier and how
    many public disputes it has. An unknown store, or one with nothing public, answers `known:
    false` with zeros. The full facts are `POST /lookup/store`.

    Errors: `400 not_a_store` (a phone number, a wallet or a WhatsApp link: a number never answers
    in place), `422 invalid_identifier` (not a supported store link), `429 rate_limited`."""
    svc = LookupService(session, redis, get_crypto())
    brief = await svc.store_brief(q, user=None, ip=_ip(request))
    await session.commit()
    return StoreBriefOut.model_validate(brief)
