import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, DbSession, OptionalUser, RedisDep
from app.core.crypto import get_crypto
from app.services.checks import ChecksService, SinceLastCheck
from app.services.image_match import PhotoFacts
from app.services.lookalike.service import LookalikeMatch
from app.services.lookup import (
    BuyerReport,
    CarrierSummary,
    LookupResult,
    LookupService,
    ReportRow,
    SideFacts,
    StoreFacts,
    TimelineEvent,
)

router = APIRouter(prefix="/api/v1/lookup", tags=["lookup"])


def get_lookup_service(session: DbSession, redis: RedisDep) -> LookupService:
    return LookupService(session, redis, get_crypto())


Service = Annotated[LookupService, Depends(get_lookup_service)]


class StoreLookupIn(BaseModel):
    url: str = Field(min_length=3, max_length=2048)


class PhoneLookupIn(BaseModel):
    phone: str = Field(min_length=6, max_length=32)


class SideOut(BaseModel):
    under_review: int
    under_review_by_type: dict[str, int]
    under_final_review: int = 0
    under_final_review_by_type: dict[str, int] = {}
    reviewed_total: int
    by_type: dict[str, int]
    by_status: dict[str, int]
    by_outcome: dict[str, int]
    tier: str

    @classmethod
    def of(cls, f: SideFacts) -> "SideOut":
        return cls(**f.__dict__)


class BuyerReportItemOut(BaseModel):
    month: str
    type: str
    status: str
    outcome: str | None
    buyer_replied: bool


class BuyerReportOut(BaseModel):
    reported: bool
    total: int
    distinct_stores: int
    items: list[BuyerReportItemOut]
    tier: str
    orders_delivered_confirmed: int
    stores_delivered: int
    watermark: str

    @classmethod
    def of(cls, r: BuyerReport) -> "BuyerReportOut":
        return cls(
            reported=r.reported,
            total=r.total,
            distinct_stores=r.distinct_reporters,
            items=[BuyerReportItemOut(**i.__dict__) for i in r.items],
            tier=r.tier,
            orders_delivered_confirmed=r.orders_delivered_confirmed,
            stores_delivered=r.stores_delivered,
            watermark=r.watermark,
        )


class AgentReportItemOut(BaseModel):
    month: str
    type: str
    status: str
    outcome: str | None
    agent_replied: bool


class AgentReportOut(BaseModel):
    """Private report for verified stores about a number as a delivery agent."""

    reported: bool
    total: int
    distinct_reporters: int
    items: list[AgentReportItemOut]
    tier: str
    watermark: str

    @classmethod
    def of(cls, r: BuyerReport) -> "AgentReportOut":
        return cls(
            reported=r.reported,
            total=r.total,
            distinct_reporters=r.distinct_reporters,
            items=[
                AgentReportItemOut(
                    month=i.month,
                    type=i.type,
                    status=i.status,
                    outcome=i.outcome,
                    agent_replied=i.buyer_replied,
                )
                for i in r.items
            ],
            tier=r.tier,
            watermark=r.watermark,
        )


class OtherStoreOut(BaseModel):
    platform: str | None = None
    handle: str | None = None
    url: str | None = None


class PhotoExampleOut(BaseModel):
    """One photo of this store also seen elsewhere: our copy of both photos."""

    match: str
    photo_url: str | None = None
    other_photo_url: str | None = None
    other_store: OtherStoreOut | None = None
    other_first_seen: str | None = None


class PhotosOut(BaseModel):
    photos_indexed: int
    also_on_other_stores: int
    originals_registered: int
    examples: list[PhotoExampleOut] = []

    @classmethod
    def of(cls, p: PhotoFacts) -> "PhotosOut":
        return cls(
            photos_indexed=p.photos_indexed,
            also_on_other_stores=p.also_on_other_stores,
            originals_registered=p.originals_registered,
            examples=[PhotoExampleOut(**e) for e in getattr(p, "examples", None) or []],
        )


class StoreFactsOut(BaseModel):
    """Public fact sheet of a store. Facts only, never a verdict."""

    owner_verified: bool
    verification_kind: Literal["social", "native"] | None = None
    verified_since: datetime | None
    first_seen: datetime | None
    current_handle: str | None
    previous_handles: list[str]
    name_changes: int
    business_phone: str | None
    reviewed_claims: int
    answered: int
    settled: int
    profile_id: uuid.UUID | None = None
    name: str | None = Field(
        default=None, description="the name the public disputes show: its own, else its handle"
    )

    @classmethod
    def of(cls, f: StoreFacts) -> "StoreFactsOut":
        return cls(**f.__dict__, name_changes=len(f.previous_handles))


ReportState = Literal["under_review", "unverified", "final_review", "verified"]
TimelineKind = Literal[
    "first_seen",
    "owner_verified",
    "name_change",
    "first_report",
    "first_public_dispute",
    "resolved",
    "decided",
]
ChangeKind = Literal[
    "new_reports", "new_under_review", "answered", "settled", "new_orders", "tier_changed"
]


class ReportRowOut(BaseModel):
    """One report on a store or a delivery company: a fact about the claim, never who filed it,
    never its text or evidence. Under review: only the type and the month."""

    type: str | None = Field(description="the claim type; null = not classified yet")
    state: ReportState = Field(
        description="under_review: waiting to be seen (greyed, no link); unverified (Non vérifié) "
        "and final_review (Revue finale): published, weight 0; verified: a moderator confirmed it"
    )
    status: str = Field(
        description="awaiting_response | disputed | resolved_by_agreement | unanswered | "
        "closed_by_moderation (submitted while under review)"
    )
    outcome: str | None = Field(description="how it ended (a fact); null while under review")
    month: str = Field(description="YYYY-MM of the incident", examples=["2026-09"])
    case_number: str | None = Field(
        description="only a public dispute: its page, /disputes/<case_number>"
    )

    @classmethod
    def of(cls, r: ReportRow) -> "ReportRowOut":
        return cls(**r.__dict__)


class LookupTimelineEventOut(BaseModel):
    """A dated fact. `values` by kind: owner_verified {kind: social | native}; name_change
    {from, to: handles}; first_report {month}; first_public_dispute {case_number}; resolved and
    decided {outcome, case_number?}. A claim that is not a public dispute only gives a month."""

    kind: TimelineKind
    at: datetime
    values: dict[str, str]

    @classmethod
    def of(cls, e: TimelineEvent) -> "LookupTimelineEventOut":
        return cls(**e.__dict__)


class ChangeOut(BaseModel):
    kind: ChangeKind
    n: int = Field(description="how many are new (1 for tier_changed)")


class SinceLastCheckOut(BaseModel):
    """What changed at this store since you last checked it (you are signed in)."""

    checked_at: datetime = Field(description="your last check of this store")
    changes: list[ChangeOut] = Field(description="empty: nothing new")

    @classmethod
    def of(cls, s: SinceLastCheck) -> "SinceLastCheckOut":
        return cls(checked_at=s.checked_at, changes=[ChangeOut(**c.__dict__) for c in s.changes])


class RatingsOut(BaseModel):
    count: int
    averages: dict[str, float] | None
    average: float | None


class CommerceOut(BaseModel):
    orders_delivered_confirmed: int = Field(
        description="finished orders: delivered and received by the buyer (the facts "
        "record's count, commerce_facts.finished_sql)"
    )
    distinct_buyers: int
    ratings: RatingsOut


class CarrierStatsOut(BaseModel):
    orders: int
    delivered: int
    refused: int
    returned: int
    delivered_rate: float | None
    avg_days_to_deliver: float | None
    enough_data: bool


class CarrierLookupIn(BaseModel):
    carrier: str = Field(min_length=2, max_length=32, description="e.g. intigo, first_delivery")


class ResolvedFromOut(BaseModel):
    """The pasted link was a marketplace listing (or a share link): its public view (no login)
    names the seller's own page, and the report is that page's, the same facts as its link."""

    model_config = ConfigDict(from_attributes=True)

    platform: str
    listing_url: str = Field(description="the listing as TrustLinkTN opened it")
    seller_url: str = Field(
        description="the seller's own page the listing's public view names: the report is "
        "about it (share it, file a claim or add a receipt with this link)"
    )
    seller_name: str | None = Field(
        description="the business name the listing shows (a Tayara shop, a Facebook Page); "
        "null for a person's profile (never kept)"
    )
    found_at: datetime = Field(description="when TrustLinkTN read the listing (kept a while)")


UnresolvedReason = Literal[
    "short_link", "not_allowed", "not_read", "seller_hidden", "no_shop", "gone"
]


class UnresolvedLinkOut(BaseModel):
    """Why a listing or a share link was not matched to a store (facts; the app says what to
    paste instead)."""

    model_config = ConfigDict(from_attributes=True)

    reason: UnresolvedReason = Field(
        description="short_link: a short link of a platform TrustLinkTN does not open; "
        "not_allowed: the platform's robots.txt does not allow automatic reading (Facebook); "
        "not_read: the public page could not be read just now; seller_hidden: the listing's "
        "public view does not show its seller; no_shop: the listing is not a shop's (Tayara: a "
        "private seller, check the number instead); gone: the listing no longer exists"
    )
    platform: str
    listing: bool = Field(description="a marketplace listing (false: a share / short link)")


class LookalikeOut(BaseModel):
    """A verified store whose name looks like the page checked, and that this page is not linked
    to (not the same page, not in the same identity group). A fact about two names, never a
    verdict on the page checked."""

    platform: str
    handle: str | None = None
    name: str | None = Field(default=None, description="the verified store's own name, if any")
    verification_kind: Literal["social", "native"]
    store_slug: str | None = Field(
        default=None, description="its page on TrustLinkTN (`/stores/<slug>`), if it has one"
    )
    url: str = Field(description="the verified store's own page")

    @classmethod
    def of(cls, m: LookalikeMatch) -> "LookalikeOut":
        p = m.page
        return cls(
            platform=p.platform,
            handle=p.handle,
            name=p.name,
            verification_kind="native" if p.verification_kind == "native" else "social",
            store_slug=p.slug,
            url=p.url,
        )


class LookupViewerOut(BaseModel):
    following: bool = Field(description="you follow this store (PUT / DELETE /stores/{id}/follow)")


class BeforeYouOut(BaseModel):
    """Your own number only: reports about it filed before your account proved the number
    (recycled numbers). You are not their respondent: counts only, no text, no file."""

    count: int = Field(description="reports dated before you had this number")
    since: date = Field(description="when your account proved this number (sign-up or change)")


class LookupOut(BaseModel):
    kind: str
    display: str
    claims_by_buyers: SideOut
    claims_by_sellers: SideOut | None
    buyer_report: BuyerReportOut | None
    is_self: bool
    photos: PhotosOut | None
    commerce: CommerceOut | None
    claims_as_delivery: SideOut | None = None
    delivery_agent_report: AgentReportOut | None = None
    delivery_stats: CarrierStatsOut | None = None
    store: StoreFactsOut | None = None
    link_unresolved: bool = False
    unresolved: UnresolvedLinkOut | None = None
    resolved_from: ResolvedFromOut | None = None
    reports: list[ReportRowOut] = []
    timeline: list[LookupTimelineEventOut] = []
    since_last_check: SinceLastCheckOut | None = None
    viewer: LookupViewerOut | None = Field(
        default=None,
        description="store lookups, signed in, of a store TrustLinkTN names (`store.profile_id`): "
        "the reader's own state (the follow button starts from it); null otherwise",
    )
    before_you: BeforeYouOut | None = Field(
        default=None,
        description="your own number (`is_self`): the reports dated before you had it; null "
        "for anyone else's number",
    )
    lookalikes: list[LookalikeOut] = Field(
        default=[],
        description="store lookups of a page that is not verified: verified stores whose name "
        "or handle looks like this page's and that it is not linked to (at most "
        "`lookalike_shown_max`); empty otherwise",
    )

    @classmethod
    def of(cls, r: LookupResult) -> "LookupOut":
        return cls(
            lookalikes=[LookalikeOut.of(m) for m in r.lookalikes],
            kind=r.kind,
            display=r.display,
            claims_by_buyers=SideOut.of(r.seller_side),
            claims_by_sellers=SideOut.of(r.buyer_side) if r.buyer_side else None,
            buyer_report=BuyerReportOut.of(r.buyer_report) if r.buyer_report else None,
            is_self=r.is_self,
            claims_as_delivery=SideOut.of(r.delivery_side) if r.delivery_side else None,
            delivery_agent_report=AgentReportOut.of(r.delivery_report)
            if r.delivery_report
            else None,
            delivery_stats=CarrierStatsOut(**r.delivery_stats.__dict__)
            if r.delivery_stats
            else None,
            store=StoreFactsOut.of(r.store) if r.store else None,
            link_unresolved=r.link_unresolved,
            unresolved=UnresolvedLinkOut.model_validate(r.unresolved) if r.unresolved else None,
            resolved_from=ResolvedFromOut.model_validate(r.resolved_from)
            if r.resolved_from
            else None,
            reports=[ReportRowOut.of(row) for row in r.reports],
            timeline=[LookupTimelineEventOut.of(e) for e in r.timeline],
            since_last_check=SinceLastCheckOut.of(r.since_last_check)
            if r.since_last_check
            else None,
            viewer=LookupViewerOut(following=r.viewer_following)
            if r.viewer_following is not None
            else None,
            photos=PhotosOut.of(r.photos) if r.photos else None,
            before_you=BeforeYouOut(count=r.before_you.count, since=r.before_you.since)
            if r.before_you
            else None,
            commerce=CommerceOut(
                orders_delivered_confirmed=r.commerce.orders_delivered_confirmed,
                distinct_buyers=r.commerce.distinct_buyers,
                ratings=RatingsOut(**r.commerce.ratings.__dict__),
            )
            if r.commerce
            else None,
        )


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("/store", response_model=LookupOut, summary="Look up a store")
async def lookup_store(
    body: StoreLookupIn, request: Request, user: OptionalUser, svc: Service
) -> LookupOut:
    """Public, no sign-in (rate-limited per IP). Paste a store link (Facebook,
    Instagram, TikTok, Tayara, Marketplace, share links). A marketplace listing (Facebook
    Marketplace, a Tayara annonce) or a share link: TrustLinkTN reads its public view (no login,
    robots.txt obeyed, a few seconds at most, cached) and, when it names the seller's own page,
    answers for that page (`resolved_from`); otherwise `link_unresolved` with why
    (`unresolved`: Facebook does not allow automatic reading, so its listings stay unresolved:
    paste the seller's profile link). Returns the facts on buyers'
    claims (`claims_by_buyers`: under review / under final review as count + type,
    reviewed claims by type, status and outcome, the evidence tier), the store's fact
    sheet (with its `profile_id` and `name` once it has something public), the reports as
    rows (`reports`), the dated facts (`timeline`), photo facts and confirmed orders. Never a
    verdict, never linked numbers; an unknown store is all zeros (`link_unresolved` = a share
    link we couldn't match: ask for the page address). A page that is not verified whose
    name looks like a verified store's it is not linked to gets that store in `lookalikes`
    (names compared with dots, underscores, digit endings and look-alike letters folded; the
    check is counted for the store's weekly notice). Logged.
    Signed in (send the token): the check is kept as your last result for that store (private to
    you: `GET /me/checks`) and `since_last_check` says what changed since the one before.
    Errors: `401 auth_required` (a WhatsApp / phone link: use `lookupPhone`), `422
    invalid_identifier` (not a supported store link), `429 rate_limited`."""
    result = await svc.store(body.url, user=user, ip=_ip(request))
    await svc.s.commit()
    return LookupOut.of(result)


class ShareIn(BaseModel):
    q: str = Field(min_length=3, max_length=2048, description="the store's link")


class ShareOut(BaseModel):
    code: str = Field(description="the short code of this store's shared report")
    url: str = Field(description="where it opens in the web app: <public base>/check/s/<code>")


@router.post("/store/share", response_model=ShareOut, summary="Share a store's report")
async def share_store(body: ShareIn, request: Request, session: DbSession, redis: RedisDep):
    """Signed in or not (rate-limited per IP). The short code and web address of a store's
    shareable report: one code per store, the same every time. The page behind it is the
    neutral preview (`GET /public/checks/{code}`): no evidence, no person. Only stores can be
    shared.
    Errors: `400 not_a_store` (a phone number, a wallet or a WhatsApp link: a number can never
    be shared), `404 store_unknown` (unknown, or nothing public on this store yet), `422
    invalid_identifier`, `429 rate_limited`."""
    shared = await ChecksService(session, redis, get_crypto()).share(body.q, ip=_ip(request))
    await session.commit()
    return ShareOut(code=shared.code, url=shared.url)


@router.post("/phone", response_model=LookupOut, summary="Look up a phone number")
async def lookup_phone(
    body: PhoneLookupIn, request: Request, user: CurrentUser, svc: Service
) -> LookupOut:
    """Signed-in, active account (rate-limited per day, not for your own number). The
    number goes in the body, never the URL. Everyone sees `claims_by_buyers` (the number
    as a seller). Claims by stores about the number as a buyer, and as a delivery agent:
    facts for the number's owner (`is_self`) and staff; verified stores get the private
    `buyer_report` / `delivery_agent_report` (reviewed claims only, watermarked, logged);
    everyone else: null. Unknown number = all zeros. Your own number also says how many
    reports date from before your account proved it (`before_you`, counts only).
    Errors: `401 unauthorized`, `403 account_inactive`, `403 lookups_suspended`, `422
    invalid_identifier` (not a phone number), `429 rate_limited`."""
    result = await svc.phone(body.phone, user=user, ip=_ip(request))
    await svc.s.commit()
    return LookupOut.of(result)


@router.post("/carrier", response_model=LookupOut, summary="Look up a delivery company")
async def lookup_carrier(body: CarrierLookupIn, request: Request, svc: Service) -> LookupOut:
    """Public, no sign-in (rate-limited per IP). Claims against a delivery company
    (`claims_as_delivery`) + its delivery stats from real orders (`delivery_stats`).
    Companies only: individual delivery agents are never public. Codes: `listCarriers`.
    Errors: `404 not_found` (unknown or inactive company), `429 rate_limited`."""
    result = await svc.carrier(body.carrier, user=None, ip=_ip(request))
    await svc.s.commit()
    return LookupOut.of(result)


class CarrierOut(BaseModel):
    code: str
    name: str
    website: str | None
    claims: SideOut
    stats: CarrierStatsOut

    @classmethod
    def of(cls, c: CarrierSummary) -> "CarrierOut":
        return cls(
            code=c.code,
            name=c.name,
            website=c.website,
            claims=SideOut.of(c.claims),
            stats=CarrierStatsOut(**c.stats.__dict__),
        )


@router.get("/carriers", response_model=list[CarrierOut], summary="Delivery companies")
async def list_carriers(svc: Service) -> list[CarrierOut]:
    """Public, no sign-in. Every active delivery company with the facts on claims
    against it and its delivery stats. Companies only: individual delivery agents are
    never listed or public.
    Errors: none specific."""
    return [CarrierOut.of(c) for c in await svc.carriers()]
