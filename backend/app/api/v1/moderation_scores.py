"""Staff: see a target's internal score with its full breakdown, confirm the top tier."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.deps import DbSession, require_role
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


@router.get("/moderation/claims/{claim_id}/score", response_model=ScoreOut)
async def claim_target_score(claim_id: uuid.UUID, _: Staff, session: DbSession) -> ScoreOut:
    """Recomputes and returns the score of this claim's target, with the breakdown."""
    row = await TrustScoreService(session).recompute_for_claim(claim_id)
    await session.commit()
    return ScoreOut.of(row)


@router.get("/moderation/scores/pending", response_model=list[ScoreOut])
async def pending(_: Staff, session: DbSession) -> list[ScoreOut]:
    """Targets that reached "corroborated" and wait for a moderator's confirmation."""
    return [ScoreOut.of(t) for t in await TrustScoreService(session).pending_confirmations()]


@router.post("/moderation/scores/{cluster_id}/{side}/confirm", response_model=ScoreOut)
async def confirm(
    cluster_id: uuid.UUID,
    side: Literal["seller", "buyer", "delivery"],
    mod: Staff,
    session: DbSession,
) -> ScoreOut:
    """Confirms the top tier. A moderator involved in the target's claims can't."""
    row = await TrustScoreService(session).confirm_top_tier(mod, cluster_id, side)
    await session.commit()
    return ScoreOut.of(row)


@router.post("/admin/scores/recompute-all")
async def recompute_all(_: Admin, session: DbSession) -> dict[str, int]:
    n = await TrustScoreService(session).recompute_all()
    await session.commit()
    return {"recomputed": n}
