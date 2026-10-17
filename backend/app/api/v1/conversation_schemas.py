"""Shapes of the conversations (build map MSG-1…6): the list, one conversation with its stream, the
ready replies. Routes: `conversations.py`. Logic: `app/services/conversations/`.

A conversation exists only around a product (a question) or an order; its sides are the buyer and
the store. Facts only: nothing here labels anyone. A question stays anonymous for the store (no
nickname) until an order exists; a conversation never carries a phone number or an address (those
stay on the order, logged).
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.api.v1.my_store_schemas import Labels
from app.api.v1.store_order_schemas import StoreOrderBuyerRecordOut

Kind = Literal["question", "order"]
Side = Literal["buyer", "store"]
Filter = Literal["all", "orders", "questions", "unread", "todo"]


class PhotoOut(BaseModel):
    url: str  # short-lived link, given to the two sides (and to staff) only
    thumb_url: str | None


# ---------- the list ----------


class OtherOut(BaseModel):
    """The other side. A store: its public line. A buyer: her nickname on an order, nothing on a
    question (anonymous until an order exists)."""

    kind: Literal["store", "buyer"]
    name: str | None
    profile_id: uuid.UUID | None = None
    slug: str | None = None
    verification_kind: Literal["social", "native"] | None = None


class AboutProductOut(BaseModel):
    id: uuid.UUID
    name: str
    photo: PhotoOut | None
    price: Decimal | None = Field(description="today's price (a running promotion included)")


class AboutLinesOut(BaseModel):
    first_name: str | None
    count: int
    photo: PhotoOut | None


class AboutOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str
    status_name: Labels
    lines_summary: AboutLinesOut


class AboutOut(BaseModel):
    product: AboutProductOut | None
    order: AboutOrderOut | None


class LastMessageOut(BaseModel):
    text: str | None = Field(description="at most 120 characters, as saved (numbers masked)")
    at: datetime
    side: Side
    photo: bool


class ConversationRowOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    side: Side = Field(description="my side of it")
    other: OtherOut
    about: AboutOut
    last: LastMessageOut | None
    unread: int = Field(description="the other side's messages after my last read")
    to_answer: bool = Field(description="store side: the buyer wrote last")
    closed: bool
    closes_at: datetime | None


class ConversationCountsOut(BaseModel):
    """Over all my conversations, whatever the tab or the search."""

    all: int
    orders: int
    questions: int
    unread: int
    todo: int


class ConversationPageOut(BaseModel):
    items: list[ConversationRowOut]
    next_cursor: str | None
    counts: ConversationCountsOut


# ---------- one conversation ----------


class StepOut(BaseModel):
    status: str
    at: datetime


class OrderLineOut(BaseModel):
    name: str
    options: dict[str, str]
    quantity: int
    unit_price: Decimal


class OrderDeliveryOut(BaseModel):
    """How it is delivered. The buyer's address and phone are not here: they stay on the order."""

    mode: str | None
    governorate: str | None
    city: str | None


class ConversationOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str
    status_name: Labels
    steps: list[StepOut]
    lines: list[OrderLineOut]
    subtotal: Decimal | None
    fee: Decimal | None
    total: Decimal = Field(description="lines + delivery fee: what the courier collects (TND)")
    expected_on: date | None
    delivery: OrderDeliveryOut


class ConversationProductOut(BaseModel):
    id: uuid.UUID
    name: str
    price: Decimal | None
    photo: PhotoOut | None
    in_stock: bool
    published: bool = Field(description="the Marché shows it now")


class ConversationStoreFactsOut(BaseModel):
    """The buyer side's three facts about the store (never a mark)."""

    verification_kind: Literal["social", "native"] | None
    reply_hours: float | None = Field(
        description="median hours between a buyer's message and the store's next one, last 90 "
        "days; null under 3 samples"
    )
    orders_finished: int = Field(
        description="finished orders: delivered and received by the buyer (the facts "
        "record's count, commerce_facts.finished_sql)"
    )


class ReadyReplyOut(BaseModel):
    id: uuid.UUID
    title: str
    body: str = Field(description="{pseudo}, {commande} and {jour} stay raw: the page fills them")


class ConversationOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    side: Side
    other: OtherOut
    about: AboutOut
    can_write: bool
    closed: bool
    closes_at: datetime | None
    order: ConversationOrderOut | None
    product: ConversationProductOut | None
    store_facts: ConversationStoreFactsOut | None = Field(description="buyer side only")
    buyer_record: StoreOrderBuyerRecordOut | None = Field(
        description="store side, an order conversation, once the order is confirmed: facts over "
        "the buyer's other orders; each read is logged and the buyer sees it"
    )
    ready_replies: list[ReadyReplyOut] | None = Field(description="store side only")


class MessageItemOut(BaseModel):
    type: Literal["message"] = "message"
    id: uuid.UUID
    side: Side
    mine: bool
    body: str | None = Field(description="null when a moderator removed the message")
    photo: PhotoOut | None
    at: datetime
    masked: bool = Field(description="a phone number was replaced by a mask")
    pay_first: bool = Field(
        description="a store's message that asks to be paid before delivery: show a warning"
    )
    seen: bool = Field(description="mine only: the other side read it")
    removed: bool = Field(description="removed by a moderator")


class EventItemOut(BaseModel):
    """One of the order's own state changes, merged in the stream by time."""

    type: Literal["event"] = "event"
    status: str
    status_name: Labels
    at: datetime


StreamItem = Annotated[MessageItemOut | EventItemOut, Field(discriminator="type")]


class ConversationStreamOut(BaseModel):
    conversation: ConversationOut
    items: list[StreamItem] = Field(description="oldest first inside the page")
    next_before: str | None = Field(description="pass it as `before` for the older page")


# ---------- writing ----------


class ConversationOpenIn(BaseModel):
    product_id: uuid.UUID | None = Field(default=None, description="a question about a product")
    order_id: uuid.UUID | None = Field(default=None, description="the conversation of an order")
    body: str | None = Field(default=None, max_length=10_000, description="the first message")
    media_id: uuid.UUID | None = Field(default=None, description="its photo")


class MessageIn(BaseModel):
    body: str | None = Field(default=None, max_length=10_000)
    media_id: uuid.UUID | None = Field(
        default=None,
        description="a ready image you uploaded (POST /media/uploads, then complete), used nowhere",
    )


# ---------- ready replies ----------


class ReadyReplyIn(BaseModel):
    title: str = Field(min_length=1, max_length=64)
    body: str = Field(min_length=1, max_length=10_000)


class ReadyReplyPatchIn(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=64)
    body: str | None = Field(default=None, min_length=1, max_length=10_000)


class ReadyRepliesOut(BaseModel):
    items: list[ReadyReplyOut]
