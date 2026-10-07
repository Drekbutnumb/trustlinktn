"""Shapes of a store's inbox (section 9c part J; drawing `dashboard-desktop`, tab Messages). A
buyer's phone and address are never here (they stay inside one order, logged); a question stays
anonymous for the store until an order exists; texts are shown as their own screens show them (a
review's text or answer with a label word is withheld, a message a moderator removed has no
text)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.conversation_schemas import (
    ConversationOrderOut,
    ConversationProductOut,
    PhotoOut,
)
from app.api.v1.review_schemas import ReviewPhotoOut

Filter = Literal["all", "todo", "order", "question", "review"]
Side = Literal["buyer", "store"]


class InboxRefsOut(BaseModel):
    """Where the thread lives, so the app can open the order, the product or the conversation."""

    conversation_id: uuid.UUID | None = Field(
        default=None, description="an order conversation or a private question (messaging)"
    )
    order_id: uuid.UUID | None = None
    order_reference: str | None = None
    product_id: uuid.UUID | None = Field(
        default=None, description="the product asked about, or the first line of the order"
    )
    product_name: str | None = None
    comment_id: uuid.UUID | None = Field(
        default=None, description="a public question or comment under a product"
    )
    rating_id: uuid.UUID | None = Field(default=None, description="a published review")


class InboxCountsOut(BaseModel):
    """How many threads each filter holds, whatever filter is on."""

    all: int
    todo: int = Field(description="waiting for the store's answer")
    order: int
    question: int = Field(description="questions and comments, public or private")
    review: int


class InboxItemOut(BaseModel):
    key: str = Field(description="`conversation:<id>`, `comment:<id>` or `review:<id>`")
    kind: Literal["order", "question", "comment", "review"]
    who: str | None = Field(
        description="a nickname, never a phone: the buyer of an order, the author of a public "
        "question or comment, the buyer of a reviewed order; null for a private question "
        "(anonymous for the store) and a review without an order"
    )
    at: datetime = Field(description="the last activity of the thread")
    excerpt: str = Field(
        description="the last word of the thread, numbers masked, at most "
        "`store_inbox_excerpt_chars` characters (empty: a photo, or a text withheld)"
    )
    last_side: Side | None = Field(description="who wrote the last word (null: nothing yet)")
    photo: bool = Field(description="the last message is a photo (conversations)")
    waiting: bool = Field(
        description="the last word is not the store's and the thread can still be answered"
    )
    title: str | None = Field(
        description="what it is about: the order reference for an order, else the product's name"
    )
    public: bool = Field(description="the answer is public (a question, a comment, a review)")
    stars: int | None = Field(default=None, description="a review's mark, 1 to 5")
    refs: InboxRefsOut


class InboxPageOut(BaseModel):
    counts: InboxCountsOut
    items: list[InboxItemOut] = Field(
        description="waiting threads first, then the newest activity first"
    )
    next_cursor: str | None


class InboxMessageOut(BaseModel):
    id: uuid.UUID
    side: Side
    mine: bool = Field(description="the store wrote it")
    who: str | None = Field(description="a nickname for a buyer's word when one may be shown")
    text: str | None = Field(
        description="null: no text (a photo only, a review without words, a message a moderator "
        "removed, or a text withheld because it holds a label word)"
    )
    photo: PhotoOut | None = None
    at: datetime
    masked: bool = Field(description="a phone number was masked in it")
    pay_first: bool = Field(description="a store's word that asks to be paid before delivery")
    removed: bool = Field(description="a moderator removed it (after a report)")
    hidden: bool = Field(description="the text is withheld (a label word)")


class InboxReviewOut(BaseModel):
    stars: int
    as_described: bool | None = Field(description='the buyer\'s "comme annoncé ?"; null: older')
    photos: list[ReviewPhotoOut] = Field(description="only the photos a moderator checked")
    useful_count: int


class InboxThreadOut(InboxItemOut):
    messages: list[InboxMessageOut] = Field(description="oldest first")
    truncated: bool = Field(
        description="older messages were left out (`store_inbox_thread_messages`)"
    )
    product: ConversationProductOut | None
    order: ConversationOrderOut | None
    review: InboxReviewOut | None
    can_answer: bool
    blocked_code: str | None = Field(
        description="why it cannot be answered now: `conversation_closed`, `already_replied`, "
        "`product_not_found` (the product is not on the Marché now)"
    )
    closes_at: datetime | None = Field(description="when an order conversation closes")


class InboxAnswerIn(BaseModel):
    text: str = Field(max_length=4000, description="checked by the rules of its source")


class InboxDraftOut(BaseModel):
    """A proposed answer. The store reads it, edits it and sends it with `POST .../answer`: nothing
    is ever sent by itself."""

    text: str | None = Field(description="null: nothing to propose")
    source: Literal["ready_reply", "faq", "delivery", "ai"] | None
    engine: Literal["internal", "external"] = Field(
        description="`external`: an AI provider wrote it; `internal`: the store's own words and "
        "delivery zones, no provider needed"
    )
