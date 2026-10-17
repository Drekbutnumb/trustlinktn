"""Shapes of the store's orders (build map ORD-5, ORD-6, ORD-7): the list, one order, the actions,
the packing list, the logged display of the buyer's contact. Routes: `store_orders.py`. Logic:
`app/services/market_orders/store.py`. The order book and the Marché orders come in one list; a book
order has no buyer account, no lines (its `items` are shown as lines) and no photo."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.market_order_schemas import OrderAnotherDayOut, OrderLastMessageOut
from app.api.v1.my_store_schemas import Labels
from app.api.v1.public import ClaimDraftOut
from app.api.v1.store_page_schemas import CodeNameOut

NextAction = Literal["confirm", "ship", "hand_over", "answer_how_it_went"]
Tab = Literal["all", "to_do", "on_the_way", "done"]


class StoreOrderPhotoOut(BaseModel):
    url: str  # short-lived
    thumb_url: str | None


class StoreOrderStatusNameOut(BaseModel):
    fr: str
    ar: str
    en: str


class StoreOrderBuyerOut(BaseModel):
    nickname: str  # the buyer's public name; the phone stays closed (see POST …/contact)


class StoreOrderLinesSummaryOut(BaseModel):
    first_name: str | None
    count: int  # lines (products) in the order
    photo: StoreOrderPhotoOut | None


class StoreOrderLastEventOut(BaseModel):
    status: str
    at: datetime


class StoreOrderItemOut(BaseModel):
    id: uuid.UUID
    reference: str
    source: Literal["book", "market"]
    status: str
    status_name: StoreOrderStatusNameOut | None
    created_at: datetime
    buyer: StoreOrderBuyerOut | None  # Marché orders only
    buyer_phone_tail: str | None = Field(
        description="order book only: the last 3 digits of the number the store itself typed "
        "('client · …103'); never on a Marché order (its buyer is `buyer`)",
    )
    lines_summary: StoreOrderLinesSummaryOut
    total: Decimal = Field(description="lines + delivery fee: what the courier collects (TND)")
    fee: Decimal | None
    expected_on: date | None
    next_action: NextAction | None
    # Every move the store may make now: confirm, decline, ship, delivered, returned,
    # not_picked_up, went_well.
    actions: list[str]
    confirm_by: datetime | None = Field(description="the order cancels itself after this")
    tracking_number: str | None
    last_event: StoreOrderLastEventOut | None
    last_message: OrderLastMessageOut | None = Field(
        default=None, description="the order's conversation: its last message; null when none"
    )
    unread: int = Field(
        default=0, description="messages of the buyer you have not read in the order's conversation"
    )


class StoreOrderCountsOut(BaseModel):
    all: int
    to_do: int
    on_the_way: int
    done: int


class StoreOrderPageOut(BaseModel):
    items: list[StoreOrderItemOut]
    next_cursor: str | None
    counts: StoreOrderCountsOut  # all the store's orders, whatever the tab or the search
    to_collect: Decimal = Field(description="sum of the totals of the orders on the way (TND)")


class StoreOrderLineOut(BaseModel):
    id: uuid.UUID | None  # none for a book order's item
    product_id: uuid.UUID | None
    name: str
    options: dict[str, str]
    unit_price: Decimal
    quantity: int
    line_total: Decimal
    photo: StoreOrderPhotoOut | None


class StoreOrderDeliveryOut(BaseModel):
    """What the delivery is; the buyer's address, name and numbers are not here (POST …/contact)."""

    mode: str | None  # carrier | own | pickup
    governorate: str | None
    city: str | None
    note: str | None  # the buyer's word for the courier
    expected_on: date | None


class StoreOrderStepOut(BaseModel):
    status: str
    at: datetime
    note: str | None
    auto: bool = False  # written by one of the store's automatic rules (auto-confirm)


class StoreOrderTrackingOut(BaseModel):
    tracking_number: str | None
    carrier_code: str | None
    carrier_name: str | None


class StoreOrderHowItWentOut(BaseModel):
    """REV-2: both answers show at the same time. `mine` is the store's ("tout s'est bien passé ?"),
    `theirs` the buyer's ("comme sur la photo ?"), null until `shown`."""

    mine: bool | None
    theirs: bool | None
    shown: bool
    auto: bool  # an unanswered side was filled in by the timer ("bien passé")


class StoreOrderBuyerRecordOut(BaseModel):
    """Counts over the buyer's other orders, in every store: facts, never a mark or a rank."""

    orders_received: int
    orders_returned: int  # returned, or refused at the door
    not_picked_up: int
    went_well: int  # orders whose how-it-went answers are shown and the store's was "yes"
    contested: int  # of the returned / refused / not picked up ones, those the buyer contested


class StoreOrderParcelPhotoOut(BaseModel):
    """The photo of the packed parcel (an evidence of the store: open it with
    `GET /evidence/{evidence_id}/view`). Private: the buyer never sees it, and only a dispute about
    the order that a moderator approved makes it visible to her, like any evidence."""

    evidence_id: uuid.UUID
    taken_at: datetime | None  # when the file was uploaded


class StoreOrderDetailOut(StoreOrderItemOut):
    lines: list[StoreOrderLineOut]
    delivery: StoreOrderDeliveryOut
    steps: list[StoreOrderStepOut]  # every state change (and the store's own notes), oldest first
    note: str | None = Field(description="the store's private note")
    receipt_number: str | None = Field(
        default=None,
        description="the receipt issued for the order (POST /orders/{id}/receipt); null before",
    )
    tracking: StoreOrderTrackingOut | None
    parcel_photo: StoreOrderParcelPhotoOut | None = Field(
        default=None, description="the store's photo of the packed parcel, if it took one"
    )
    how_it_went: StoreOrderHowItWentOut
    another_day: OrderAnotherDayOut | None = Field(
        default=None,
        description="the buyer's newest day of 'Je ne serai pas là' that the store has not "
        "answered yet: answer it with `PATCH .../expected` (null otherwise)",
    )
    contact_open: bool  # the phone and the address may be displayed (each display is logged)
    contact_until: datetime | None
    # Only once the order is confirmed and while the contact is open; each read is logged and the
    # buyer sees it.
    buyer_record: StoreOrderBuyerRecordOut | None


# ---------- actions ----------


class StoreOrderDeclineIn(BaseModel):
    reason: str = Field(
        min_length=2, max_length=40, description="a code of the setting `order_decline_reasons`"
    )


class StoreOrderShipIn(BaseModel):
    tracking_number: str | None = Field(default=None, max_length=64)
    carrier_code: str | None = Field(
        default=None, max_length=32, description="a carrier code (GET /api/v1/reference)"
    )


class StoreOrderReturnedIn(BaseModel):
    note: str | None = Field(default=None, max_length=500, description="private to the store")


class StoreOrderNoteIn(BaseModel):
    text: str = Field(max_length=1000, description="the store's private note; empty clears it")


class StoreOrderParcelPhotoIn(BaseModel):
    evidence_id: uuid.UUID = Field(
        description="an image you uploaded (POST /evidence/uploads, then complete)"
    )


class StoreOrderTrackingIn(BaseModel):
    tracking: str = Field(max_length=64, description="the corrected tracking number")


class StoreOrderBulkIn(BaseModel):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=200)


class StoreOrderSkippedOut(BaseModel):
    id: uuid.UUID
    code: str  # not_found | invalid_transition | not_a_market_order


class StoreOrderBulkOut(BaseModel):
    confirmed: list[uuid.UUID]
    skipped: list[StoreOrderSkippedOut]


class StoreOrderWentWellIn(BaseModel):
    yes: bool = Field(description="false = a problem: the answer comes with a claim draft")


class StoreOrderWentWellOut(BaseModel):
    order: StoreOrderItemOut
    shown: bool  # both answers are in: they show now
    # "No" only, while the contact is open: the seller-to-buyer claim pre-filled from the order
    # (add the evidence, then POST /claims). The buyer's number in it is a logged display.
    claim_draft: ClaimDraftOut | None


class StoreOrderContactIn(BaseModel):
    field: Literal["phone", "address"]


class StoreOrderContactOut(BaseModel):
    field: Literal["phone", "address"]
    value: str | None  # the confirmed number, or the address
    recipient: str | None  # address: the name on the parcel
    phone2: str | None  # phone: the second number for the courier


# ---------- packing list ----------


class StoreOrderPackingItemOut(BaseModel):
    product_id: uuid.UUID | None
    name: str
    options: dict[str, str]
    quantity: int
    orders: list[str]  # order references
    photo: StoreOrderPhotoOut | None
    photo_asked: bool = False  # the store's rule `photo_before_ship`: a photo before it leaves


class StoreOrderPackingParcelOut(BaseModel):
    """One parcel to pack (one confirmed order) and whether its photo is taken."""

    order_id: uuid.UUID
    reference: str
    parcel_photo: StoreOrderParcelPhotoOut | None


class StoreOrderPackingOut(BaseModel):
    items: list[StoreOrderPackingItemOut]
    parcels: list[StoreOrderPackingParcelOut] = Field(
        default_factory=list, description="the confirmed orders listed above, oldest first"
    )
    orders_count: int
    units: int
    truncated: bool  # more confirmed orders than `store_orders_packing_max`
    photo_asked: bool = False  # the store's rule `photo_before_ship` is on


# ---------- the Commandes board ----------

BoardKey = Literal["to_confirm", "to_prepare", "with_carrier", "awaiting_buyer", "done"]
BoardSource = Literal["market", "book"]


class StoreBoardWentWellOut(BaseModel):
    """ "How it went" on a finished order: the two answers show together, so the buyer's stays null
    until both are in. `auto_on` is the day an unanswered side is filled in as "went well" by
    itself (null once both answers show)."""

    buyer: bool | None  # "comme sur la photo ?": null until both answers show
    store: bool | None  # the store's own answer
    auto_on: date | None


class StoreBoardRowOut(StoreOrderItemOut):
    """A card of the board: the order's row, plus what the card shows. No buyer record here (it is
    read only inside one confirmed order, and logged)."""

    governorate: CodeNameOut | None  # null for a pickup or an order of the order book
    city: str | None
    channel: CodeNameOut | None  # where an order of the order book was taken; null on the Marché
    parcel_photo: bool  # the photo of the packed parcel is taken
    has_note: bool = Field(
        default=False, description="the store wrote its private note on the order"
    )
    went_well: StoreBoardWentWellOut | None = Field(
        description="a Marché order the buyer received: the two answers; null otherwise"
    )


class StoreBoardColumnOut(BaseModel):
    key: BoardKey
    count: (
        int  # all the orders of the column (`done`: finished in the last days), not only the items
    )
    items: list[StoreBoardRowOut]


class StoreBoardSourcesOut(BaseModel):
    all: int
    market: int
    book: int


class StoreBoardGovernorateOut(BaseModel):
    code: str
    name: Labels
    n: int  # open orders to this governorate


class StoreBoardOut(BaseModel):
    columns: list[StoreBoardColumnOut]  # always the five, in this order
    sources: StoreBoardSourcesOut  # the orders on the board, with the governorate filter applied
    governorates: list[StoreBoardGovernorateOut]  # on the open orders (source filter applied)
