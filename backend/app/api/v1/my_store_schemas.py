"""API shapes of the store owner's routes (build map section 1), fixed before the services:
`my_store.py` (verification + set-up) and `store_details.py` (details, delivery, quote, reference)
both import from here. Change a shape only as the lead, then save openapi.json and `pnpm gen:api`.
"""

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
    platform: str  # instagram | facebook | tiktok | tayara | trustlinktn (a store born here)
    handle: str | None
    url: str
    name: str | None  # the details' name, else the handle


class VerificationOut(BaseModel):
    # none: no challenge yet; pending: code to publish / e-mail to confirm; checking: we are
    # reading the page; review: a screenshot or a disputed page waits for a moderator; refused:
    # a moderator refused (reason given); expired: the 48 h code ran out; verified.
    state: Literal["none", "pending", "checking", "review", "refused", "expired", "verified"]
    kind: Literal["social", "native"] | None  # social: a page elsewhere; native: born here
    method: Literal["bio_code", "screenshot", "email"] | None
    challenge_id: uuid.UUID | None
    code: str | None  # TL-XXXXXX, the code to put on the page (social only)
    expires_at: datetime | None  # end of the 48 h code (social only)
    attempts: int = 0
    last_check_result: str | None = None  # found | not_found | blocked | page_unreachable ...
    email_hint: str | None = None  # native: where the code went, masked ("a•••@gmail.com")
    verified_at: datetime | None = None
    valid_until: datetime | None = None  # social: the 90-day end; native: null (never expires)
    refused_reason: str | None = None  # a moderator's words, or "already verified by someone else"


class SetupStepOut(BaseModel):
    key: Literal["identity", "delivery", "returns", "first_product"]
    done: bool
    skipped: bool = False  # first_product only ("Passer pour l'instant")


class StoreSetupOut(BaseModel):
    kind: Literal["page", "here"] | None  # null: not a store account (then everything is empty)
    profile: StoreProfileOut | None
    verification: VerificationOut
    # What verification unlocks, and what a store can already do (codes; the app words them).
    # locked: add_product, receive_orders, publish_as_store, check_buyer, report_buyer,
    # public_page, claim_as_store. available: browse, buy, read, contact_moderator.
    locked_actions: list[str]
    available_actions: list[str]
    steps: list[SetupStepOut]  # always the four, in order
    ready_to_open: bool  # verified, identity + delivery + returns done, product done or skipped
    status: str  # store_statuses: in_preparation | open | paused | closed
    opened_at: datetime | None = None
    page_url: str | None = None  # the public page link (share it), once open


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
    tagline: str | None = Field(default=None, max_length=160)  # "en une phrase"
    description: str | None = Field(default=None, max_length=2000)
    store_type: str | None = None  # store_types code
    categories: list[str] | None = None  # categories codes
    hashtags: list[str] | None = None  # up to 5 (setting); "#" optional, normalised
    has_shop: bool | None = None
    shop_address: str | None = Field(default=None, max_length=200)
    shop_governorate: str | None = None  # governorates code
    shop_hours: ShopHours | None = None
    maps_url: str | None = None  # a Google Maps link only
    logo_media_id: uuid.UUID | None = None  # a finished upload of mine (POST /media/uploads)
    cover_media_id: uuid.UUID | None = None
    tint: str | None = None  # store_tints code
    layout: str | None = None  # store_layouts code
    faq: list[FaqItem] | None = None
    return_policy: str | None = None  # return_policy_kinds code (clears return_policy_text)
    return_policy_text: str | None = Field(default=None, max_length=1000)  # (clears the code)


class StoreDetailsOut(BaseModel):
    profile_id: uuid.UUID
    name: str | None
    tagline: str | None
    description: str | None
    store_type: str | None
    categories: list[str]
    hashtags: list[str]  # normalised, without "#"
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
    governorate: str  # governorates code
    served: bool = True
    fee: Decimal | None = Field(default=None, ge=0, max_digits=8, decimal_places=3)
    delay_days: int | None = Field(default=None, ge=0, le=30)


class StoreDeliveryIn(BaseModel):
    ships_from: str | None = None  # governorates code
    modes: list[str] = []  # delivery_modes codes (at least one to count as done)
    fee_plan: str | None = None  # delivery_fee_plans code: flat | flat_south | per_governorate
    flat_fee: Decimal | None = Field(default=None, ge=0, max_digits=8, decimal_places=3)
    south_fee: Decimal | None = Field(default=None, ge=0, max_digits=8, decimal_places=3)
    default_delay_days: int | None = Field(default=None, ge=0, le=30)
    zones: list[DeliveryZoneIO] = []  # per_governorate plan: one line per governorate
    # What a bigger parcel adds to the fee, by parcel size code (parcel_sizes):
    # {"medium": "3.000", "large": "15.000"}. A size left out adds nothing. The quote adds it for
    # a product of that size.
    parcel_supplements: dict[
        str, Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=3)]
    ] = {}


class StoreDeliveryOut(StoreDeliveryIn):
    updated_at: datetime | None = None


class DeliveryQuoteOut(BaseModel):
    governorate: str
    served: bool
    fee: Decimal | None  # TND, 3 decimals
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
    # hashtags_max, tagline_min, name_max, faq_max, ... (settings)
    limits: dict[str, Any]
