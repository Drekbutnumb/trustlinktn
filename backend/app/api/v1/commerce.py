"""Order book, receipts, ratings, trust cards (signed-in side)."""

import asyncio
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep, require_role
from app.api.v1.lookup import LookupOut
from app.api.v1.public import StoreOut
from app.core.crypto import get_crypto
from app.core.errors import AppError
from app.models.commerce import Order, OrderEvent, StoreRating, TrustCard
from app.models.identity import Identifier, Profile
from app.models.users import User
from app.services import receipts
from app.services.orders import OrderService, buyer_answer, payment_label
from app.services.ownership import OwnershipService
from app.services.ratings import CRITERIA, RatingService, ReviewItem
from app.services.trust_cards import TrustCardService, card_url

router = APIRouter(prefix="/api/v1", tags=["orders, ratings, trust cards"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def get_orders(session: DbSession, redis: RedisDep) -> OrderService:
    return OrderService(session, redis, get_crypto())


Orders = Annotated[OrderService, Depends(get_orders)]


# ---------- schemas ----------


class ItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    size: str | None = Field(default=None, max_length=20)
    color: str | None = Field(default=None, max_length=30)
    qty: int = Field(default=1, ge=1, le=999)
    unit_price: Decimal = Field(ge=0, max_digits=12, decimal_places=3)


class OrderIn(BaseModel):
    store_url: str | None = Field(default=None, max_length=2048, description="if you own several")
    buyer_phone: str = Field(min_length=6, max_length=32)
    items: list[ItemIn] = Field(min_length=1, max_length=50)
    # A code from the payment_methods table (GET /api/v1/reference lists them).
    payment_method: str = Field(default="cod", min_length=1, max_length=16)
    delivery_company: str | None = Field(default=None, max_length=64)
    carrier_code: str | None = Field(default=None, max_length=32, description="e.g. intigo")
    tracking_number: str | None = Field(default=None, max_length=64)
    city: str | None = Field(default=None, max_length=64)
    note: str | None = Field(default=None, max_length=1000)


class EventOut(BaseModel):
    status: str
    note: str | None
    at: datetime


class OrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str
    buyer_phone: str  # masked
    buyer_confirmed: bool
    items: list[dict]
    total: Decimal
    currency: str
    payment_method: str
    delivery_company: str | None
    carrier_code: str | None
    tracking_number: str | None
    city: str | None
    note: str | None
    receipt_number: str | None
    buyer_answer: str | None  # the buyer's word: received | not_received | null
    created_at: datetime


class CreatedOrderOut(BaseModel):
    order: OrderOut
    # Automatic buyer check for this number (same as POST /lookup/phone).
    # null when not available; the order is recorded anyway.
    buyer_check: LookupOut | None
    buyer_check_unavailable: str | None = None  # daily_check_limit | lookups_suspended
    whatsapp_message: str
    whatsapp_link: str  # opens WhatsApp with the message ready to send


class StatusIn(BaseModel):
    status: Literal["confirmed", "shipped", "delivered", "refused", "returned", "cancelled"]
    note: str | None = Field(default=None, max_length=500)
    tracking_number: str | None = Field(default=None, max_length=64)


async def order_out(session, order: Order) -> OrderOut:
    buyer = await session.get(Identifier, order.buyer_identifier_id)
    return OrderOut(
        id=order.id,
        reference=order.reference,
        status=order.status,
        buyer_phone=buyer.display_hint,
        buyer_confirmed=order.buyer_confirmed_at is not None,
        items=order.items,
        total=order.total,
        currency=order.currency,
        payment_method=order.payment_method,
        delivery_company=order.delivery_company,
        carrier_code=order.carrier_code,
        tracking_number=order.tracking_number,
        city=order.city,
        note=order.note,
        receipt_number=order.receipt_number,
        buyer_answer=buyer_answer(order),
        created_at=order.created_at,
    )


# ---------- order book ----------


@router.post("/orders", response_model=CreatedOrderOut, status_code=status.HTTP_201_CREATED)
async def create_order(
    body: OrderIn, request: Request, user: CurrentUser, svc: Orders
) -> CreatedOrderOut:
    """Record an order. The buyer check runs automatically; you get a WhatsApp message
    with a confirmation link to send to the buyer."""
    created = await svc.create(
        user,
        store_url=body.store_url,
        buyer_phone=body.buyer_phone,
        items=[i.model_dump(mode="json") for i in body.items],
        payment_method=body.payment_method,
        delivery_company=body.delivery_company,
        tracking_number=body.tracking_number,
        city=body.city,
        note=body.note,
        ip=_ip(request),
        carrier_code=body.carrier_code,
    )
    text, link = await svc.whatsapp_message(created.order)
    await svc.s.commit()
    return CreatedOrderOut(
        order=await order_out(svc.s, created.order),
        buyer_check=LookupOut.of(created.buyer_check) if created.buyer_check else None,
        buyer_check_unavailable=created.buyer_check_unavailable,
        whatsapp_message=text,
        whatsapp_link=link,
    )


@router.get("/orders", response_model=list[OrderOut])
async def list_orders(
    user: CurrentUser,
    svc: Orders,
    status_filter: str | None = Query(default=None, alias="status"),
    before: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[OrderOut]:
    return [
        await order_out(svc.s, o)
        for o in await svc.list_for_store(user, status_filter, limit, before)
    ]


@router.get("/orders/{order_id}")
async def get_order(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> dict:
    order = await svc.get_for_store(user, order_id)
    history = [
        EventOut(status=e.status, note=e.note, at=e.created_at).model_dump()
        for e in await svc.history(order)
    ]
    return {**(await order_out(svc.s, order)).model_dump(mode="json"), "history": history}


@router.post("/orders/{order_id}/status", response_model=OrderOut)
async def set_status(
    order_id: uuid.UUID, body: StatusIn, user: CurrentUser, svc: Orders
) -> OrderOut:
    order = await svc.set_status(user, order_id, body.status, body.note, body.tracking_number)
    await svc.s.commit()
    return await order_out(svc.s, order)


@router.get("/orders/{order_id}/whatsapp")
async def whatsapp(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> dict[str, str]:
    text, link = await svc.whatsapp_message(await svc.get_for_store(user, order_id))
    return {"message": text, "link": link}


@router.get("/orders/{order_id}/delivery-report-draft")
async def delivery_report_draft(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> dict:
    """Problem with the delivery company (COD not paid back, lost parcel or return...):
    a pre-filled report (add the evidence, then POST /claims)."""
    return await svc.delivery_report_draft(user, order_id)


@router.get("/orders/{order_id}/claim-draft")
async def claim_draft(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> dict:
    """Refused / returned parcel: a pre-filled claim (add the evidence, then POST /claims)."""
    return await svc.claim_draft(user, order_id)


class ReceiptOut(BaseModel):
    receipt_number: str
    pdf_url: str  # short-lived link
    verify_url: str  # printed as a QR code on the receipt


@router.post("/orders/{order_id}/receipt", response_model=ReceiptOut)
async def receipt(
    order_id: uuid.UUID, request: Request, user: CurrentUser, svc: Orders, settings: AppSettings
) -> ReceiptOut:
    order = await svc.get_for_store(user, order_id, lock=True)
    if order.status in ("pending_confirmation", "cancelled"):
        raise AppError("confirm the order first", code="order_not_confirmed")
    store = await svc.s.get_one(Profile, order.store_profile_id)
    number, issued = receipts.issue(order)
    paid = await payment_label(svc.s, order.payment_method)
    ownership = OwnershipService(svc.s, get_crypto())
    verified = any(v.profile.id == store.id for v in await ownership.my_stores(user))
    pdf = await asyncio.to_thread(
        receipts.render_receipt, order, store, number, issued, paid, verified
    )
    key = f"receipts/{order.id}.pdf"
    s3 = request.app.state.s3
    await asyncio.to_thread(
        s3.put_object,
        Bucket=settings.s3_bucket_evidence,
        Key=key,
        Body=pdf,
        ContentType="application/pdf",
    )
    order.receipt_number, order.receipt_issued_at, order.receipt_key = number, issued, key
    svc.s.add(
        OrderEvent(
            order_id=order.id, status=order.status, actor_user_id=user.id, note=f"receipt {number}"
        )
    )
    await svc.s.commit()
    url = request.app.state.s3_public.generate_presigned_url(
        "get_object", Params={"Bucket": settings.s3_bucket_evidence, "Key": key}, ExpiresIn=600
    )
    return ReceiptOut(receipt_number=number, pdf_url=url, verify_url=receipts.verify_url(number))


# ---------- my orders (as a buyer) ----------


class MyOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    store: StoreOut
    status: str
    buyer_confirmed: bool
    buyer_answer: str | None  # received | not_received | null
    delivered: bool  # delivered, or you said received: you can rate the store
    rated: bool
    items: list[dict]
    total: Decimal
    currency: str
    payment_method: str
    delivery_company: str | None
    tracking_number: str | None
    created_at: datetime


async def my_order_out(session, order: Order) -> MyOrderOut:
    store = await session.get_one(Profile, order.store_profile_id)
    rated = await session.scalar(select(StoreRating.id).where(StoreRating.order_id == order.id))
    return MyOrderOut(
        id=order.id,
        reference=order.reference,
        store=StoreOut.of(store),
        status=order.status,
        buyer_confirmed=order.buyer_confirmed_at is not None,
        buyer_answer=buyer_answer(order),
        delivered=order.delivered_at is not None or order.buyer_received_at is not None,
        rated=rated is not None,
        items=order.items,
        total=order.total,
        currency=order.currency,
        payment_method=order.payment_method,
        delivery_company=order.delivery_company,
        tracking_number=order.tracking_number,
        created_at=order.created_at,
    )


class MyOrderDetailOut(MyOrderOut):
    history: list[EventOut]  # statuses and dates (the store's notes stay private)


class MyNotReceivedOut(BaseModel):
    order: MyOrderOut
    claim_draft: dict  # pre-filled claim about the store: add evidence, then POST /claims


@router.get("/me/orders", response_model=list[MyOrderOut])
async def my_orders(
    user: CurrentUser,
    svc: Orders,
    before: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[MyOrderOut]:
    """Orders stores recorded for my phone number, newest first."""
    return [await my_order_out(svc.s, o) for o in await svc.list_for_buyer(user, limit, before)]


@router.get("/me/orders/{order_id}", response_model=MyOrderDetailOut)
async def my_order(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> MyOrderDetailOut:
    order = await svc.buyer_order(user, order_id=order_id, lock=False)
    history = [
        EventOut(status=e.status, note=None, at=e.created_at) for e in await svc.history(order)
    ]
    return MyOrderDetailOut(**(await my_order_out(svc.s, order)).model_dump(), history=history)


@router.post("/me/orders/{order_id}/confirm", response_model=MyOrderOut)
async def my_order_confirm(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> MyOrderOut:
    order = await svc.confirm(user, order_id=order_id)
    await svc.s.commit()
    return await my_order_out(svc.s, order)


@router.post("/me/orders/{order_id}/received", response_model=MyOrderOut)
async def my_order_received(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> MyOrderOut:
    """ "I received it": the order counts as delivered and you can rate the store."""
    order = await svc.mark_received(user, order_id=order_id)
    await svc.s.commit()
    return await my_order_out(svc.s, order)


@router.post("/me/orders/{order_id}/not-received", response_model=MyNotReceivedOut)
async def my_order_not_received(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders
) -> MyNotReceivedOut:
    """ "I didn't receive it": the store sees your answer; you get a claim draft."""
    order, draft = await svc.mark_not_received(user, order_id=order_id)
    await svc.s.commit()
    return MyNotReceivedOut(order=await my_order_out(svc.s, order), claim_draft=draft)


# ---------- ratings ----------


class RatingIn(BaseModel):
    store_url: str | None = Field(default=None, max_length=2048)
    # Proof (exactly one): a delivered order you confirmed (its id from "My orders",
    # or the token of the order link /o/{token}), or a photo of your receipt.
    order_id: uuid.UUID | None = None
    order_token: str | None = Field(default=None, max_length=64)
    evidence_id: uuid.UUID | None = None
    matches_photos: int = Field(ge=1, le=5)
    delivery_time: int = Field(ge=1, le=5)
    communication: int = Field(ge=1, le=5)
    packaging: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


class RatingOut(BaseModel):
    id: uuid.UUID
    status: str  # published | pending (receipt photo checked by a moderator) | rejected
    proof_type: str
    scores: dict[str, int]
    comment: str | None
    store_reply: str | None
    created_at: datetime

    @classmethod
    def of(cls, r: StoreRating) -> "RatingOut":
        return cls(
            id=r.id,
            status=r.status,
            proof_type=r.proof_type,
            scores={c: getattr(r, c) for c in CRITERIA},
            comment=r.comment,
            store_reply=r.store_reply,
            created_at=r.created_at,
        )


class RatingReviewOut(RatingOut):
    """Staff: a receipt-photo rating to check (open the photo with
    GET /moderation/evidence/{proof_evidence_id})."""

    store: StoreOut
    proof_evidence_id: uuid.UUID | None
    order_id: uuid.UUID | None
    order_reference: str | None
    rater_user_id: uuid.UUID

    @classmethod
    def of_item(cls, item: ReviewItem) -> "RatingReviewOut":
        r = item.rating
        return cls(
            **RatingOut.of(r).model_dump(),
            store=StoreOut.of(item.store),
            proof_evidence_id=r.proof_evidence_id,
            order_id=r.order_id,
            order_reference=item.order_reference,
            rater_user_id=r.rater_user_id,
        )


class OwnerRatingOut(RatingOut):
    store: StoreOut


class ReplyIn(BaseModel):
    text: str = Field(min_length=3, max_length=1000)


class DecisionIn(BaseModel):
    decision: Literal["publish", "reject"]
    reason: str = Field(min_length=3, max_length=500)


@router.post("/ratings", response_model=RatingOut, status_code=status.HTTP_201_CREATED)
async def rate(body: RatingIn, user: CurrentUser, session: DbSession) -> RatingOut:
    rating = await RatingService(session, get_crypto()).rate(
        user,
        store_url=body.store_url,
        order_id=body.order_id,
        order_token=body.order_token,
        evidence_id=body.evidence_id,
        scores={c: getattr(body, c) for c in CRITERIA},
        comment=body.comment,
    )
    await session.commit()
    return RatingOut.of(rating)


@router.get("/stores/ratings", response_model=list[OwnerRatingOut])
async def my_store_ratings(
    user: CurrentUser,
    session: DbSession,
    store_url: str | None = Query(default=None, max_length=2048),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[OwnerRatingOut]:
    """Store owner: published ratings of my stores, to reply to them (once each)."""
    ratings = await RatingService(session, get_crypto()).for_owner(user, store_url, limit)
    stores = {}
    out = []
    for r in ratings:
        if r.profile_id not in stores:
            stores[r.profile_id] = StoreOut.of(await session.get_one(Profile, r.profile_id))
        out.append(OwnerRatingOut(**RatingOut.of(r).model_dump(), store=stores[r.profile_id]))
    return out


@router.post("/ratings/{rating_id}/reply", response_model=RatingOut)
async def reply(
    rating_id: uuid.UUID, body: ReplyIn, user: CurrentUser, session: DbSession
) -> RatingOut:
    rating = await RatingService(session, get_crypto()).reply(user, rating_id, body.text)
    await session.commit()
    return RatingOut.of(rating)


@router.get("/moderation/ratings", response_model=list[RatingReviewOut])
async def pending_ratings(_: Staff, session: DbSession) -> list[RatingReviewOut]:
    """Receipt-photo ratings waiting for a check, oldest first."""
    items = await RatingService(session, get_crypto()).review_queue()
    return [RatingReviewOut.of_item(i) for i in items]


@router.post("/moderation/ratings/{rating_id}/decision", response_model=RatingReviewOut)
async def decide_rating(
    rating_id: uuid.UUID, body: DecisionIn, mod: Staff, session: DbSession
) -> RatingReviewOut:
    svc = RatingService(session, get_crypto())
    rating = await svc.decide(mod, rating_id, body.decision == "publish", body.reason)
    await session.commit()
    return RatingReviewOut.of_item(await svc.review_item(rating))


# ---------- trust cards ----------


class CardIn(BaseModel):
    store_url: str | None = Field(default=None, max_length=2048)


class CardOut(BaseModel):
    id: uuid.UUID
    slug: str
    url: str
    qr_url: str  # PNG, e.g. for the store's bio or parcels
    views: int

    @classmethod
    def of(cls, c: TrustCard) -> "CardOut":
        return cls(
            id=c.id,
            slug=c.slug,
            url=card_url(c.slug),
            qr_url=f"/api/v1/public/cards/{c.slug}/qr.png",
            views=c.views,
        )


@router.post("/stores/cards", response_model=CardOut, status_code=status.HTTP_201_CREATED)
async def create_card(
    body: CardIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> CardOut:
    card = await TrustCardService(session, redis, get_crypto()).create(user, body.store_url)
    await session.commit()
    return CardOut.of(card)


@router.get("/stores/cards", response_model=list[CardOut])
async def my_cards(user: CurrentUser, session: DbSession, redis: RedisDep) -> list[CardOut]:
    return [CardOut.of(c) for c in await TrustCardService(session, redis, get_crypto()).mine(user)]


@router.delete("/stores/cards/{card_id}", status_code=204)
async def revoke_card(
    card_id: uuid.UUID, user: CurrentUser, session: DbSession, redis: RedisDep
) -> None:
    await TrustCardService(session, redis, get_crypto()).revoke(user, card_id)
    await session.commit()
