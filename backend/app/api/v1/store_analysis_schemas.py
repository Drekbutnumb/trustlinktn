"""Shapes of a store's Analyse and Audience tabs (build map DSH-4 and DSH-5, section 9b; drawing
`dashboard-desktop`, tab Analyse: "Quatre réponses" and "Audience").

Numbers only: never who looked or who ordered, never a buyer's phone or address, never the trust
score. A cell that counts fewer than `audience_min_people` (5) people is `under_five`: its numbers
are null ("moins de 5").
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.api.v1.my_store_schemas import Labels

# ---------- recording the views ----------


class ProductViewsIn(BaseModel):
    """Where a reader saw products. `place`: a code of the setting `product_view_places`
    (market_feed, market_search, store_page, community_post, product_window, saved, home).
    `opened_id`: the product whose window was opened from there."""

    place: str = Field(min_length=1, max_length=16)
    product_ids: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=200,
        description="the products on screen (at most `views_batch_max`: 60)",
    )
    opened_id: uuid.UUID | None = Field(
        default=None, description="the product opened from this place (counts as seen too)"
    )
    governorate: str | None = Field(
        default=None,
        max_length=32,
        description="the reader's governorate code (default: the one saved with the account)",
    )


# ---------- DSH-4: the four answers ----------


class AnalysisGovernorateOut(BaseModel):
    code: str
    name: Labels
    sent: int
    returned: int


class AnalysisReasonOut(BaseModel):
    code: str = Field(description="a code of the setting `analysis_return_reasons`")
    n: int


class AnalysisLossesOut(BaseModel):
    """ "Où est-ce que je perds de l'argent ?": parcels that came back (returned or refused)."""

    sent: int = Field(description="parcels handed over in the period (not pickups)")
    returned: int = Field(description="of those, returned or refused at the door")
    fees_lost: Decimal = Field(description="the delivery fees of the parcels that came back")
    currency: str
    by_governorate: list[AnalysisGovernorateOut] = Field(
        description="governorates with a parcel sent, the most returned first"
    )
    reasons: list[AnalysisReasonOut] = Field(description="why, when the store said it")
    call_rule_on: list[str] = Field(
        description="governorate codes of the store's rule 'call before shipping'"
    )


class AnalysisSellsRowOut(BaseModel):
    """ "Qu'est-ce qui se vend ?": one product. `views` and `opens` count people (a reader counts
    once per product); under 5 people they are hidden."""

    product_id: uuid.UUID
    name: str
    views: int | None = Field(description="people who saw it; null when under 5 people")
    opens: int | None = Field(description="people who opened its window; null when under 5")
    saves: int
    orders: int = Field(description="orders with it in the period (cancelled or declined: no)")
    rate: float | None = Field(
        description="orders per 100 people who saw it; null when under 5 people saw it"
    )
    under_five: bool


class AnalysisPicturedProductOut(BaseModel):
    product_id: uuid.UUID
    name: str
    yes: int
    no: int


class AnalysisPicturedOut(BaseModel):
    """ "Est-ce comme sur la photo ?": the answers that are shown (both sides answered, or the
    timer counted), by the day they were shown."""

    yes: int
    no: int
    products: list[AnalysisPicturedProductOut]


class AnalysisCarrierOut(BaseModel):
    """ "Mon livreur est-il fiable ?": the store's own parcels with one company."""

    code: str
    name: str
    parcels: int
    returned: int
    days_median: float | None = Field(
        description="median days from shipping to delivery; null when none was delivered"
    )


class AnalysisDayOut(BaseModel):
    day: date = Field(description="a Tunis day")
    orders: int
    previous: int = Field(description="orders on the same day of the period before")


class AnalysisHourOut(BaseModel):
    hour: int = Field(ge=0, le=23, description="Tunis hour")
    orders: int


class StoreAnalysisOut(BaseModel):
    """The store's four answers for `days` days, and the day-by-day and hour-by-hour orders."""

    days: int
    losses: AnalysisLossesOut
    sells: list[AnalysisSellsRowOut]
    pictured: AnalysisPicturedOut
    carriers: list[AnalysisCarrierOut]
    per_day: list[AnalysisDayOut] = Field(description="one entry per day, oldest first")
    hours: list[AnalysisHourOut] = Field(description="24 entries, orders by hour of the day")


# ---------- DSH-5: the audience ----------


class AudienceDeltasOut(BaseModel):
    """Against the period before: in % (null when there was nothing before); followers in units."""

    people: float | None
    views: float | None
    interactions: float | None
    followers: int


class AudiencePlaceOut(BaseModel):
    place: str = Field(description="a code of the setting `product_view_places`")
    people: int | None = Field(description="null when under 5 people")
    views: int | None = Field(description="null when under 5 people")
    opens: int | None = Field(description="null when under 5 people")
    under_five: bool


class AudienceGovernorateOut(BaseModel):
    code: str
    name: Labels
    people: int | None = Field(description="null when under 5 people")
    under_five: bool


class AudienceHourOut(BaseModel):
    hour: int = Field(ge=0, le=23, description="Tunis hour")
    views: int


class AudienceActionOut(BaseModel):
    kind: Literal["save", "useful", "share", "question", "follow"]
    n: int


class AudiencePostOut(BaseModel):
    """One of the store's community posts of the period: the owner's numbers, nothing else."""

    model_config = ConfigDict(from_attributes=True)

    post_id: uuid.UUID
    title: str
    community_name: str | None
    created_at: datetime
    views: int
    reactions: int
    comments: int


class StoreAudienceOut(BaseModel):
    """Who saw the store's products, in numbers: where, from which governorate, at which hour."""

    days: int
    people: int = Field(description="different people who saw a product of the store")
    views: int
    interactions: int = Field(description="the sum of `actions`")
    followers: int = Field(description="followers now")
    deltas: AudienceDeltasOut
    places: list[AudiencePlaceOut] = Field(description="most views first")
    governorates: list[AudienceGovernorateOut] = Field(description="most people first")
    hours: list[AudienceHourOut] = Field(description="24 entries, views by hour of the day")
    actions: list[AudienceActionOut]
    posts: list[AudiencePostOut] = Field(description="the store's posts of the period")
