import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

from app.core.errors import AppError


class NotImplementedYetError(AppError):
    status_code = 501
    code = "not_implemented"


def _todo() -> NotImplementedYetError:
    return NotImplementedYetError("this part of the contract is not built yet")


class Labels(BaseModel):
    """One text in the three languages of the app (the web app shows its locale's)."""

    fr: str
    ar: str
    en: str


class MediaRef(BaseModel):
    """A picture of the store (logo, cover): the media id and a short-lived URL to show it."""

    id: uuid.UUID
    url: str


class StoreProfileOut(BaseModel):
    profile_id: uuid.UUID
    platform: str
    handle: str | None
    url: str
    name: str | None


class VerificationOut(BaseModel):
    state: Literal["none", "pending", "checking", "review", "refused", "expired", "verified"]
    kind: Literal["social", "native"] | None
    method: Literal["bio_code", "screenshot", "email"] | None
    challenge_id: uuid.UUID | None
    code: str | None
    expires_at: datetime | None
    attempts: int = 0
    last_check_result: str | None = None
    email_hint: str | None = None
    verified_at: datetime | None = None
    valid_until: datetime | None = None
    refused_reason: str | None = None


class SetupStepOut(BaseModel):
    key: Literal["identity", "delivery", "returns", "first_product"]
    done: bool
    skipped: bool = False


class StoreSetupOut(BaseModel):
    kind: Literal["page", "here"] | None
    profile: StoreProfileOut | None
    verification: VerificationOut
    locked_actions: list[str]
    available_actions: list[str]
    steps: list[SetupStepOut]
    ready_to_open: bool
    status: str
    opened_at: datetime | None = None
    page_url: str | None = None


class ShopHours(BaseModel):
    """Opening hours: per day a list of [open, close] in 24 h "HH:MM", or by appointment."""

    days: dict[Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"], list[list[str]]] = {}
    appointment: bool = False


class FaqItem(BaseModel):
    question: str = Field(min_length=3, max_length=160)
    answer: str = Field(min_length=3, max_length=600)


class StoreDetailsIn(BaseModel):
    """Send only the fields to change; `null` clears a field. Texts follow the community rules
    (no phone number, no label word)."""

    name: str | None = Field(default=None, min_length=2, max_length=80)
    tagline: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    store_type: str | None = None
    categories: list[str] | None = None
    hashtags: list[str] | None = None
    has_shop: bool | None = None
    shop_address: str | None = Field(default=None, max_length=200)
    shop_governorate: str | None = None
    shop_hours: ShopHours | None = None
    maps_url: str | None = None
    logo_media_id: uuid.UUID | None = None
    cover_media_id: uuid.UUID | None = None
    tint: str | None = None
    layout: str | None = None
    faq: list[FaqItem] | None = None
    return_policy: str | None = None
    return_policy_text: str | None = Field(default=None, max_length=1000)


class StoreDetailsOut(BaseModel):
    profile_id: uuid.UUID
    name: str | None
    tagline: str | None
    description: str | None
    store_type: str | None
    categories: list[str]
    hashtags: list[str]
    has_shop: bool | None
    shop_address: str | None
    shop_governorate: str | None
    shop_hours: ShopHours | None
    maps_url: str | None
    logo: MediaRef | None
    cover: MediaRef | None
    tint: str | None
    layout: str | None
    faq: list[FaqItem]
    return_policy: str | None
    return_policy_text: str | None
    updated_at: datetime | None


class DeliveryZoneIO(BaseModel):
    governorate: str
    served: bool = True
    fee: Decimal | None = Field(default=None, ge=0, max_digits=8, decimal_places=3)
    delay_days: int | None = Field(default=None, ge=0, le=30)


class StoreDeliveryIn(BaseModel):
    ships_from: str | None = None
    modes: list[str] = []
    fee_plan: str | None = None
    flat_fee: Decimal | None = Field(default=None, ge=0, max_digits=8, decimal_places=3)
    south_fee: Decimal | None = Field(default=None, ge=0, max_digits=8, decimal_places=3)
    default_delay_days: int | None = Field(default=None, ge=0, le=30)
    zones: list[DeliveryZoneIO] = []
    parcel_supplements: dict[
        str, Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=3)]
    ] = {}


class StoreDeliveryOut(StoreDeliveryIn):
    updated_at: datetime | None = None


class DeliveryQuoteOut(BaseModel):
    governorate: str
    served: bool
    fee: Decimal | None
    delay_days: int | None
    modes: list[str]


class StoreTypeRef(BaseModel):
    code: str
    name: Labels
    hint: Labels | None


class CategoryRef(BaseModel):
    code: str
    name: Labels
    parent: str | None


class GovernorateRef(BaseModel):
    code: str
    name: Labels
    region: Literal["north", "centre", "south"]
    lat: float
    lng: float


class ReturnPolicyRef(BaseModel):
    code: str
    title: Labels
    text: Labels


class LabelledRef(BaseModel):
    code: str
    name: Labels


class StoreReferenceOut(BaseModel):
    store_types: list[StoreTypeRef]
    categories: list[CategoryRef]
    governorates: list[GovernorateRef]
    return_policies: list[ReturnPolicyRef]
    delivery_modes: list[LabelledRef]
    fee_plans: list[LabelledRef]
    tints: list[str]
    layouts: list[str]
    limits: dict[str, Any]
