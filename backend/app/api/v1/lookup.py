"""Lookup only: you must know the store link or number. Nothing here lists people."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.core.crypto import get_crypto
from app.services.lookup import BuyerReport, LookupResult, LookupService, SideFacts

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
    reviewed_total: int
    by_type: dict[str, int]
    by_status: dict[str, int]
    by_outcome: dict[str, int]
    # no_reports | under_review | resolved | disputed | single_report |
    # multiple_reports | corroborated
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
            distinct_stores=r.distinct_stores,
            items=[BuyerReportItemOut(**i.__dict__) for i in r.items],
            tier=r.tier,
            orders_delivered_confirmed=r.orders_delivered_confirmed,
            stores_delivered=r.stores_delivered,
            watermark=r.watermark,
        )


class PhotosOut(BaseModel):
    photos_indexed: int  # store photos we have seen and fingerprinted
    also_on_other_stores: int  # of those, how many also appear on other stores
    originals_registered: int  # photos this store registered as its own originals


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
    delivery_agent_report: BuyerReportOut | None = None
    delivery_stats: CarrierStatsOut | None = None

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
            delivery_agent_report=BuyerReportOut.of(r.delivery_report)
            if r.delivery_report
            else None,
            delivery_stats=CarrierStatsOut(**r.delivery_stats.__dict__)
            if r.delivery_stats
            else None,
            photos=PhotosOut(**r.photos.__dict__) if r.photos else None,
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


@router.post("/store", response_model=LookupOut)
async def lookup_store(body: StoreLookupIn, request: Request, svc: Service) -> LookupOut:
    """Public. Paste a store link (Facebook, Instagram, TikTok, Tayara, Marketplace)."""
    result = await svc.store(body.url, user=None, ip=_ip(request))
    await svc.s.commit()
    return LookupOut.of(result)


@router.post("/phone", response_model=LookupOut)
async def lookup_phone(
    body: PhoneLookupIn, request: Request, user: CurrentUser, svc: Service
) -> LookupOut:
    """Signed-in users. Values go in the body, never the URL."""
    result = await svc.phone(body.phone, user=user, ip=_ip(request))
    await svc.s.commit()
    return LookupOut.of(result)


@router.post("/carrier", response_model=LookupOut)
async def lookup_carrier(body: CarrierLookupIn, request: Request, svc: Service) -> LookupOut:
    """Public. Reports against a delivery company + its delivery stats from real orders."""
    result = await svc.carrier(body.carrier, user=None, ip=_ip(request))
    await svc.s.commit()
    return LookupOut.of(result)
