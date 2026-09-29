"""Public pages' data (no sign-in unless stated): order confirmation, receipt
verification, trust cards. The web app renders them at /o/, /r/ and /c/."""

from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.lookup import CommerceOut, PhotosOut, RatingsOut, SideOut
from app.core.crypto import get_crypto
from app.core.rate_limit import hit
from app.models.commerce import Order
from app.models.identity import Profile
from app.services.orders import OrderService
from app.services.receipts import qr_png
from app.services.trust_cards import TrustCardService, card_url

router = APIRouter(prefix="/api/v1/public", tags=["public pages"])


class StoreOut(BaseModel):
    platform: str
    handle: str | None
    url: str


# ---------- order confirmation (link in the WhatsApp message) ----------


class PublicOrderOut(BaseModel):
    reference: str
    store: StoreOut
    items: list[dict]
    total: Decimal
    currency: str
    payment_method: str
    delivery_company: str | None
    status: str
    buyer_confirmed: bool


async def _public_order(session, order: Order) -> PublicOrderOut:
    store = await session.get_one(Profile, order.store_profile_id)
    return PublicOrderOut(
        reference=order.reference,
        store=StoreOut(platform=store.platform_code, handle=store.current_handle, url=store.url),
        items=order.items,
        total=order.total,
        currency=order.currency,
        payment_method=order.payment_method,
        delivery_company=order.delivery_company,
        status=order.status,
        buyer_confirmed=order.buyer_confirmed_at is not None,
    )


@router.get("/orders/{token}", response_model=PublicOrderOut)
async def public_order(token: str, session: DbSession, redis: RedisDep) -> PublicOrderOut:
    """What the buyer sees when opening the link (never the buyer's own data)."""
    order = await OrderService(session, redis, get_crypto()).by_token(token)
    return await _public_order(session, order)


@router.post("/orders/{token}/confirm", response_model=PublicOrderOut)
async def confirm_order(
    token: str, user: CurrentUser, session: DbSession, redis: RedisDep
) -> PublicOrderOut:
    """Signed in with the order's phone number: the order becomes mutually confirmed."""
    order = await OrderService(session, redis, get_crypto()).confirm(user, token)
    await session.commit()
    return await _public_order(session, order)


# ---------- receipt verification (QR code on the receipt) ----------


class ReceiptCheckOut(BaseModel):
    valid: bool
    receipt_number: str
    store: StoreOut | None = None
    issued_at: datetime | None = None
    total: Decimal | None = None
    items: int | None = None
    order_status: str | None = None


@router.get("/receipts/{number}", response_model=ReceiptCheckOut)
async def verify_receipt(number: str, session: DbSession) -> ReceiptCheckOut:
    order = await session.scalar(select(Order).where(Order.receipt_number == number))
    if order is None:
        return ReceiptCheckOut(valid=False, receipt_number=number)
    store = await session.get_one(Profile, order.store_profile_id)
    return ReceiptCheckOut(
        valid=True,
        receipt_number=number,
        store=StoreOut(platform=store.platform_code, handle=store.current_handle, url=store.url),
        issued_at=order.receipt_issued_at,
        total=order.total,
        items=sum(i["qty"] for i in order.items),
        order_status=order.status,
    )


# ---------- trust cards ----------


class PublicCardOut(BaseModel):
    store: StoreOut
    badge: str = "owner verified"  # never "trusted"
    verified_since: datetime
    verified_until: datetime
    owner_phone: str  # masked
    other_stores: list[StoreOut]
    name_changes: int
    claims_by_buyers: SideOut
    photos: PhotosOut
    commerce: CommerceOut
    views: int
    generated_at: datetime  # live: this page is built at every view
    url: str


class CheckIn(BaseModel):
    value: str = Field(
        min_length=3, max_length=2048, description="number or link you're chatting with"
    )


@router.get("/cards/{slug}", response_model=PublicCardOut)
async def trust_card(slug: str, session: DbSession, redis: RedisDep) -> PublicCardOut:
    v = await TrustCardService(session, redis, get_crypto()).view(slug)
    await session.commit()
    s = v.store
    return PublicCardOut(
        store=StoreOut(platform=s.platform_code, handle=s.current_handle, url=s.url),
        verified_since=v.verified_since,
        verified_until=v.valid_until,
        owner_phone=v.owner_phone,
        other_stores=[
            StoreOut(platform=o.platform_code, handle=o.current_handle, url=o.url)
            for o in v.other_stores
        ],
        name_changes=v.name_changes,
        claims_by_buyers=SideOut.of(v.claims),
        photos=PhotosOut(**v.photos.__dict__),
        commerce=CommerceOut(
            orders_delivered_confirmed=v.commerce.orders_delivered_confirmed,
            distinct_buyers=v.commerce.distinct_buyers,
            ratings=RatingsOut(**v.commerce.ratings.__dict__),
        ),
        views=v.card.views,
        generated_at=v.generated_at,
        url=card_url(v.card.slug),
    )


@router.post("/cards/{slug}/check")
async def check_really_them(
    slug: str, body: CheckIn, request: Request, session: DbSession, redis: RedisDep
) -> dict[str, bool]:
    """ "Check it's really them": match / no match, never which number it is."""
    ip = request.client.host if request.client else "unknown"
    await hit(redis, f"cardcheck:{get_crypto().hmac('ip', ip).hex()[:32]}", 30, 3600)
    match = await TrustCardService(session, redis, get_crypto()).check(slug, body.value)
    return {"match": match}


@router.get("/cards/{slug}/qr.png")
async def card_qr(slug: str, session: DbSession, redis: RedisDep) -> Response:
    await TrustCardService(session, redis, get_crypto())._active(slug)  # 404 if not active
    return Response(qr_png(card_url(slug)), media_type="image/png")
