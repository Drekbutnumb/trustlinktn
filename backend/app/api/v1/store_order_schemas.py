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
    url: str
    thumb_url: str | None


class StoreOrderStatusNameOut(BaseModel):
    fr: str
    ar: str
    en: str


class StoreOrderBuyerOut(BaseModel):
    nickname: str


class StoreOrderLinesSummaryOut(BaseModel):
    first_name: str | None
    count: int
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
    buyer: StoreOrderBuyerOut | None
    buyer_phone_tail: str | None = Field(
        description="order book only: the last 3 digits of the number the store itself typed "
        "('client · …103'); never on a Marché order (its buyer is `buyer`)",
    )
    lines_summary: StoreOrderLinesSummaryOut
    total: Decimal = Field(description="lines + delivery fee: what the courier collects (TND)")
    fee: Decimal | None
    expected_on: date | None
    next_action: NextAction | None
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
    counts: StoreOrderCountsOut
    to_collect: Decimal = Field(description="sum of the totals of the orders on the way (TND)")


class StoreOrderLineOut(BaseModel):
    id: uuid.UUID | None
    product_id: uuid.UUID | None
    name: str
    options: dict[str, str]
    unit_price: Decimal
    quantity: int
    line_total: Decimal
    photo: StoreOrderPhotoOut | None


class StoreOrderDeliveryOut(BaseModel):
    """What the delivery is; the buyer's address, name and numbers are not here (POST …/contact)."""

    mode: str | None
    governorate: str | None
    city: str | None
    note: str | None
    expected_on: date | None


class StoreOrderStepOut(BaseModel):
    status: str
    at: datetime
    note: str | None
    auto: bool = False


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
    auto: bool


class StoreOrderBuyerRecordOut(BaseModel):
    """Counts over the buyer's other orders, in every store: facts, never a mark or a rank."""

    orders_received: int
    orders_returned: int
    not_picked_up: int
    went_well: int
    contested: int


class StoreOrderParcelPhotoOut(BaseModel):
    """The photo of the packed parcel (an evidence of the store: open it with
    `GET /evidence/{evidence_id}/view`). Private: the buyer never sees it, and only a dispute about
    the order that a moderator approved makes it visible to her, like any evidence."""

    evidence_id: uuid.UUID
    taken_at: datetime | None


class StoreOrderDetailOut(StoreOrderItemOut):
    lines: list[StoreOrderLineOut]
    delivery: StoreOrderDeliveryOut
    steps: list[StoreOrderStepOut]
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
    contact_open: bool
    contact_until: datetime | None
    buyer_record: StoreOrderBuyerRecordOut | None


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
    code: str


class StoreOrderBulkOut(BaseModel):
    confirmed: list[uuid.UUID]
    skipped: list[StoreOrderSkippedOut]


class StoreOrderWentWellIn(BaseModel):
    yes: bool = Field(description="false = a problem: the answer comes with a claim draft")


class StoreOrderWentWellOut(BaseModel):
    order: StoreOrderItemOut
    shown: bool
    claim_draft: ClaimDraftOut | None


class StoreOrderContactIn(BaseModel):
    field: Literal["phone", "address"]


class StoreOrderContactOut(BaseModel):
    field: Literal["phone", "address"]
    value: str | None
    recipient: str | None
    phone2: str | None


class StoreOrderPackingItemOut(BaseModel):
    product_id: uuid.UUID | None
    name: str
    options: dict[str, str]
    quantity: int
    orders: list[str]
    photo: StoreOrderPhotoOut | None
    photo_asked: bool = False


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
    truncated: bool
    photo_asked: bool = False


BoardKey = Literal["to_confirm", "to_prepare", "with_carrier", "awaiting_buyer", "done"]
BoardSource = Literal["market", "book"]


class StoreBoardWentWellOut(BaseModel):
    """ "How it went" on a finished order: the two answers show together, so the buyer's stays null
    until both are in. `auto_on` is the day an unanswered side is filled in as "went well" by
    itself (null once both answers show)."""

    buyer: bool | None
    store: bool | None
    auto_on: date | None


class StoreBoardRowOut(StoreOrderItemOut):
    """A card of the board: the order's row, plus what the card shows. No buyer record here (it is
    read only inside one confirmed order, and logged)."""

    governorate: CodeNameOut | None
    city: str | None
    channel: CodeNameOut | None
    parcel_photo: bool
    has_note: bool = Field(
        default=False, description="the store wrote its private note on the order"
    )
    went_well: StoreBoardWentWellOut | None = Field(
        description="a Marché order the buyer received: the two answers; null otherwise"
    )


class StoreBoardColumnOut(BaseModel):
    key: BoardKey
    count: int
    items: list[StoreBoardRowOut]


class StoreBoardSourcesOut(BaseModel):
    all: int
    market: int
    book: int


class StoreBoardGovernorateOut(BaseModel):
    code: str
    name: Labels
    n: int


class StoreBoardOut(BaseModel):
    columns: list[StoreBoardColumnOut]
    sources: StoreBoardSourcesOut
    governorates: list[StoreBoardGovernorateOut]
