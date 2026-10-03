"""Lookup only: you must know the store link or number. Nothing here lists people."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.core.crypto import get_crypto
from app.services.image_match import PhotoFacts
from app.services.lookup import (
    BuyerReport,
    CarrierSummary,
    LookupResult,
    LookupService,
    SideFacts,
    StoreFacts,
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
    # Under review: count + type only (no details, no verdict).
    under_review_by_type: dict[str, int]
    # Published after automatic evidence checks, waiting for a moderator's final
    # review: count + type only (not counted as reviewed).
    under_final_review: int = 0
    under_final_review_by_type: dict[str, int] = {}
    reviewed_total: int
    by_type: dict[str, int]
    by_status: dict[str, int]
    by_outcome: dict[str, int]
    # no_reports | under_review | under_final_review | resolved | disputed |
    # single_report | multiple_reports | corroborated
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
    reported: bool  # false = not found
    total: int
    distinct_stores: int
    items: list[BuyerReportItemOut]
    tier: str
    orders_delivered_confirmed: int  # positive history: delivered + confirmed by the buyer
    stores_delivered: int
    # Shown on screen with the result; traces leaked screenshots back to the store.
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
    month: str  # YYYY-MM
    type: str
    status: str
    outcome: str | None
    agent_replied: bool


class AgentReportOut(BaseModel):
    """Private report for verified stores about a number as a delivery agent."""

    reported: bool  # false = not found
    total: int
    distinct_reporters: int  # buyers and stores, never who
    items: list[AgentReportItemOut]
    tier: str
    watermark: str  # same code as the buyer report of this lookup (logged)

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

    match: str  # identical | same_photo | similar
    photo_url: str | None = None  # this store's photo (short-lived link)
    other_photo_url: str | None = None  # the earlier copy
    other_store: OtherStoreOut | None = None
    other_first_seen: str | None = None  # ISO date


class PhotosOut(BaseModel):
    photos_indexed: int  # store photos we have seen and fingerprinted
    # of those, how many another store registered as its original no later than we
    # first saw it here (the first store to register a photo is never counted)
    also_on_other_stores: int
    originals_registered: int  # photos this store registered as its own originals
    examples: list[PhotoExampleOut] = []  # a few of those photos, side by side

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

    owner_verified: bool  # badge "Owner verified" (never "trusted")
    # How it was verified: "social" (a code on its page elsewhere, re-checked every 90 days)
    # | "native" (a store born on TrustLinkTN, by its owner's e-mail). null = not verified.
    verification_kind: Literal["social", "native"] | None = None
    verified_since: datetime | None
    first_seen: datetime | None  # first time TrustLinkTN saw this store
    current_handle: str | None
    previous_handles: list[str]  # name-change history, oldest first
    name_changes: int
    # The store's public business number, in full ("+216 22 123 456"), SMS-confirmed
    # by the verified owner. Never the owner's own phone. null = none published.
    business_phone: str | None
    # Response record, on reviewed claims filed by buyers.
    reviewed_claims: int
    answered: int  # the store replied in the thread
    settled: int  # resolved by agreement

    @classmethod
    def of(cls, f: StoreFacts) -> "StoreFactsOut":
        return cls(**f.__dict__, name_changes=len(f.previous_handles))


class RatingsOut(BaseModel):
    count: int
    averages: dict[str, float] | None  # 1-5 per criterion


class CommerceOut(BaseModel):
    orders_delivered_confirmed: int  # delivered and confirmed by the buyer
    distinct_buyers: int
    ratings: RatingsOut


class CarrierStatsOut(BaseModel):
    orders: int  # orders handed to this company by verified stores
    delivered: int
    refused: int
    returned: int
    delivered_rate: float | None  # null until enough orders
    avg_days_to_deliver: float | None
    enough_data: bool


class CarrierLookupIn(BaseModel):
    carrier: str = Field(min_length=2, max_length=32, description="e.g. intigo, first_delivery")


class LookupOut(BaseModel):
    kind: str
    display: str
    claims_by_buyers: SideOut
    # Claims filed by stores about this number as a buyer.
    # Facts: only for the number's owner and staff. null = not allowed to see.
    claims_by_sellers: SideOut | None
    # Verified stores checking a buyer's full number. null = not applicable.
    buyer_report: BuyerReportOut | None
    is_self: bool
    photos: PhotosOut | None
    commerce: CommerceOut | None
    # Delivery: claims against the company (carrier lookups), or against this number
    # as a delivery agent (the agent / staff: facts; verified stores: report).
    claims_as_delivery: SideOut | None = None
    delivery_agent_report: AgentReportOut | None = None
    delivery_stats: CarrierStatsOut | None = None
    # Store lookups: the store's public fact sheet. null for other lookups.
    store: StoreFactsOut | None = None
    # True = a share / short link we couldn't match: ask for the page address
    # (the zeros above mean "nothing matched this link", not "nothing on record").
    link_unresolved: bool = False

    @classmethod
    def of(cls, r: LookupResult) -> "LookupOut":
        return cls(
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
            photos=PhotosOut.of(r.photos) if r.photos else None,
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
async def lookup_store(body: StoreLookupIn, request: Request, svc: Service) -> LookupOut:
    """Public, no sign-in (rate-limited per IP). Paste a store link (Facebook,
    Instagram, TikTok, Tayara, Marketplace, share links). Returns the facts on buyers'
    claims (`claims_by_buyers`: under review / under final review as count + type,
    reviewed claims by type, status and outcome, the evidence tier), the store's fact
    sheet, photo facts and confirmed orders. Never a verdict, never linked numbers; an
    unknown store is all zeros (`link_unresolved` = a share link we couldn't match: ask
    for the page address). Logged.

    Errors: `401 auth_required` (a WhatsApp / phone link: use `lookupPhone`), `422
    invalid_identifier` (not a supported store link), `429 rate_limited`."""
    result = await svc.store(body.url, user=None, ip=_ip(request))
    await svc.s.commit()
    return LookupOut.of(result)


@router.post("/phone", response_model=LookupOut, summary="Look up a phone number")
async def lookup_phone(
    body: PhoneLookupIn, request: Request, user: CurrentUser, svc: Service
) -> LookupOut:
    """Signed-in, active account (rate-limited per day, not for your own number). The
    number goes in the body, never the URL. Everyone sees `claims_by_buyers` (the number
    as a seller). Claims by stores about the number as a buyer, and as a delivery agent:
    facts for the number's owner (`is_self`) and staff; verified stores get the private
    `buyer_report` / `delivery_agent_report` (reviewed claims only, watermarked, logged);
    everyone else: null. Unknown number = all zeros.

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
    claims: SideOut  # claims filed against the company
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
