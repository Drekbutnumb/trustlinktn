import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.deps import DbSession, require_role
from app.core.errors import NotFoundError
from app.models.credibility import TrustScore
from app.models.users import User
from app.services.trust_score import TrustScoreService

router = APIRouter(prefix="/api/v1", tags=["moderation: trust score"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Admin = Annotated[User, Depends(require_role("admin"))]

BREAKDOWN = (
    "how the number was made: `claims` (per reviewed claim: `weight` = the product of "
    "`factors` type, evidence, credibility, outcome, decay; `counted` = the heaviest claim of "
    "its group, the one that counts), `groups` (reporters counted as one: `claim_ids`, "
    "`reporters`, `weight`, `reasons` {code: n} and `links` [{code, a, b, ...}] with code "
    "same_identity_group | same_device | same_file | similar_photo | same_network | "
    "created_together), `raw` (sum of the groups' weights; score = 100 * (1 - e^(-raw / "
    "saturation))), `held_by` (open watcher alerts that keep the top tier from being "
    "proposed), `params`, and the counts"
)


class ScoreOut(BaseModel):
    cluster_id: uuid.UUID
    side: str
    score: float
    tier: str
    proposed_tier: str | None
    score_version: str
    breakdown: dict = Field(description=BREAKDOWN)
    computed_at: datetime

    @classmethod
    def of(cls, t: TrustScore) -> "ScoreOut":
        return cls(
            cluster_id=t.cluster_id,
            side=t.side,
            score=t.score,
            tier=t.tier,
            proposed_tier=t.proposed_tier,
            score_version=t.score_version,
            breakdown=t.breakdown,
            computed_at=t.computed_at,
        )


class RecomputedOut(BaseModel):
    recomputed: int


class WhatIfSettingsIn(BaseModel):
    """Score settings to try instead of the saved ones (left out: the saved value)."""

    score_saturation: float | None = Field(None, ge=0.1, le=100)
    score_half_life_days: float | None = Field(None, ge=1, le=36500)
    corroboration_min_reporters: int | None = Field(None, ge=1, le=100)
    corroborated_score_enter: float | None = Field(None, ge=0, le=100)
    corroborated_score_stay: float | None = Field(None, ge=0, le=100)
    score_ip_max_accounts: int | None = Field(
        None, ge=0, le=1000, description="0 or 1: reporters are never joined by network"
    )
    score_ip_window_days: float | None = Field(None, ge=1, le=365)
    score_created_together_hours: float | None = Field(None, ge=0, le=720)
    image_phash_max_distance: int | None = Field(None, ge=0, le=32)


class WhatIfIn(BaseModel):
    """A dry run: the target's score without some claims, or with other settings."""

    without_claim_ids: list[uuid.UUID] = Field(
        default_factory=list, max_length=200, description="claims left out of the dry run"
    )
    settings: WhatIfSettingsIn = Field(default_factory=WhatIfSettingsIn)


class WhatIfOut(BaseModel):
    """What the score would be. Nothing is saved: `now_*` is the stored score."""

    cluster_id: uuid.UUID
    side: str
    score: float
    tier: str
    proposed_tier: str | None
    score_version: str
    breakdown: dict = Field(description=BREAKDOWN)
    now_score: float | None
    now_tier: str | None
    without: list[str]
    settings: dict[str, float]
    saved: Literal[False] = False


@router.get(
    "/moderation/claims/{claim_id}/score",
    response_model=ScoreOut,
    summary="Score of a claim's target",
)
async def get_claim_target_score(claim_id: uuid.UUID, _: Staff, session: DbSession) -> ScoreOut:
    """Moderator or admin. Recomputes and returns the internal score of this claim's
    target, with the breakdown. Staff only: no public route ever returns the number.
    Errors: `403 forbidden`, `404 not_found` (unknown claim)."""
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    if row is None:
        raise NotFoundError("claim not found")
    await session.commit()
    return ScoreOut.of(row)


@router.get(
    "/moderation/scores/pending", response_model=list[ScoreOut], summary="Top tiers to confirm"
)
async def list_pending_top_tiers(_: Staff, session: DbSession) -> list[ScoreOut]:
    """Moderator or admin. Targets that reached "corroborated" and wait for a
    moderator's confirmation, highest score first.
    Errors: `403 forbidden`."""
    return [ScoreOut.of(t) for t in await TrustScoreService(session).pending_confirmations()]


@router.post(
    "/moderation/scores/{cluster_id}/{side}/confirm",
    response_model=ScoreOut,
    summary="Confirm a top tier",
)
async def confirm_top_tier(
    cluster_id: uuid.UUID,
    side: Literal["seller", "buyer", "delivery"],
    mod: Staff,
    session: DbSession,
) -> ScoreOut:
    """Moderator or admin not involved in the target's claims. Confirms the top tier;
    returns the score.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found` (no score for
    this target), `400 nothing_to_confirm`."""
    row = await TrustScoreService(session).confirm_top_tier(mod, cluster_id, side)
    await session.commit()
    return ScoreOut.of(row)


@router.post(
    "/moderation/scores/{cluster_id}/{side}/what-if",
    response_model=WhatIfOut,
    summary="Try the score without a claim or with other settings",
)
async def score_what_if(
    cluster_id: uuid.UUID,
    side: Literal["seller", "buyer", "delivery"],
    body: WhatIfIn,
    _: Staff,
    session: DbSession,
) -> WhatIfOut:
    """Moderator or admin. Recomputes the target's internal score as it would be without
    the listed claims and with the given settings, with the full breakdown. Nothing is
    saved and no tier changes. Staff only: no public route ever returns the number.
    Errors: `403 forbidden`, `404 not_found` (no such group), `422 validation_error`."""
    result = await TrustScoreService(session).what_if(
        cluster_id,
        side,
        without=set(body.without_claim_ids),
        settings=body.settings.model_dump(exclude_none=True),
    )
    return WhatIfOut(**result)


@router.post(
    "/admin/scores/recompute-all", response_model=RecomputedOut, summary="Recompute every score"
)
async def recompute_all_scores(_: Admin, session: DbSession) -> dict[str, int]:
    """Admin. Recomputes every target's score (e.g. after changing weights). Returns
    how many.
    Errors: `403 forbidden`."""
    n = await TrustScoreService(session).recompute_all()
    await session.commit()
    return {"recomputed": n}
