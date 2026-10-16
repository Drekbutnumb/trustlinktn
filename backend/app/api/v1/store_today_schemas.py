"""Shapes of a store's "Aujourd'hui", its search bar and its automatic rules (build map DSH-1,
DSH-2, ACC-8; drawing `dashboard-desktop`). Facts only: numbers, ids and codes, never a buyer's
phone or address (they stay inside one order, logged, as before)."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.store_page_schemas import CodeNameOut

TaskKind = Literal[
    "order_to_confirm",
    "order_to_ship",
    "dispute_to_answer",
    "question",
    "review_to_answer",
    "order_finished",
    "low_stock",
    "call_before",
]
GroupKey = Literal["tonight", "tomorrow", "anytime"]


class TodayProductRefOut(BaseModel):
    id: uuid.UUID | None = Field(description="null for a line of an order-book order")
    name: str


class TodayOrderOut(BaseModel):
    """The order a task is about (one line of the queue: "Remettre #ORD-… au livreur")."""

    id: uuid.UUID
    reference: str
    total: Decimal
    currency: str
    governorate: CodeNameOut | None = Field(description="null for a pickup or an order-book order")
    first_product: TodayProductRefOut | None
    lines: int = Field(description="how many products the order holds")
    city: str | None
    delivery_mode: str | None = Field(description="`carrier`, `own` or `pickup` (null: order book)")
    buyer_nickname: str | None = Field(description="the buyer's public nickname (Marché orders)")


class TodayClaimOut(BaseModel):
    id: uuid.UUID
    case_number: str | None = Field(description="the public code, once the dispute is public")
    title: str | None = Field(
        description="the masked public title; null until the dispute is public, or when it uses a "
        "label word"
    )


class TodayQuestionOut(BaseModel):
    comment_id: uuid.UUID
    product: TodayProductRefOut
    author_nickname: str | None
    text: str


class TodayReviewOut(BaseModel):
    rating_id: uuid.UUID
    order_reference: str | None = Field(description="null for a rating proved by a receipt photo")
    stars: int = Field(description="a review's stars, or the four marks' mean rounded half up")
    criteria: dict[str, int] | None = Field(
        description="the older four marks as stored (1 to 5); null for a review as drawn"
    )
    shape: Literal["review", "criteria"] = Field(
        description="review: stars + comme annoncé + text + photos; criteria: the four marks"
    )
    as_described: bool | None = Field(description='the review\'s "comme annoncé ?"; else null')
    text: str | None = Field(description="null when none, or when it uses a label word")


class TodayStockOut(BaseModel):
    id: uuid.UUID
    name: str
    stock_left: int = Field(description="what is left of the variant that runs out first")
    days_left: float | None = Field(
        description="days of stock at the pace of the last sales; null: nothing sold lately"
    )
    options: dict[str, str] = Field(description="the variant, e.g. {colour: beige, size: m}")


class TodayTaskOut(BaseModel):
    key: str = Field(description="stable: `<kind>:<id>`, e.g. `order_to_confirm:<order id>`")
    kind: TaskKind
    deadline: datetime | None
    since: datetime = Field(description="when it started to wait for the store")
    order: TodayOrderOut | None = None
    claim: TodayClaimOut | None = None
    question: TodayQuestionOut | None = None
    review: TodayReviewOut | None = None
    product: TodayStockOut | None = None
    snoozable: bool = Field(
        default=False,
        description="'Rappeler demain' is offered (kinds of `store_task_snooze_kinds`)",
    )


class TodayGroupOut(BaseModel):
    key: GroupKey
    tasks: list[TodayTaskOut]


class TodayTilesOut(BaseModel):
    to_confirm: int = Field(description="placed Marché orders the store has not confirmed yet")
    to_ship: int = Field(description="confirmed orders not shipped yet")
    to_answer: int = Field(
        description="disputes waiting for the store's answer + reviews without one"
    )
    questions: int = Field(description="questions under its products without an answer")


class TodayOut(BaseModel):
    now: datetime
    groups: list[TodayGroupOut] = Field(
        description="`tonight` (before the end of today, Tunis time, late ones included), "
        "`tomorrow`, `anytime`; a group with no task is left out; soonest deadline first, "
        "none last"
    )
    tiles: TodayTilesOut
    snoozed: int = Field(
        default=0, description="tasks the owner put off, out of the groups until they come back"
    )
    snoozed_until: datetime | None = Field(
        default=None, description="when the first put-off task comes back"
    )


class StoreSearchOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str
    first_product_name: str | None
    created_at: datetime


class StoreSearchProductOut(BaseModel):
    id: uuid.UUID
    name: str
    status: str
    price: Decimal | None


class StoreSearchOut(BaseModel):
    orders: list[StoreSearchOrderOut]
    products: list[StoreSearchProductOut]


class StoreRulesOut(BaseModel):
    """A store's automatic rules (a rule never touches the facts record)."""

    auto_confirm_in_stock: bool = Field(
        description="a placed Marché order whose every line is in stock is confirmed at once"
    )
    message_on_ship: bool = Field(
        description="when the store ships an order, a message tells the buyer the parcel left"
    )
    call_before: list[CodeNameOut] = Field(
        description="governorates: a confirmed order sent there shows a 'call before' task"
    )
    photo_before_ship: bool = Field(
        description="the packing list asks for a photo of each parcel before it leaves"
    )
    preparation_default: str = Field(
        default="h24",
        description="the preparation delay a new product starts with (a code of "
        "`preparation_delays`, GET /reference/catalogue)",
    )
    weekly_summary: bool = Field(description="the Monday summary")
    night_reply: bool = Field(
        default=False,
        description="a buyer who writes during the quiet window (22 h to 8 h, settings) gets one "
        "automatic answer per conversation and night; it never counts as the store's answer",
    )


class StoreRulesIn(BaseModel):
    """Send the rules to change (a field left out stays as it is); a full body replaces them all."""

    auto_confirm_in_stock: bool | None = None
    message_on_ship: bool | None = None
    call_before: list[str] | None = Field(default=None, max_length=24)
    photo_before_ship: bool | None = None
    weekly_summary: bool | None = None
    preparation_default: str | None = Field(default=None, max_length=32)
    night_reply: bool | None = None


class TaskSnoozeOut(BaseModel):
    """A task put off ("Rappeler demain")."""

    key: str
    until: datetime = Field(description="when it comes back in the queue")


class TaskSnoozesClearedOut(BaseModel):
    """'Les remettre': how many put-off tasks came back."""

    restored: int


class WeeklyProductOut(BaseModel):
    id: uuid.UUID
    name: str


class WeeklySummaryPreviewOut(BaseModel):
    """'Ce que vous recevrez lundi à 9 h': the Monday summary as it reads now, with the numbers of
    the last whole week (Monday to Sunday, Tunis days). Numbers, ids and names only."""

    on: bool = Field(description="the owner kept the Monday summary on")
    next_at: datetime = Field(description="the next Monday at `store_weekly_summary_hour`, Tunis")
    week_start: date
    week_end: date = Field(description="the Sunday of that week")
    would_send: bool = Field(
        description="false when nothing happened or waits: no summary is sent then"
    )
    orders: int
    orders_before: int = Field(description="orders the week before")
    returned: int = Field(description="parcels that came back that week")
    returned_top_governorate: CodeNameOut | None
    best_product: WeeklyProductOut | None = Field(description="the most units sold that week")
    answer_hours_avg: float | None = Field(
        description="average wait of a buyer's message before the store's next one, in hours"
    )
    cash_waiting: Decimal = Field(description="what carriers still owe for delivered parcels")
    currency: str = "TND"


class TodaySinceOut(BaseModel):
    at: datetime = Field(description="since when (yesterday at this hour)")
    orders: int
    questions: int
    reviews: int
    delivered: int = Field(description="parcels delivered")


class TodayDayOut(BaseModel):
    day: date
    orders: int


class TodayGlanceOut(BaseModel):
    """The top of "Aujourd'hui": numbers only."""

    count: int = Field(description="the tasks waiting (as in `GET /me/store/today`)")
    most_urgent: TodayTaskOut | None = Field(description="the first task of the queue")
    since: TodaySinceOut
    orders_today: int = Field(description="orders placed today (Tunis), cancelled ones left out")
    orders_yesterday: int = Field(description="orders placed yesterday until this same hour")
    to_ship: int
    cash_waiting: Decimal = Field(description="the cash the carriers still hold (DLV-4)")
    cash_parcels: int
    reply_hours: float | None = Field(
        description="the store's median reply time, as its public page shows it"
    )
    week: list[TodayDayOut] = Field(description="the last seven days, oldest first, today last")
    week_total: int
    week_before: int = Field(description="orders in the seven days before")


class StoreHeaderOut(BaseModel):
    """The store chip at the top of every "Ma boutique" tab."""

    name: str
    slug: str | None = Field(description="its public page, for 'Voir comme un acheteur'")
    tier: str = Field(description="the public evidence-state tier (never a score)")


class StoreTabCountsOut(BaseModel):
    """The numbers on the "Ma boutique" tabs."""

    store: StoreHeaderOut

    today: int
    orders: int = Field(description="orders to confirm + orders to ship")
    messages: int = Field(description="conversations with something unread")
    reputation: int = Field(description="disputes + reviews to answer")
