"""Order book, receipts, ratings, trust cards (signed-in side)."""

import asyncio
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep, require_role
from app.api.v1.lookup import LookupOut
from app.api.v1.market_order_schemas import (
    MyNotReceivedOut,
    MyOrderDetailOut,
    MyOrderOut,
    MyOrdersSummaryOut,
    MyReceiptOut,
)
from app.api.v1.market_orders import Buyer
from app.api.v1.public import ClaimDraftOut, OrderItemOut, StoreOut
from app.core.crypto import get_crypto
from app.core.errors import AppError
from app.models.commerce import Order, OrderEvent, StoreRating, TrustCard
from app.models.identity import Identifier, Profile
from app.models.users import User
from app.services import receipts
from app.services.orders import OrderService, buyer_answer, payment_label
from app.services.ownership import OwnershipService
from app.services.ratings import RatingService, ReviewItem
from app.services.reviews.shape import CRITERIA, criteria_of, shape_of, stars_of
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
    name: str = Field(min_length=1, max_length=120, examples=["Robe lin"])
    size: str | None = Field(default=None, max_length=20, examples=["M"])
    color: str | None = Field(default=None, max_length=30, examples=["beige"])
    qty: int = Field(default=1, ge=1, le=999)
    unit_price: Decimal = Field(
        ge=0, max_digits=12, decimal_places=3, description="TND", examples=["45.000"]
    )


class OrderIn(BaseModel):
    store_url: str | None = Field(
        default=None, max_length=2048, description="your store's link, if you own several"
    )
    buyer_phone: str = Field(
        min_length=6,
        max_length=32,
        description="the buyer's number (a buyer check runs on it)",
        examples=["+216 20 123 456"],
    )
    items: list[ItemIn] = Field(min_length=1, max_length=50)
    # A code from the payment_methods table (GET /api/v1/reference lists them).
    payment_method: str = Field(
        default="cod",
        min_length=1,
        max_length=16,
        description="a payment method code (GET /api/v1/reference)",
    )
    delivery_company: str | None = Field(
        default=None, max_length=64, description="free text, when the company isn't listed"
    )
    carrier_code: str | None = Field(
        default=None,
        max_length=32,
        description="a carrier code (GET /api/v1/reference), e.g. intigo",
    )
    channel_code: str | None = Field(
        default=None,
        max_length=32,
        description="where the order was taken: a code of order_channels (GET /api/v1/reference)",
        examples=["facebook"],
    )
    tracking_number: str | None = Field(default=None, max_length=64)
    city: str | None = Field(default=None, max_length=64, examples=["Sfax"])
    note: str | None = Field(default=None, max_length=1000, description="private to the store")


class EventOut(BaseModel):
    status: str
    note: str | None
    at: datetime


class OrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str  # pending_confirmation | confirmed | shipped | delivered | refused | ...
    buyer_phone: str  # masked
    buyer_confirmed: bool
    items: list[OrderItemOut]
    total: Decimal
    currency: str
    payment_method: str
    delivery_company: str | None
    carrier_code: str | None
    channel_code: str | None = None  # where the order was taken (order_channels); null: not said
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
    note: str | None = Field(default=None, max_length=500, description="private to the store")
    tracking_number: str | None = Field(default=None, max_length=64)


class OrderDetailOut(OrderOut):
    history: list[EventOut]  # every status change, oldest first


class WhatsAppMessageOut(BaseModel):
    message: str
    link: str  # opens WhatsApp with the message ready to send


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
        channel_code=order.channel_code,
        carrier_code=order.carrier_code,
        tracking_number=order.tracking_number,
        city=order.city,
        note=order.note,
        receipt_number=order.receipt_number,
        buyer_answer=buyer_answer(order),
        created_at=order.created_at,
    )


# ---------- order book ----------


@router.post(
    "/orders",
    response_model=CreatedOrderOut,
    status_code=status.HTTP_201_CREATED,
    summary="Record an order",
)
async def create_order(
    body: OrderIn, request: Request, user: CurrentUser, svc: Orders
) -> CreatedOrderOut:
    """Verified store owner. Record an order in the order book. The buyer check runs
    automatically (null when not available: daily limit or lookups suspended); you get
    a WhatsApp message with a confirmation link to send to the buyer.

    Errors: `403 store_required`, `422 not_your_store`, `422 own_number`, `422
    invalid_items`, `invalid_payment_method`, `invalid_carrier`, `unknown_channel`,
    `invalid_identifier`, `409 new_store_order_limit` (a store born here: `open_orders_max` open
    orders until `finished_orders_to_unlock` are delivered)."""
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
        channel_code=body.channel_code,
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


@router.get("/orders", response_model=list[OrderOut], summary="My order book")
async def list_orders(
    user: CurrentUser,
    svc: Orders,
    status_filter: str | None = Query(default=None, alias="status", description="one status"),
    before: Annotated[
        datetime | None, Query(description="page: the created_at of the last order you have")
    ] = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[OrderOut]:
    """Signed-in, active user. The orders you recorded, newest first."""
    return [
        await order_out(svc.s, o)
        for o in await svc.list_for_store(user, status_filter, limit, before)
    ]


@router.get("/orders/{order_id}", response_model=OrderDetailOut, summary="One order, with history")
async def get_order(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> dict:
    """The store that recorded it. The order and every status change (with the store's
    notes).

    Errors: `404 not_found`."""
    order = await svc.get_for_store(user, order_id)
    history = [
        EventOut(status=e.status, note=e.note, at=e.created_at).model_dump()
        for e in await svc.history(order)
    ]
    return {**(await order_out(svc.s, order)).model_dump(mode="json"), "history": history}


@router.post(
    "/orders/{order_id}/status", response_model=OrderOut, summary="Change an order's status"
)
async def set_order_status(
    order_id: uuid.UUID, body: StatusIn, user: CurrentUser, svc: Orders
) -> OrderOut:
    """The store that recorded it. Moves the order along (confirmed, shipped, delivered,
    refused, returned, cancelled). Returns the order.

    Errors: `404 not_found`, `400 invalid_transition`."""
    order = await svc.set_status(user, order_id, body.status, body.note, body.tracking_number)
    await svc.s.commit()
    return await order_out(svc.s, order)


@router.get(
    "/orders/{order_id}/whatsapp",
    response_model=WhatsAppMessageOut,
    summary="WhatsApp confirmation message",
)
async def get_order_whatsapp_message(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders
) -> dict[str, str]:
    """The store that recorded it. The message (with the confirmation link) to send to
    the buyer again.

    Errors: `404 not_found`."""
    text, link = await svc.whatsapp_message(await svc.get_for_store(user, order_id))
    return {"message": text, "link": link}


@router.get(
    "/orders/{order_id}/delivery-report-draft",
    response_model=ClaimDraftOut,
    summary="Draft a delivery report from an order",
)
async def get_delivery_report_draft(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> dict:
    """The store that recorded it. Problem with the delivery company (COD not paid
    back, lost parcel or return...): a pre-filled report (add the evidence, then POST
    /claims).

    Errors: `404 not_found`, `400 no_carrier` (no delivery company on the order)."""
    return await svc.delivery_report_draft(user, order_id)


@router.get(
    "/orders/{order_id}/claim-draft",
    response_model=ClaimDraftOut,
    summary="Draft a claim about the buyer",
)
async def get_order_claim_draft(order_id: uuid.UUID, user: CurrentUser, svc: Orders) -> dict:
    """The store that recorded it. Refused / returned parcel: a pre-filled claim about
    the buyer (add the evidence, then POST /claims).

    Errors: `404 not_found`, `400 not_claimable` (only refused or returned orders)."""
    return await svc.claim_draft(user, order_id)


class ReceiptOut(BaseModel):
    receipt_number: str
    pdf_url: str  # short-lived link
    verify_url: str  # printed as a QR code on the receipt


@router.post("/orders/{order_id}/receipt", response_model=ReceiptOut, summary="Issue a receipt")
async def issue_receipt(
    order_id: uuid.UUID, request: Request, user: CurrentUser, svc: Orders, settings: AppSettings
) -> ReceiptOut:
    """The store that recorded it. Renders the PDF receipt (numbered, with a QR code to
    verify it) and returns a short-lived download link.

    Errors: `404 not_found`, `400 order_not_confirmed` (pending or cancelled order)."""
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
# The buyer's schemas (items, one order) live in market_order_schemas.py; the moves only the buyer
# makes on a Marché order (cancel, "comme sur la photo ?", contest) in market_orders.py.

OrdersTab = Literal["all", "to_do", "waiting", "on_the_way", "done"]


@router.get("/me/orders", response_model=list[MyOrderOut], summary="My orders (as a buyer)")
async def list_my_orders(
    user: CurrentUser,
    buyer: Buyer,
    tab: Annotated[
        OrdersTab,
        Query(
            description="all, or one group: to_do (waits for you), waiting (the store confirms or "
            "prepares it), on_the_way (shipped), done"
        ),
    ] = "all",
    q: Annotated[
        str | None,
        Query(max_length=80, description="a product, a store or an order number"),
    ] = None,
    before: Annotated[
        datetime | None, Query(description="page: the created_at of the last order you have")
    ] = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> list[MyOrderOut]:
    """Signed-in, active user. Your orders as a buyer (placed on the Marché, or recorded for your
    phone number by a store), newest first. Each card has the store, the first product and the
    number of lines, the state's name in three languages, the expected day, the total (the lines
    plus the delivery fee: given to the delivery person), the tracking number, the last event and
    `next_action`: `answer_received` (it says delivered: did you get it?), `answer_as_pictured`
    ("comme sur la photo ?"), `confirm` (a store typed this order for your number: confirm it with
    `POST /me/orders/{id}/confirm`), `cancel_possible` (the store has not confirmed yet), or null.
    `confirm_by` is when an unconfirmed Marché order cancels itself; `receipt_number` is set once
    the store issued the receipt.

    The groups (`tab`): `to_do` is what waits for you, `waiting` what waits for the store (to
    confirm or to prepare: not shipped yet), `on_the_way` the shipped ones, `done` is closed orders
    and delivered ones with nothing left to answer. `q` finds a product, a store's name or an
    order number."""
    return await buyer.items(await buyer.page(user, tab=tab, q=q, limit=limit, before=before))


@router.get(
    "/me/orders/summary",
    response_model=MyOrdersSummaryOut,
    summary="The facts above my orders",
)
async def get_my_orders_summary(user: CurrentUser, buyer: Buyer) -> MyOrdersSummaryOut:
    """Signed-in. The counts of the groups (`all`, `to_do`, `waiting`, `on_the_way`, `done`), the
    cash to prepare for the delivery people (confirmed and shipped orders), and the nearest
    expected day."""
    return await buyer.summary(user)


@router.get("/me/orders/{order_id}", response_model=MyOrderDetailOut, summary="One of my orders")
async def get_my_order(order_id: uuid.UUID, user: CurrentUser, buyer: Buyer) -> MyOrderDetailOut:
    """The buyer (the order's phone number). The order as it was placed: its lines (name, options
    and price as they were), what you gave for it (address, name on the parcel, second number: in
    clear, it is yours), the subtotal, the fee and the total, the steps with their dates, the times
    the store displayed your phone, address or record (`contact_views`), and how it went (your
    "comme sur la photo ?" and the store's answer: `theirs` stays null until both show). The status
    history shows dates only: the store's notes stay private.

    Errors: `404 not_found`."""
    return await buyer.detail(await buyer.get(user, order_id))


@router.get(
    "/me/orders/{order_id}/receipt", response_model=MyReceiptOut, summary="The receipt of my order"
)
async def get_my_order_receipt(
    order_id: uuid.UUID, request: Request, user: CurrentUser, buyer: Buyer, settings: AppSettings
) -> MyReceiptOut:
    """The buyer. "Mon reçu": the receipt the store issued for this order (its number, a
    short-lived link to the PDF, the public check of the number). `pdf_url` is null when the
    number exists without a rendered file.

    Errors: `404 not_found`, `404 no_receipt` (the store has not issued it)."""
    order = await buyer.receipt(user, order_id)
    number = order.receipt_number or ""
    url = None
    if order.receipt_key:
        url = request.app.state.s3_public.generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.s3_bucket_evidence, "Key": order.receipt_key},
            ExpiresIn=600,
        )
    return MyReceiptOut(receipt_number=number, pdf_url=url, verify_url=receipts.verify_url(number))


@router.post("/me/orders/{order_id}/confirm", response_model=MyOrderOut, summary="Confirm my order")
async def confirm_my_order(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders, buyer: Buyer
) -> MyOrderOut:
    """The buyer. Confirms the order the store recorded (mutually confirmed order).

    Errors: `404 not_found`, `403 not_the_buyer`, `400 order_cancelled`."""
    order = await svc.confirm(user, order_id=order_id)
    await svc.s.commit()
    return (await buyer.items([order]))[0]


@router.post(
    "/me/orders/{order_id}/received", response_model=MyOrderOut, summary="I received my order"
)
async def mark_my_order_received(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders, buyer: Buyer
) -> MyOrderOut:
    """The buyer. "I received it": the order counts as delivered and you can rate the
    store. For a Marché order, the question "comme sur la photo ?" comes next
    (`POST /me/orders/{id}/as-pictured`).

    Errors: `404 not_found`, `403 not_the_buyer`, `400 invalid_transition`."""
    order = await svc.mark_received(user, order_id=order_id)
    await svc.s.commit()
    return (await buyer.items([order]))[0]


@router.post(
    "/me/orders/{order_id}/not-received",
    response_model=MyNotReceivedOut,
    summary="I didn't receive my order",
)
async def mark_my_order_not_received(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders, buyer: Buyer
) -> MyNotReceivedOut:
    """The buyer. "I didn't receive it": the store sees your answer; you get a
    pre-filled claim about the store.

    Errors: `404 not_found`, `403 not_the_buyer`, `409 already_received`, `400
    invalid_transition`."""
    order, draft = await svc.mark_not_received(user, order_id=order_id)
    await svc.s.commit()
    return MyNotReceivedOut(order=(await buyer.items([order]))[0], claim_draft=draft)


# ---------- ratings ----------


class RatingIn(BaseModel):
    """Proof, exactly one: a delivered order you confirmed (`order_id` from "My orders",
    or `order_token` from the order link /o/{token}), or a receipt photo
    (`evidence_id` + `store_url`)."""

    store_url: str | None = Field(
        default=None, max_length=2048, description="the store's link (receipt photo proof)"
    )
    # Proof (exactly one): a delivered order you confirmed (its id from "My orders",
    # or the token of the order link /o/{token}), or a photo of your receipt.
    order_id: uuid.UUID | None = None
    order_token: str | None = Field(default=None, max_length=64)
    evidence_id: uuid.UUID | None = Field(
        default=None, description="a completed upload: photo of your receipt"
    )
    matches_photos: int = Field(ge=1, le=5, description="1-5: the item matches the photos")
    delivery_time: int = Field(ge=1, le=5, description="1-5")
    communication: int = Field(ge=1, le=5, description="1-5")
    packaging: int = Field(ge=1, le=5, description="1-5")
    comment: str | None = Field(
        default=None,
        max_length=1000,
        description="facts about the order (a comment using label words is hidden)",
    )


class RatingOut(BaseModel):
    id: uuid.UUID
    status: str  # published | pending (receipt photo checked by a moderator) | rejected
    proof_type: str
    shape: Literal["review", "criteria"]  # a review as drawn (stars) | the older four marks
    stars: int  # a review's stars, or the four marks' mean rounded: 1-5
    scores: dict[str, int]  # the older four marks; empty for a review as drawn
    as_described: bool | None  # a review's "comme annoncé ?"; null for the older shape
    comment: str | None
    store_reply: str | None
    created_at: datetime

    @classmethod
    def of(cls, r: StoreRating) -> "RatingOut":
        return cls(
            id=r.id,
            status=r.status,
            proof_type=r.proof_type,
            shape=shape_of(r),
            stars=stars_of(r),
            scores=criteria_of(r) or {},
            as_described=r.as_described,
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
    text: str = Field(min_length=3, max_length=1000, description="the store's public reply")


class RatingDecisionIn(BaseModel):
    decision: Literal["publish", "reject"]
    reason: str = Field(min_length=3, max_length=500)


@router.post(
    "/ratings",
    response_model=RatingOut,
    status_code=status.HTTP_201_CREATED,
    summary="Rate a store",
)
async def rate_store(body: RatingIn, user: CurrentUser, session: DbSession) -> RatingOut:
    """Signed-in, active buyer with proof (see the body). Order proof: published at
    once; receipt photo: `pending` until a moderator checks it. Once per order. This is the older
    four-criteria shape; a review as drawn (stars, comme annoncé, text, photos) is
    `POST /me/orders/{order_id}/review`.

    Errors: `422 proof_required`, `404 not_found` (order or store), `400
    order_not_confirmed`, `400 not_delivered`, `409 already_rated`, `403 own_store`,
    `422 store_required` (which store?), `evidence_invalid`, `receipt_reused`,
    `invalid_score`, `not_a_store`, `invalid_identifier`."""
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


@router.get("/stores/ratings", response_model=list[OwnerRatingOut], summary="Ratings of my stores")
async def list_my_store_ratings(
    user: CurrentUser,
    session: DbSession,
    store_url: str | None = Query(
        default=None, max_length=2048, description="only this store (if you own several)"
    ),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[OwnerRatingOut]:
    """Verified store owner. Published ratings of my stores, to reply to them (once
    each).

    Errors: `403 store_required`, `422 not_your_store`."""
    ratings = await RatingService(session, get_crypto()).for_owner(user, store_url, limit)
    stores = {}
    out = []
    for r in ratings:
        if r.profile_id not in stores:
            stores[r.profile_id] = StoreOut.of(await session.get_one(Profile, r.profile_id))
        out.append(OwnerRatingOut(**RatingOut.of(r).model_dump(), store=stores[r.profile_id]))
    return out


@router.post("/ratings/{rating_id}/reply", response_model=RatingOut, summary="Reply to a rating")
async def reply_to_rating(
    rating_id: uuid.UUID, body: ReplyIn, user: CurrentUser, session: DbSession
) -> RatingOut:
    """Owner of the rated store (verified). One public reply per rating. Returns the
    rating.

    Errors: `404 not_found`, `409 already_replied`."""
    rating = await RatingService(session, get_crypto()).reply(user, rating_id, body.text)
    await session.commit()
    return RatingOut.of(rating)


@router.get("/moderation/ratings", response_model=list[RatingReviewOut], summary="Ratings to check")
async def list_pending_ratings(_: Staff, session: DbSession) -> list[RatingReviewOut]:
    """Moderator or admin. Receipt-photo ratings waiting for a check, oldest first.

    Errors: `403 forbidden`."""
    items = await RatingService(session, get_crypto()).review_queue()
    return [RatingReviewOut.of_item(i) for i in items]


@router.post(
    "/moderation/ratings/{rating_id}/decision",
    response_model=RatingReviewOut,
    summary="Publish or reject a rating",
)
async def decide_rating(
    rating_id: uuid.UUID, body: RatingDecisionIn, mod: Staff, session: DbSession
) -> RatingReviewOut:
    """Moderator or admin (not their own rating). Returns the decided rating.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found` (nothing to
    review)."""
    svc = RatingService(session, get_crypto())
    rating = await svc.decide(mod, rating_id, body.decision == "publish", body.reason)
    await session.commit()
    return RatingReviewOut.of_item(await svc.review_item(rating))


# ---------- trust cards ----------


class CardIn(BaseModel):
    store_url: str | None = Field(
        default=None, max_length=2048, description="your store's link, if you own several"
    )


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


@router.post(
    "/stores/cards",
    response_model=CardOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a trust card",
)
async def create_trust_card(
    body: CardIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> CardOut:
    """Verified store owner. A public, shareable page with live facts about the store
    (link and QR code). Returns the card.

    Errors: `403 store_required`, `422 not_your_store`."""
    card = await TrustCardService(session, redis, get_crypto()).create(user, body.store_url)
    await session.commit()
    return CardOut.of(card)


@router.get("/stores/cards", response_model=list[CardOut], summary="My trust cards")
async def list_my_trust_cards(
    user: CurrentUser, session: DbSession, redis: RedisDep
) -> list[CardOut]:
    """Signed-in, active user. Your cards and their view counts."""
    return [CardOut.of(c) for c in await TrustCardService(session, redis, get_crypto()).mine(user)]


@router.delete("/stores/cards/{card_id}", status_code=204, summary="Revoke a trust card")
async def revoke_trust_card(
    card_id: uuid.UUID, user: CurrentUser, session: DbSession, redis: RedisDep
) -> None:
    """The card's owner. The link stops working. No body.

    Errors: `404 not_found`."""
    await TrustCardService(session, redis, get_crypto()).revoke(user, card_id)
    await session.commit()
