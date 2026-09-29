"""Staff: see a target's internal score with its full breakdown, confirm the top tier."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.deps import DbSession, require_role
from app.core.errors import NotFoundError
from app.models.credibility import TrustScore
from app.models.users import User
from app.services.trust_score import TrustScoreService

router = APIRouter(prefix="/api/v1", tags=["moderation: trust score"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Admin = Annotated[User, Depends(require_role("admin"))]


class ScoreOut(BaseModel):
    cluster_id: uuid.UUID
    side: str
    score: float  # internal only, never shown publicly
    tier: str
    proposed_tier: str | None
    score_version: str
    breakdown: dict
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
    recomputed: int  # how many target scores were recomputed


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
    "/admin/scores/recompute-all", response_model=RecomputedOut, summary="Recompute every score"
)
async def recompute_all_scores(_: Admin, session: DbSession) -> dict[str, int]:
    """Admin. Recomputes every target's score (e.g. after changing weights). Returns
    how many.

    Errors: `403 forbidden`."""
    n = await TrustScoreService(session).recompute_all()
    await session.commit()
    return {"recomputed": n}
