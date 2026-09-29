"""Public pages' data (no sign-in unless stated): order confirmation, receipt
verification, trust cards, a store's ratings. The web app renders them at /o/, /r/ and /c/."""

import asyncio
import uuid
from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.lookup import CommerceOut, PhotosOut, RatingsOut, SideOut
from app.core.crypto import get_crypto
from app.core.rate_limit import hit
from app.models.commerce import Order, StoreRating
from app.models.identity import Profile
from app.services.orders import OrderService, buyer_answer
from app.services.ratings import CRITERIA, RatingService, uses_label_words
from app.services.receipts import qr_png
from app.services.settings import get_setting
from app.services.trust_cards import TrustCardService, card_url, render_story

router = APIRouter(prefix="/api/v1/public", tags=["public pages"])


class StoreOut(BaseModel):
    platform: str
    handle: str | None
    url: str

    @classmethod
    def of(cls, p: Profile) -> "StoreOut":
        return cls(platform=p.platform_code, handle=p.current_handle, url=p.url)


# ---------- a store's ratings (public: never who rated) ----------


class PublicRatingOut(BaseModel):
    id: uuid.UUID  # the owner replies with it (POST /ratings/{id}/reply)
    month: str  # YYYY-MM
    proof_type: str  # order (from the order book) | receipt_photo (checked by a moderator)
    scores: dict[str, int]
    comment: str | None
    comment_hidden: bool  # the comment used a label word: not shown, the scores stay
    store_reply: str | None
    store_reply_hidden: bool


async def public_ratings(session, ratings: list[StoreRating]) -> list[PublicRatingOut]:
    words = await get_setting(session, "label_words")
    out = []
    for r in ratings:
        hide_c = uses_label_words(r.comment, words)
        hide_r = uses_label_words(r.store_reply, words)
        out.append(
            PublicRatingOut(
                id=r.id,
                month=f"{r.created_at:%Y-%m}",
                proof_type=r.proof_type,
                scores={c: getattr(r, c) for c in CRITERIA},
                comment=None if hide_c else r.comment,
                comment_hidden=hide_c,
                store_reply=None if hide_r else r.store_reply,
                store_reply_hidden=hide_r,
            )
        )
    return out


@router.get("/stores/ratings", response_model=list[PublicRatingOut])
async def store_ratings(
    session: DbSession,
    url: str = Query(min_length=3, max_length=2048, description="the store's link"),
    before: datetime | None = None,
    limit: int = Query(default=20, ge=1, le=50),
) -> list[PublicRatingOut]:
    """Published ratings of this store, newest first (with the store's replies)."""
    ratings = await RatingService(session, get_crypto()).public_list(url, limit, before)
    return await public_ratings(session, ratings)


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
    buyer_answer: str | None  # received | not_received | null (not answered yet)
    delivered: bool  # delivered, or the buyer said received: the buyer can rate
    rated: bool


async def _public_order(session, order: Order) -> PublicOrderOut:
    store = await session.get_one(Profile, order.store_profile_id)
    rated = await session.scalar(select(StoreRating.id).where(StoreRating.order_id == order.id))
    return PublicOrderOut(
        reference=order.reference,
        store=StoreOut.of(store),
        items=order.items,
        total=order.total,
        currency=order.currency,
        payment_method=order.payment_method,
        delivery_company=order.delivery_company,
        status=order.status,
        buyer_confirmed=order.buyer_confirmed_at is not None,
        buyer_answer=buyer_answer(order),
        delivered=order.delivered_at is not None or order.buyer_received_at is not None,
        rated=rated is not None,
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


@router.post("/orders/{token}/received", response_model=PublicOrderOut)
async def order_received(
    token: str, user: CurrentUser, session: DbSession, redis: RedisDep
) -> PublicOrderOut:
    """Signed in with the order's number: "I received it" (then you can rate the store)."""
    order = await OrderService(session, redis, get_crypto()).mark_received(user, token=token)
    await session.commit()
    return await _public_order(session, order)


class NotReceivedOut(BaseModel):
    order: PublicOrderOut
    # Pre-filled claim about the store: add your evidence, then POST /claims.
    claim_draft: dict


@router.post("/orders/{token}/not-received", response_model=NotReceivedOut)
async def order_not_received(
    token: str, user: CurrentUser, session: DbSession, redis: RedisDep
) -> NotReceivedOut:
    """Signed in with the order's number: "I didn't receive it" (the store sees it)."""
    svc = OrderService(session, redis, get_crypto())
    order, draft = await svc.mark_not_received(user, token=token)
    await session.commit()
    return NotReceivedOut(order=await _public_order(session, order), claim_draft=draft)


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
        store=StoreOut.of(store),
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
    recent_ratings: list[PublicRatingOut]  # latest 3 (all: GET /public/stores/ratings)
    views: int
    generated_at: datetime  # live: this page is built at every view
    url: str
    story_url: str  # 1080x1920 PNG for an Instagram story (QR to this card)


class CheckIn(BaseModel):
    value: str = Field(
        min_length=3, max_length=2048, description="number or link you're chatting with"
    )


@router.get("/cards/{slug}", response_model=PublicCardOut)
async def trust_card(slug: str, session: DbSession, redis: RedisDep) -> PublicCardOut:
    v = await TrustCardService(session, redis, get_crypto()).view(slug)
    await session.commit()
    return PublicCardOut(
        store=StoreOut.of(v.store),
        verified_since=v.verified_since,
        verified_until=v.valid_until,
        owner_phone=v.owner_phone,
        other_stores=[StoreOut.of(o) for o in v.other_stores],
        name_changes=v.name_changes,
        claims_by_buyers=SideOut.of(v.claims),
        photos=PhotosOut(**v.photos.__dict__),
        commerce=CommerceOut(
            orders_delivered_confirmed=v.commerce.orders_delivered_confirmed,
            distinct_buyers=v.commerce.distinct_buyers,
            ratings=RatingsOut(**v.commerce.ratings.__dict__),
        ),
        recent_ratings=await public_ratings(session, v.recent_ratings),
        views=v.card.views,
        generated_at=v.generated_at,
        url=card_url(v.card.slug),
        story_url=f"/api/v1/public/cards/{v.card.slug}/story.png",
    )


@router.get("/cards/{slug}/story.png")
async def card_story(slug: str, session: DbSession, redis: RedisDep) -> Response:
    """The card as an Instagram story (1080x1920): store, badge, facts, QR to the card."""
    v = await TrustCardService(session, redis, get_crypto()).view(slug, count_view=False)
    png = await asyncio.to_thread(render_story, v)
    return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})


class CheckOut(BaseModel):
    # true / false; null = not a phone number or link we can read (check the typing)
    match: bool | None


@router.post("/cards/{slug}/check", response_model=CheckOut)
async def check_really_them(
    slug: str, body: CheckIn, request: Request, session: DbSession, redis: RedisDep
) -> CheckOut:
    """ "Check it's really them": match / no match, never which number it is."""
    ip = request.client.host if request.client else "unknown"
    limit = await get_setting(session, "card_checks_per_ip_per_hour")
    await hit(redis, f"cardcheck:{get_crypto().hmac('ip', ip).hex()[:32]}", limit, 3600)
    match = await TrustCardService(session, redis, get_crypto()).check(slug, body.value)
    return CheckOut(match=match)


@router.get("/cards/{slug}/qr.png")
async def card_qr(slug: str, session: DbSession, redis: RedisDep) -> Response:
    await TrustCardService(session, redis, get_crypto())._active(slug)  # 404 if not active
    return Response(qr_png(card_url(slug)), media_type="image/png")
