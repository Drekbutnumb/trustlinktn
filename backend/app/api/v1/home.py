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
from app.api.v1.lookup import ResolvedFromOut, UnresolvedLinkOut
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


DeadlineKind = Literal[
    "dispute_first_answer",
    "dispute_turn",
    "order_confirm",
    "orders_to_hand_over",
    "order_pickup",
    "order_received",
    "order_how_it_went",
]


class DeadlineItemOut(_Out):
    kind: DeadlineKind = Field(
        description="dispute_first_answer: the reported side's first answer; dispute_turn: a "
        "later turn; order_confirm: the store confirms a placed order before it cancels itself; "
        "orders_to_hand_over: the store's confirmed orders not shipped yet (count, today); "
        "order_pickup: the buyer collects a pickup order before it counts as not picked up; "
        "order_received: the buyer says a delivered order arrived (or not) before it counts as "
        "received; order_how_it_went: each side says how it went before the silent side counts "
        "as 'went well'"
    )
    side: Literal["claimant", "respondent", "buyer", "store"] = Field(
        description="your side: of the dispute (claimant, respondent) or of the order"
    )
    mine: bool = Field(description="you must act (à vous); false: you wait for the other side")
    deadline: datetime
    all_day: bool = Field(description="due that day, no hour (the parcels to hand over today)")
    link: str = Field(description="the website path of the page where it is done")
    claim_id: uuid.UUID | None = Field(description="a dispute's (null for an order)")
    case_number: str | None
    title: str | None = Field(description="a dispute's title, an order's first item")
    order_id: uuid.UUID | None
    order_reference: str | None
    store: HomeStoreOut | None = Field(description="the order's store (null for a dispute)")
    count: int | None = Field(description="orders_to_hand_over: how many")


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


class NewsProductOut(_Out):
    id: uuid.UUID
    name: str = Field(description="as the store wrote it")


class StoreNewsItemOut(_Out):
    store: HomeStoreOut
    kind: Literal[
        "dispute_new",
        "dispute_answered",
        "dispute_resolved",
        "dispute_decided",
        "product_new",
        "product_price",
        "product_back",
        "order_milestone",
    ] = Field(
        description="dispute_new: a dispute went public | dispute_answered: the store answered | "
        "dispute_resolved: both sides settled | dispute_decided: a moderator decided | "
        "product_new: products put online that day (count, the newest in product) | "
        "product_price: a new price or a promotion (price_old -> price_new) | product_back: a "
        "product back in stock | order_milestone: the store's finished orders reached `count` "
        "(delivered and received, its facts record's count)"
    )
    at: datetime
    link: str | None = Field(
        description="the website path it opens (a dispute, a product, the store's page); null: "
        "a store without a page on TrustLinkTN"
    )
    case_number: str | None = Field(description="dispute_*: the public code")
    product: NewsProductOut | None = Field(description="product_*")
    count: int | None = Field(
        description="product_new: how many products that day; order_milestone: the Nth"
    )
    price_old: Decimal | None = Field(description="product_price: from")
    price_new: Decimal | None = Field(description="product_price: to")
    currency: str | None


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
        description="a share / short link or a listing we could not match: ask for the page "
        "address (known: false does not mean 'nothing on record')"
    )
    unresolved: UnresolvedLinkOut | None = Field(
        default=None, description="with link_unresolved: why (as in `lookupStore`)"
    )
    resolved_from: ResolvedFromOut | None = Field(
        default=None,
        description="a listing / share link whose public view named its seller: this line is "
        "about that seller's page (as in `lookupStore`)",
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
    (`dispute_turn`); and in the reader's Marché orders, on their own timers: the store's
    confirmation (`order_confirm`), the buyer's pickup (`order_pickup`), "received?"
    (`order_received`) and "how it went" (`order_how_it_went`), plus the store's parcels to hand
    over today (`orders_to_hand_over`, a count). `mine`: the reader must act; otherwise they wait
    for the other side. Something already late shows today. `link` is the page where it is done.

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
    """Signed in. The last `days` days at the stores the reader follows, newest first, at most
    `home_news_max_items`: their public disputes (a dispute went public, the store answered,
    both sides settled, a moderator decided; a private, pulled-back or dismissed claim never
    shows), their Marché products (put online, a new price or a promotion, back in stock; public
    products only) and their finished orders (one line per store: the count it reached). Facts
    only: never a buyer, a number or a mark.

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
