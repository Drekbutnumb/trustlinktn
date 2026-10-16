"""Shapes of a store's own settings (build map ACC-8, section 8b-2; drawing `settings-desktop`)."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.store_page_schemas import CodeNameOut


class StoreHolidaysOut(BaseModel):
    """'Congés prévus' (Ma boutique > Réglages): Tunis days, both included."""

    first_day: date = Field(description="the store pauses itself that day")
    last_day: date = Field(description="it reopens by itself the day after")


class StoreHolidaysIn(BaseModel):
    first_day: date = Field(description="today or later (or the planned first day, unchanged)")
    last_day: date = Field(description="not before the first day; `store_holiday_max_days` at most")


class StoreSettingsOut(BaseModel):
    """A store's settings: where the store stands, the switches of its settings page, the modes of
    its delivery, its own business number. Facts only."""

    profile_id: uuid.UUID = Field(description="the store's profile id (business number routes)")
    slug: str | None = Field(description="its public page: /stores/<slug> (null before it opened)")
    status: Literal["in_preparation", "open", "paused", "closed"]
    paused_at: datetime | None = Field(description="since when it is paused (status `paused`)")
    closed_at: datetime | None = Field(description="when it closed (status `closed`)")
    reopen_until: datetime | None = Field(
        description="the last moment the owner can reopen it (status `closed`: closed_at + "
        "`store_reopen_days`)"
    )
    name: str
    verification_kind: Literal["social", "native"] = Field(
        description="`social`: verified by a code on its page elsewhere; `native`: born on "
        "TrustLinkTN"
    )
    sells: list[CodeNameOut] = Field(description="the categories of its published products")
    show_phone_without_click: bool = Field(
        description="its business number is on its public page without a click"
    )
    public_questions: bool = Field(
        description="anyone can ask a question under its products (off: a private question)"
    )
    daily_summary: bool = Field(description="the morning summary")
    pickup: bool = Field(description="the delivery mode `pickup` is on")
    own_delivery: bool = Field(description="the delivery mode `own` is on")
    business_phone: str | None = Field(
        description="its own SMS-confirmed business number, E.164 (never the owner's phone)"
    )
    paused_by: Literal["owner", "holiday"] | None = Field(
        default=None,
        description="status `paused`: by the owner's switch, or by its planned holidays",
    )
    holidays: StoreHolidaysOut | None = Field(
        default=None, description="its planned holidays (null: none planned)"
    )


class StoreSettingsPatchIn(BaseModel):
    """Send only the switches to change (a switch left out stays as it is)."""

    show_phone_without_click: bool | None = None
    public_questions: bool | None = None
    daily_summary: bool | None = None
    pickup: bool | None = Field(
        default=None, description="turns the delivery mode `pickup` on / off"
    )
    own_delivery: bool | None = Field(
        default=None, description="turns the delivery mode `own` on / off"
    )


class StoreCloseStartOut(BaseModel):
    challenge_id: uuid.UUID
    expires_at: datetime


class StoreCloseIn(BaseModel):
    challenge_id: uuid.UUID
    code: str = Field(pattern=r"^\d{6}$", description="the 6-digit code texted to the owner")
    name: str = Field(
        min_length=1,
        max_length=120,
        description="the store's name, typed again (case and spaces are ignored)",
    )
