"""Public pages' data (no sign-in unless stated): order confirmation, receipt
verification, trust cards, a store's ratings. The web app renders them at /o/, /r/ and /c/."""

import asyncio
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal, NotRequired, TypedDict

from fastapi import APIRouter, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.lookup import CommerceOut, PhotosOut, RatingsOut, SideOut
from app.api.v1.review_schemas import ReviewShapeOut
from app.core.crypto import get_crypto
from app.core.rate_limit import hit
from app.models.commerce import Order, StoreRating
from app.models.identity import Profile
from app.services.native_store import shown_valid_until
from app.services.orders import OrderService, buyer_answer
from app.services.ratings import RatingService, uses_label_words
from app.services.receipts import qr_png
from app.services.reviews.present import shape_extras
from app.services.reviews.shape import criteria_of, stars_of
from app.services.settings import get_setting
from app.services.trust_cards import TrustCardService, card_url, render_post, render_story

router = APIRouter(prefix="/api/v1/public", tags=["public pages"])


class StoreOut(BaseModel):
    platform: str
    handle: str | None
    url: str

    @classmethod
    def of(cls, p: Profile) -> "StoreOut":
        return cls(platform=p.platform_code, handle=p.current_handle, url=p.url)


class OrderItemOut(BaseModel):
    name: str
    size: str | None = None  # a product without sizes (Marché orders) has none
    color: str | None = None
    qty: int
    unit_price: str = Field(description="decimal, 3 places (TND)", examples=["45.000"])


class ClaimDraftTarget(TypedDict):
    type: str  # phone | profile | carrier (ClaimIn.target)
    value: str


class ClaimDraftOut(TypedDict):
    """A pre-filled claim built from an order (facts only): show it in the claim form,
    add the evidence, then POST /api/v1/claims. Keys marked optional depend on the draft
    (buyer about a store, store about a buyer, store about a delivery company)."""

    title: str
    type: str | None  # claim type code; null = classified later
    direction: str  # buyer_to_seller | seller_to_buyer | to_delivery
    target: ClaimDraftTarget
    target_display: NotRequired[str]  # masked number or @handle to show
    platform: NotRequired[str]
    incident_date: str  # YYYY-MM-DD
    amount: str  # decimal, 3 places
    order_id: str
    order_reference: NotRequired[str]
    buyer_confirmed: NotRequired[bool]  # the buyer confirmed the order on TrustLinkTN
    as_store: NotRequired[bool]
    carrier_code: NotRequired[str]
    required_evidence: list[list[str]]  # at least one evidence kind from every group
    text: str


# ---------- a store's ratings (public: never who rated) ----------


class PublicRatingOut(ReviewShapeOut):
    """A published rating. Its shape (a review as drawn, or the older four marks), the checked
    photos and "utile" come from `ReviewShapeOut` (`viewer_useful` is false here: no sign-in)."""

    id: uuid.UUID  # the owner replies with it (POST /ratings/{id}/reply)
    month: str  # YYYY-MM
    proof_type: str  # order (from the order book) | receipt_photo (checked by a moderator)
    stars: int  # a review's stars, or the four marks' mean rounded: 1-5
    scores: dict[str, int]  # the older four marks; empty for a review as drawn
    comment: str | None
    comment_hidden: bool  # the comment used a label word: not shown, the scores stay
    store_reply: str | None
    store_reply_hidden: bool


async def public_ratings(session, ratings: list[StoreRating]) -> list[PublicRatingOut]:
    words = await get_setting(session, "label_words")
    shapes = await shape_extras(session, ratings)
    out = []
    for r in ratings:
        hide_c = uses_label_words(r.comment, words)
        hide_r = uses_label_words(r.store_reply, words)
        out.append(
            PublicRatingOut(
                **shapes[r.id].model_dump(),
                id=r.id,
                month=f"{r.created_at:%Y-%m}",
                proof_type=r.proof_type,
                stars=stars_of(r),
                scores=criteria_of(r) or {},
                comment=None if hide_c else r.comment,
                comment_hidden=hide_c,
                store_reply=None if hide_r else r.store_reply,
                store_reply_hidden=hide_r,
            )
        )
    return out


class PublicRatingsPageOut(BaseModel):
    """A page of a store's ratings, newest first. Pass next_cursor back as ?cursor= for
    older ones; null = no more."""

    items: list[PublicRatingOut]
    next_cursor: str | None


@router.get("/stores/ratings", response_model=PublicRatingsPageOut, summary="A store's ratings")
async def list_public_store_ratings(
    session: DbSession,
    url: str = Query(min_length=3, max_length=2048, description="the store's link"),
    cursor: str | None = Query(
        default=None, max_length=128, description="next_cursor of the previous page"
    ),
    limit: int = Query(default=20, ge=1, le=50),
) -> PublicRatingsPageOut:
    """Anyone, no sign-in. Published ratings of this store, newest first (with the
    store's replies), never who rated. Items only show the month: page with
    `next_cursor`. Each item says its `shape`: a review as drawn (`stars`, `as_described`, the
    checked `photos`) or the older four marks (`scores`).

    Errors: `404 not_found` (unknown store), `422 not_a_store`, `422
    invalid_identifier`, `422 invalid_cursor` (damaged cursor: reload the first page)."""
    ratings, next_cursor = await RatingService(session, get_crypto()).public_page(
        url, limit, cursor
    )
    return PublicRatingsPageOut(
        items=await public_ratings(session, ratings), next_cursor=next_cursor
    )


# ---------- order confirmation (link in the WhatsApp message) ----------


class PublicOrderOut(BaseModel):
    reference: str
    store: StoreOut
    items: list[OrderItemOut]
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


@router.get("/orders/{token}", response_model=PublicOrderOut, summary="Order from a link")
async def get_public_order(token: str, session: DbSession, redis: RedisDep) -> PublicOrderOut:
    """Anyone with the link (/o/{token}), no sign-in. What the buyer sees when opening
    the link (never the buyer's own data).

    Errors: `404 not_found`."""
    order = await OrderService(session, redis, get_crypto()).by_token(token)
    return await _public_order(session, order)


@router.post(
    "/orders/{token}/confirm", response_model=PublicOrderOut, summary="Confirm an order (link)"
)
async def confirm_public_order(
    token: str, user: CurrentUser, session: DbSession, redis: RedisDep
) -> PublicOrderOut:
    """Signed in with the order's phone number: the order becomes mutually confirmed.

    Errors: `404 not_found`, `403 not_the_buyer` (signed in with another number), `400
    order_cancelled`."""
    order = await OrderService(session, redis, get_crypto()).confirm(user, token)
    await session.commit()
    return await _public_order(session, order)


@router.post(
    "/orders/{token}/received", response_model=PublicOrderOut, summary="I received it (link)"
)
async def mark_public_order_received(
    token: str, user: CurrentUser, session: DbSession, redis: RedisDep
) -> PublicOrderOut:
    """Signed in with the order's number: "I received it" (then you can rate the store).

    Errors: `404 not_found`, `403 not_the_buyer`, `400 invalid_transition`."""
    order = await OrderService(session, redis, get_crypto()).mark_received(user, token=token)
    await session.commit()
    return await _public_order(session, order)


class NotReceivedOut(BaseModel):
    order: PublicOrderOut
    # Pre-filled claim about the store: add your evidence, then POST /claims.
    claim_draft: ClaimDraftOut


@router.post(
    "/orders/{token}/not-received",
    response_model=NotReceivedOut,
    summary="I didn't receive it (link)",
)
async def mark_public_order_not_received(
    token: str, user: CurrentUser, session: DbSession, redis: RedisDep
) -> NotReceivedOut:
    """Signed in with the order's number: "I didn't receive it" (the store sees it).
    Returns the order and a pre-filled claim about the store.

    Errors: `404 not_found`, `403 not_the_buyer`, `409 already_received`, `400
    invalid_transition`."""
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


@router.get("/receipts/{number}", response_model=ReceiptCheckOut, summary="Verify a receipt")
async def verify_receipt(number: str, session: DbSession) -> ReceiptCheckOut:
    """Anyone, no sign-in (QR code on the receipt, page /r/{number}). An unknown number
    answers `valid: false` (not a 404); a real one shows the store, date, total, item
    count and the order's status."""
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
    # How: "social" (a code on its page elsewhere) | "native" (a store born on TrustLinkTN,
    # by its owner's e-mail).
    verification_kind: Literal["social", "native"]
    verified_since: datetime
    verified_until: datetime | None  # null: never expires (a store born here)
    # The store's business number in full ("+216 22 123 456"), published by the
    # verified owner (SMS-confirmed). Never the owner's own phone. null = none.
    business_phone: str | None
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
    post_url: str = ""  # 1080x1080 PNG for a square post (QR to this card)


class CheckIn(BaseModel):
    value: str = Field(
        min_length=3,
        max_length=2048,
        description="number or link you're chatting with",
        examples=["+216 20 123 456"],
    )


PNG = {200: {"content": {"image/png": {"schema": {"type": "string", "format": "binary"}}}}}


@router.get("/cards/{slug}", response_model=PublicCardOut, summary="A store's trust card")
async def get_trust_card(slug: str, session: DbSession, redis: RedisDep) -> PublicCardOut:
    """Anyone, no sign-in (page /c/{slug}). Live facts about a verified store: owner
    verified since, its business number, other stores of the same owner, name changes,
    claims by buyers (evidence-state tier, no score), photos, delivered orders, ratings.
    Counts a view.

    Errors: `404 not_found` (unknown, revoked, or the store's verification lapsed)."""
    v = await TrustCardService(session, redis, get_crypto()).view(slug)
    await session.commit()
    return PublicCardOut(
        store=StoreOut.of(v.store),
        verified_since=v.verified_since,
        verification_kind=v.verification_kind,
        verified_until=shown_valid_until(v.verification_kind, v.valid_until),
        business_phone=v.business_phone,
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
        post_url=f"/api/v1/public/cards/{v.card.slug}/post.png",
    )


@router.get(
    "/cards/{slug}/story.png",
    response_class=Response,
    responses=PNG,
    summary="Trust card as a story image",
)
async def get_trust_card_story(slug: str, session: DbSession, redis: RedisDep) -> Response:
    """Anyone, no sign-in. The card as an Instagram story (1080x1920 PNG): store, badge,
    facts, QR to the card.

    Errors: `404 not_found`."""
    v = await TrustCardService(session, redis, get_crypto()).view(slug, count_view=False)
    png = await asyncio.to_thread(render_story, v)
    return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})


@router.get(
    "/cards/{slug}/post.png",
    response_class=Response,
    responses=PNG,
    summary="Trust card as a square post image",
)
async def get_trust_card_post(slug: str, session: DbSession, redis: RedisDep) -> Response:
    """Anyone, no sign-in. The card as a square post (1080x1080 PNG) for the store's page: store,
    badge, facts, QR to the card. The same facts as the card and the story.

    Errors: `404 not_found`."""
    v = await TrustCardService(session, redis, get_crypto()).view(slug, count_view=False)
    png = await asyncio.to_thread(render_post, v)
    return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})


class CheckOut(BaseModel):
    # true / false; null = not a phone number or link we can read (check the typing)
    match: bool | None


@router.post("/cards/{slug}/check", response_model=CheckOut, summary="Check it's really this store")
async def check_trust_card(
    slug: str, body: CheckIn, request: Request, session: DbSession, redis: RedisDep
) -> CheckOut:
    """Anyone, no sign-in. "Check it's really them": does this number or link belong to
    the card's store (its links, the other pages its owner verified, its business number;
    never the owner's own number)? Match / no match, never which number it is.

    Errors: `404 not_found`, `429 rate_limited` (checks per hour and IP)."""
    ip = request.client.host if request.client else "unknown"
    limit = await get_setting(session, "card_checks_per_ip_per_hour")
    await hit(redis, f"cardcheck:{get_crypto().hmac('ip', ip).hex()[:32]}", limit, 3600)
    match = await TrustCardService(session, redis, get_crypto()).check(slug, body.value)
    return CheckOut(match=match)


@router.get(
    "/cards/{slug}/qr.png",
    response_class=Response,
    responses=PNG,
    summary="Trust card QR code",
)
async def get_trust_card_qr(slug: str, session: DbSession, redis: RedisDep) -> Response:
    """Anyone, no sign-in. PNG QR code to the card (for the bio or parcels).

    Errors: `404 not_found`."""
    await TrustCardService(session, redis, get_crypto())._active(slug)  # 404 if not active
    return Response(qr_png(card_url(slug)), media_type="image/png")
