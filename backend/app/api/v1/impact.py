from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import DbSession, RedisDep, require_role
from app.models.users import User
from app.services.impact.service import compute, transparency

router = APIRouter(prefix="/api/v1", tags=["impact"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]

COUNT = "a count; null on the public page when under `min_count` (0 is always shown)"


class _Part(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ImpactAnswersOut(_Part):
    """Claims whose reported side was asked to answer, and how they answered."""

    asked: int | None = Field(description=f"claims with an answer deadline: {COUNT}")
    answered: int | None = Field(description="the reported side answered (a reply or a settlement)")
    answered_in_time: int | None = Field(description="the first answer came before the deadline")
    median_hours: float | None = Field(
        description="median hours from being told to the first answer (null under `min_count` "
        "answers on the public page)"
    )
    timed: int | None = Field(description="answers the median is computed on")


class ImpactOutcomeRowOut(_Part):
    """Closed claims of one claim type by outcome category. Never a store or a person."""

    type: str = Field(description="a claim type code, `untyped` or `other` (the smaller types)")
    total: int | None
    resolved: int | None
    unanswered: int | None
    contested: int | None
    dismissed: int | None


class ImpactAppealsOut(_Part):
    """Appeals against a decision, and what the second moderator decided."""

    filed: int | None
    decided: int | None
    overturned: int | None = Field(description="the decision was changed")
    upheld: int | None


class ImpactFastTrackOut(_Part):
    """Claims the automatic checks sent to final review, and what the moderator then did."""

    fast_tracked: int | None
    confirmed: int | None = Field(description="a moderator confirmed them (they count)")
    pulled_back: int | None = Field(description="a moderator pulled them back")
    waiting: int | None


class ImpactPublicPathOut(_Part):
    """Disputes published as "Non vérifié" before any review, and what came after."""

    published_unverified: int | None
    then_verified: int | None = Field(description="a moderator then verified them")
    pulled_back: int | None
    still_unverified: int | None


class ImpactAbuseOut(_Part):
    """Abuse stopped or flagged by the platform's own rules. Counts only."""

    label_words_refused: int | None = Field(
        description="texts and messages refused for a label word"
    )
    numbers_refused: int | None = Field(description="texts refused for a phone number")
    refused_in_messages: int | None = Field(description="of those refusals, in order messages")
    reused_files: int | None = Field(description="claims whose files were sent before")
    edit_signs: int | None = Field(description="claims with signs of editing in a file")
    strikes: int | None = Field(description="strikes given for claims")
    strike_restrictions: int | None = Field(description="restrictions set by strikes")
    lookalike_checks: int | None = Field(
        description="checks of a page whose name looks like a verified store's"
    )
    pay_first_warnings: int | None = Field(
        description="store messages asking to be paid first (the buyer was warned)"
    )


class ImpactLookupsOut(_Part):
    """Store checks, and orders whose buyer checked the store first."""

    store_lookups: int | None
    orders: int | None = Field(description="orders with a buyer account")
    checked_before: int | None = Field(
        description="of those, the buyer had looked the store up before ordering"
    )


class ImpactOut(_Part):
    """Impact and fairness numbers. Counts only: never a list, a person or a store ranking."""

    since: date | None = Field(description="first day counted (null: since the start)")
    until: date
    min_count: int | None = Field(
        description="public page: counts under it are hidden (null: staff, exact counts)"
    )
    claims_filed: int | None
    answers: ImpactAnswersOut
    outcomes: list[ImpactOutcomeRowOut]
    appeals: ImpactAppealsOut
    fast_track: ImpactFastTrackOut
    public_path: ImpactPublicPathOut
    abuse: ImpactAbuseOut
    lookups: ImpactLookupsOut
    computed_at: datetime


@router.get("/admin/impact", response_model=ImpactOut, summary="Impact and fairness numbers")
async def get_admin_impact(
    _: Staff,
    session: DbSession,
    days: int | None = Query(default=None, ge=1, le=3650, description="last N days; all if none"),
) -> ImpactOut:
    """Staff (moderators and administrators). The impact and fairness numbers, exact: share of
    claims the reported side answered and the median time to answer, outcomes by claim type,
    appeals overturned, fast-track confirmed / pulled back, disputes published "Non vérifié"
    then verified, abuse stopped (label words and numbers refused, reused files, edit signs,
    strikes, lookalike pages checked, pay-first warnings), lookups before an order. Counts
    only: never a list, a person or a store.
    Errors: `401 unauthorized`, `403 forbidden`, `422 invalid_input` (`days` out of range)."""
    return ImpactOut.model_validate(await compute(session, days))


@router.get(
    "/public/transparency", response_model=ImpactOut, summary="Transparency: the public numbers"
)
async def get_public_transparency(session: DbSession, redis: RedisDep) -> ImpactOut:
    """Anyone, no sign-in. The same numbers as the staff page since the start, counts only:
    a count under `transparency_min_count` is null (0 is shown), a claim type under it is left
    out and the median needs as many answers. Never a list, a person or a store ranking.
    Cached a few minutes (setting `transparency_cache_seconds`)."""
    return ImpactOut.model_validate(await transparency(session, redis))
