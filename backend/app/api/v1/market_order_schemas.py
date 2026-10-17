"""The buyer's side of the Marché orders (build map ORD-1, ORD-2, ORD-4, ORD-7): the basket, placing
an order, "Mes commandes" and one order. The services and the routes import these classes.

No money passes through the site: a total is the lines plus the delivery fee, what is given to the
courier (paid at delivery, or at pickup). Facts only: states describe what happened, never a label
on the store or the buyer.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.api.v1.my_store_schemas import Labels
from app.api.v1.public import ClaimDraftOut, OrderItemOut, StoreOut

# ---------- the basket (ORD-1) ----------

BasketBlocked = Literal[
    "first_order_pending",
    "not_delivered",
    "options_missing",
    "out_of_stock",
    "store_paused",
    "store_closed",
]
# What the reader chose of a product: an axis code (or `free`) -> the value's code (or its text).
Options = Annotated[dict[str, str], Field(max_length=12)]


class BasketLineIn(BaseModel):
    product_id: uuid.UUID
    options: Options = Field(
        default_factory=dict,
        description="the colour, size... chosen so far (may be empty: chosen when ordering)",
    )
    quantity: int = Field(default=1, ge=1, le=99)


class BasketLinePatchIn(BaseModel):
    options: Options | None = Field(default=None, description="replaces the options")
    quantity: int | None = Field(default=None, ge=1, le=99)


class BasketStoreOut(BaseModel):
    profile_id: uuid.UUID
    name: str
    slug: str | None  # the store page: /stores/<slug>
    verification_kind: Literal["social", "native"] | None


class OrderPhotoOut(BaseModel):
    url: str  # short-lived link
    thumb_url: str | None


class BasketProductOut(BaseModel):
    id: uuid.UUID
    name: str
    photo: OrderPhotoOut | None
    category_code: str
    sold_out: bool  # every cell is at 0
    available: bool = Field(description="false: the Marché no longer shows this product")
    unavailable_reason: Literal["store_closed", "not_shown"] | None = Field(
        default=None,
        description="why it is not available: `store_closed` (the store closed: the line shows "
        '"plus en vente", cannot be ordered, the buyer removes it, it is back if the store '
        "reopens) or `not_shown` (the Marché no longer shows the product); null while available",
    )


class BasketLineOut(BaseModel):
    id: uuid.UUID
    product: BasketProductOut
    options: dict[str, str]
    missing_options: list[str] = Field(description="axis codes still to choose (`free` included)")
    quantity: int
    unit_price: Decimal
    line_total: Decimal
    in_stock: bool = Field(description="a cell that fits the choice holds this quantity")


class BasketDeliveryOut(BaseModel):
    """What delivery to the governorate costs for this store's group. `total` = the group's
    subtotal + the fee: the amount given to the delivery person."""

    governorate: str
    delivered: bool  # false: the store does not deliver these products there
    fee: Decimal | None
    total: Decimal | None
    delay_days: int | None


class BasketModeOut(BaseModel):
    """One way to get the order that the store offers (`carrier`, `own`, `pickup`)."""

    code: str
    fee: Decimal | None  # null: not known without a governorate, or not delivered there
    delivered: bool | None  # null: no governorate asked; pickup is always true
    delay_days: int | None


class BasketShipsFromOut(BaseModel):
    code: str  # a governorate code


class BasketGroupOut(BaseModel):
    store: BasketStoreOut
    lines: list[BasketLineOut]
    subtotal: Decimal
    delivery: BasketDeliveryOut | None = Field(description="null without a governorate")
    modes: list[BasketModeOut]
    ships_from: BasketShipsFromOut | None
    pickup_address: str | None = Field(description="the shop's address, when the store has a shop")
    can_order: bool
    blocked: BasketBlocked | None


class BasketOut(BaseModel):
    count: int = Field(description="lines in the basket")
    phone_masked: str | None = Field(
        description='the account\'s confirmed number, masked ("+216 •• ••• 418")'
    )
    groups: list[BasketGroupOut]


# ---------- placing an order (ORD-2) ----------


class MarketOrderLineIn(BaseModel):
    product_id: uuid.UUID
    options: Options = Field(default_factory=dict, description="complete: every axis chosen")
    quantity: int = Field(default=1, ge=1, le=99)


class MarketOrderDeliveryIn(BaseModel):
    mode: str = Field(max_length=32, description="a mode the store offers: carrier, own, pickup")
    governorate: str | None = Field(
        default=None, max_length=32, description="needed to be delivered; optional for a pickup"
    )
    city: str | None = Field(default=None, max_length=64)
    address: str | None = Field(default=None, max_length=300, description="none for a pickup")
    recipient: str | None = Field(default=None, max_length=80, description="the name on the parcel")
    phone2: str | None = Field(
        default=None, max_length=32, description="a second number for the delivery person"
    )
    note: str | None = Field(
        default=None, max_length=300, description="a short word for the delivery (the usual guard)"
    )


class MarketOrderIn(BaseModel):
    store_profile_id: uuid.UUID
    lines: list[MarketOrderLineIn] = Field(min_length=1, max_length=30)
    delivery: MarketOrderDeliveryIn
    consent: bool = Field(
        description="the buyer agreed that the store sees the confirmed number, the name and the "
        "address for this order only (14 days after delivery)"
    )
    commitment: bool = Field(
        description="the buyer read the missed-delivery rules and is reachable"
    )
    basket_line_ids: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=30,
        description="basket lines used: taken out of the basket",
    )


# ---------- Mes commandes (ORD-4, ORD-7) ----------


class MyOrderStoreOut(StoreOut):
    profile_id: uuid.UUID
    name: str
    slug: str | None  # the store page: /stores/<slug>


class OrderLinesSummaryOut(BaseModel):
    first_name: str | None
    count: int  # lines of the order
    photo: OrderPhotoOut | None


class OrderLastEventOut(BaseModel):
    status: str
    at: datetime


NextAction = Literal["answer_received", "answer_as_pictured", "confirm", "cancel_possible"]


class OrderLastMessageOut(BaseModel):
    """The last message of the order's conversation, for a row of an order list. The text is as
    saved (label words refused, phone numbers masked), one line."""

    preview: str = Field(description="at most 80 characters; empty for a photo without text")
    at: datetime
    mine: bool = Field(description="written by my side")
    photo: bool = Field(default=False, description="the message carries a photo")


class MyOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    source: Literal["book", "market"] = Field(
        description="book: the store typed it in its order book; market: placed on the Marché"
    )
    store: MyOrderStoreOut
    status: str
    status_name: Labels
    buyer_confirmed: bool
    buyer_answer: str | None  # received | not_received | null
    delivered: bool  # delivered, or you said received: you can rate the store
    rated: bool = Field(
        description="a review of this order exists (written by you, of either shape): GET "
        '/me/orders/{id}/review answers it; false: that route answers 404, offer "Noter la '
        'boutique" instead (once the order is received)'
    )
    items: list[OrderItemOut]
    lines_summary: OrderLinesSummaryOut
    total: Decimal
    currency: str
    payment_method: str
    delivery_company: str | None
    tracking_number: str | None
    expected_on: date | None
    next_action: NextAction | None = Field(
        description="what waits for the buyer now: answer 'received?', answer 'comme sur la "
        "photo ?', confirm an order a store typed for your number (POST /me/orders/{id}/confirm), "
        "or cancel (still possible until the store confirms)"
    )
    confirm_by: datetime | None = Field(
        default=None,
        description="a Marché order not confirmed by the store yet: it cancels itself after this",
    )
    receipt_number: str | None = Field(
        default=None,
        description="the receipt the store issued: its number (GET /me/orders/{id}/receipt)",
    )
    last_event: OrderLastEventOut | None
    last_message: OrderLastMessageOut | None = Field(
        default=None, description="the order's conversation: its last message; null when none"
    )
    unread: int = Field(
        default=0, description="messages of the store you have not read in the order's conversation"
    )
    created_at: datetime


class MyOrderEventOut(BaseModel):
    status: str
    note: str | None
    at: datetime


class MarketOrderLineOut(BaseModel):
    """A line as it was when ordered (name, options, price). `id` and `product_id` are null on an
    order the store typed in its order book."""

    id: uuid.UUID | None
    product_id: uuid.UUID | None
    name: str
    options: dict[str, str]
    unit_price: Decimal
    quantity: int
    line_total: Decimal
    photo: OrderPhotoOut | None


class MarketOrderDeliveryOut(BaseModel):
    """What the buyer gave for this order, in clear for the buyer (the store sees it only inside the
    order, logged)."""

    mode: str | None
    governorate: str | None
    city: str | None
    address: str | None
    recipient: str | None
    phone2: str | None
    note: str | None


class MarketOrderStepOut(BaseModel):
    status: str
    at: datetime


class MarketOrderContactViewOut(BaseModel):
    """The store displayed the buyer's `phone`, `address` or `record` (the counts of finished
    orders) on this date."""

    field: Literal["phone", "address", "record"]
    at: datetime


class MarketOrderHowOut(BaseModel):
    """ "Comme sur la photo ?" (the buyer) and "tout s'est bien passé ?" (the store): both show at
    the same time, never one before the other."""

    mine: bool | None
    theirs: bool | None = Field(description="null until both answered (or the 7 days passed)")
    shown: bool


class OrderAnotherDayOut(BaseModel):
    """The day the buyer gave with "Je ne serai pas là", while the store has not answered it with
    its own expected day (`PATCH /me/store/orders/{id}/expected`). Her words are masked."""

    day: date = Field(description="the day she can receive the order")
    note: str | None = Field(description="her few words for the store (phone numbers masked)")
    at: datetime = Field(description="when she asked")


class MyOrderDetailOut(MyOrderOut):
    history: list[MyOrderEventOut]  # statuses and dates (the store's notes stay private)
    another_day: OrderAnotherDayOut | None = Field(
        default=None,
        description="her newest proposal of another day that the store has not answered yet "
        "(null once the store set its expected day, or when the order is not confirmed or shipped)",
    )
    lines: list[MarketOrderLineOut]
    delivery: MarketOrderDeliveryOut
    subtotal: Decimal | None
    fee: Decimal | None
    steps: list[MarketOrderStepOut]
    contact_views: list[MarketOrderContactViewOut]
    how_it_went: MarketOrderHowOut
    can_cancel: bool
    can_contest: bool


class MarketOrderOut(MyOrderDetailOut):
    """The buyer's view of a Marché order (the answer of every action on it)."""


class MyReceiptOut(BaseModel):
    """ "Mon reçu": the receipt the store issued for the order."""

    receipt_number: str
    pdf_url: str | None = Field(
        description="short-lived link to the PDF; null when the store issued the number without "
        "rendering the file"
    )
    verify_url: str = Field(description="the public check of the receipt (/r/{number})")


class MyNotReceivedOut(BaseModel):
    order: MyOrderOut
    claim_draft: ClaimDraftOut  # pre-filled claim about the store: add evidence, then POST


class AsPicturedIn(BaseModel):
    yes: bool = Field(description="the product is as pictured on the Marché")
    media_id: uuid.UUID | None = Field(
        default=None, description="an optional photo of the parcel (a ready upload of yours)"
    )


class AsPicturedOut(BaseModel):
    order: MarketOrderOut
    claim_draft: ClaimDraftOut | None = Field(
        description="when the answer is no: a pre-filled claim about the store (add the photos, "
        "then POST /claims); null for yes"
    )


class ContestIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500, description="what really happened")


class MyOrdersSummaryOut(BaseModel):
    """The four facts above the list."""

    all: int
    to_do: int  # waits for the buyer
    waiting: int = Field(
        description="the store's move: to confirm the order, or to prepare it (not shipped yet)"
    )
    on_the_way: int = Field(description="shipped: the parcel is with the delivery company")
    done: int
    to_pay_on_delivery: Decimal = Field(
        description="the cash to prepare for the delivery people (confirmed and shipped orders)"
    )
    next_expected_on: date | None = Field(description="the nearest expected day among open orders")
