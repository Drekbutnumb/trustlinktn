"""Lookup only: you must know the store link or number. Nothing here lists people."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.core.crypto import get_crypto
from app.services.lookup import LookupResult, LookupService, SideFacts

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

    @classmethod
    def of(cls, f: SideFacts) -> "SideOut":
        return cls(**f.__dict__)


class LookupOut(BaseModel):
    kind: str
    display: str
    claims_by_buyers: SideOut
    # Claims filed by stores about this number as a buyer.
    # Facts: only for the number's owner and staff. null = not allowed to see.
    claims_by_sellers: SideOut | None
    # Verified stores only: true = reported, false = not found. null = not applicable.
    buyer_reported: bool | None
    is_self: bool

    @classmethod
    def of(cls, r: LookupResult) -> "LookupOut":
        return cls(
            kind=r.kind,
            display=r.display,
            claims_by_buyers=SideOut.of(r.seller_side),
            claims_by_sellers=SideOut.of(r.buyer_side) if r.buyer_side else None,
            buyer_reported=r.buyer_reported,
            is_self=r.is_self,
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
