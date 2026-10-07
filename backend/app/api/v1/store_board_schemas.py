"""Shapes of a store's delivery board and reputation (build map DLV-4 and DSH-9, section 9a; drawing
`dashboard-desktop`, tabs Livraison and Réputation).

Wording: facts only, never labels. Money is what the buyer paid at the door; no number here is the
trust score, and a buyer's phone or address is never in these answers.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.commerce import CardOut
from app.api.v1.review_schemas import ReviewCountsOut, ReviewShapeOut
from app.api.v1.store_page_schemas import CodeNameOut, FactsRecordOut

# ---------- Livraison ----------


class BoardCarrierRefOut(BaseModel):
    code: str
    name: str


class BoardCarrierOut(BaseModel):
    """One delivery company the store works with, and what it holds for the store."""

    code: str
    name: str
    in_transit: int = Field(description="parcels handed to it and not delivered yet")
    delivered_unpaid: int = Field(
        description="delivered parcels paid at delivery whose cash it has not paid back"
    )
    cash_waiting: Decimal = Field(description="the cash of those parcels (what buyers paid)")
    cash_waiting_over: Decimal = Field(
        description="the part of it waiting for more than `cash_waiting_days` days"
    )


class BoardTransitOut(BaseModel):
    """A parcel on its way (shipped, not delivered yet)."""

    order_id: uuid.UUID
    reference: str
    carrier: BoardCarrierRefOut | None = Field(description="null: no company was typed")
    governorate: CodeNameOut | None = Field(description="null for an order book order")
    city: str | None
    shipped_at: datetime
    days: int = Field(description="whole days since it was shipped")


class BoardReturnOut(BaseModel):
    """A parcel that comes back to the shop (returned by the buyer or the company, or refused at
    the door)."""

    order_id: uuid.UUID
    reference: str
    status: Literal["returned", "refused"]
    governorate: CodeNameOut | None
    returned_at: datetime = Field(description="when the order was marked as coming back")
    return_received_at: datetime | None = Field(description="when it reached the shop again")
    came_back: bool


class BoardCashOrderOut(BaseModel):
    """A delivered parcel whose cash the carrier has not paid back: the page ticks it when the
    money arrives (`POST /me/store/orders/{id}/remitted`)."""

    order_id: uuid.UUID
    reference: str
    carrier: BoardCarrierRefOut | None
    amount: Decimal = Field(description="what the buyer paid at the door")
    delivered_at: datetime
    days: int = Field(description="whole days since the delivery")


class BoardCashOut(BaseModel):
    """The carriers' money, for the whole store. No money passes through TrustLinkTN: the store
    only ticks what a company paid back."""

    waiting: Decimal = Field(description="delivered, paid at delivery, not paid back yet")
    waiting_over: Decimal = Field(
        description="the part of it waiting for more than `cash_waiting_days` (7) days"
    )
    paid_back_30_days: Decimal = Field(description="what companies paid back in the last 30 days")
    currency: str
    orders: list[BoardCashOrderOut] = Field(
        description="the parcels waiting, oldest first, at most `cash_orders_max` (50)"
    )


class DeliveryBoardOut(BaseModel):
    carriers: list[BoardCarrierOut]
    transit: list[BoardTransitOut] = Field(description="oldest first")
    returns: list[BoardReturnOut] = Field(
        description="not back yet first (oldest first), then the ones back in the last days"
    )
    cash: BoardCashOut


class RemitIn(BaseModel):
    amount: Decimal | None = Field(
        default=None,
        ge=0,
        max_digits=12,
        decimal_places=3,
        description="what the carrier paid back for this parcel (default: what the buyer paid "
        "at the door; never more)",
        examples=["96.000"],
    )


class RemittedOut(BaseModel):
    order_id: uuid.UUID
    reference: str
    remitted_at: datetime
    remitted_amount: Decimal
    currency: str


class CameBackOut(BaseModel):
    order_id: uuid.UUID
    reference: str
    status: Literal["returned", "refused"]
    return_received_at: datetime
    stock_back: bool = Field(
        description="the quantities of its lines are on sale again (a Marché order)"
    )


# ---------- Réputation ----------


class ReputationPublicOut(BaseModel):
    """What the public sees of the store: the same record as its public page. The tier describes
    the evidence state, never the people, and no number is the trust score."""

    tier: str = Field(description="the public tier code (GET /reference)")
    facts: FactsRecordOut


class ReputationMonthOut(BaseModel):
    """One month, in orders and disputes (a cohort: the orders received that month, the disputes
    published that month)."""

    month: str = Field(description="YYYY-MM, Tunis time")
    orders_finished: int = Field(description="orders the buyer received that month")
    went_well: int = Field(
        description="of them, those without a shown answer saying the parcel was not like the "
        "picture"
    )
    as_pictured_yes: int = Field(description="shown answers: like the picture")
    as_pictured_no: int = Field(description="shown answers: not like the picture")
    disputes_opened: int = Field(description="public disputes published that month")
    disputes_answered: int = Field(description="of them, the ones the store answered")
    disputes_resolved: int = Field(description="of them, the ones settled by both sides")


class ReputationDisputeOut(BaseModel):
    """A public dispute about the store, as the public reads it (masked). The store answers it in
    its thread; it can neither hide nor edit it."""

    claim_id: uuid.UUID
    case_number: str
    title: str | None = Field(description="the masked public title; null when withheld")
    title_withheld: bool
    public_state: Literal["unverified", "final_review", "verified"]
    status: str
    answered: bool = Field(description="the store answered in the thread")
    to_answer: bool = Field(description="the turn to write is the store's")
    deadline: datetime | None = Field(description="until when the store should write (its turn)")
    opened_at: datetime = Field(description="when it was published")


class ReputationReviewOut(ReviewShapeOut):
    """A published review of a verified purchase. The store can answer it once, never edit or
    hide it. A text that uses a label word stays hidden, as on the public page. Its shape (a
    review as drawn, or the older four marks), the checked photos and "utile" come from
    `ReviewShapeOut`."""

    rating_id: uuid.UUID
    order_reference: str | None
    stars: int = Field(description="a review's stars, or the four marks' mean rounded: 1-5")
    criteria: dict[str, int] | None = Field(
        description="the older four marks; null for a review as drawn"
    )
    text: str | None
    text_hidden: bool
    created_at: datetime
    replied: bool
    reply_text: str | None
    reply_hidden: bool


class ReputationReviewsPageOut(BaseModel):
    """A page of the store's reviews, as the Avis tab lists them."""

    counts: ReviewCountsOut = Field(
        description="how many reviews each filter holds (all, photos, not_as_described), "
        "whatever filter is on"
    )
    items: list[ReputationReviewOut] = Field(description="in the order asked (`sort`)")
    next_cursor: str | None


class ReputationOut(BaseModel):
    public: ReputationPublicOut
    months: list[ReputationMonthOut] = Field(description="the last months, oldest first")
    disputes: list[ReputationDisputeOut] = Field(description="newest activity first")
    reviews: list[ReputationReviewOut] = Field(
        description="the Avis tab's first rows, in the order of `reviews_sort`, narrowed by "
        "`reviews_filter`"
    )
    review_counts: ReviewCountsOut = Field(
        description="how many reviews each filter holds, whatever filter is on"
    )
    cards: list[CardOut] = Field(description="the store's trust cards, as GET /stores/cards")
