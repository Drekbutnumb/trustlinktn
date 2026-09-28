import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, require_role
from app.api.v1.claims import ClaimSummaryOut
from app.models.claims import ClaimOutcome, ClaimResolution
from app.models.users import User
from app.services.outcomes import OutcomeService

router = APIRouter(prefix="/api/v1", tags=["outcomes"])


def get_outcome_service(session: DbSession) -> OutcomeService:
    return OutcomeService(session)


Service = Annotated[OutcomeService, Depends(get_outcome_service)]
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


class OutcomeOut(BaseModel):
    code: str
    description: str
    category: str
    set_by: str
    applies_to: str


class ProposeIn(BaseModel):
    outcome: str = Field(max_length=32)
    note: str | None = Field(default=None, max_length=500)


class ResolutionOut(BaseModel):
    id: uuid.UUID
    outcome: str
    proposed_role: str
    note: str | None
    created_at: datetime

    @classmethod
    def of(cls, r: ClaimResolution) -> "ResolutionOut":
        return cls(
            id=r.id,
            outcome=r.outcome_code,
            proposed_role=r.proposed_role,
            note=r.note,
            created_at=r.created_at,
        )


class ModeratorOutcomeIn(BaseModel):
    outcome: str = Field(max_length=32)
    reason: str = Field(min_length=10, max_length=2000)


@router.get("/claim-outcomes", response_model=list[OutcomeOut])
async def list_outcomes(session: DbSession) -> list[OutcomeOut]:
    rows = await session.scalars(select(ClaimOutcome).where(ClaimOutcome.active))
    return [
        OutcomeOut(
            code=o.code,
            description=o.description,
            category=o.category,
            set_by=o.set_by,
            applies_to=o.applies_to,
        )
        for o in rows
    ]


@router.post(
    "/claims/{claim_id}/resolutions",
    response_model=ResolutionOut,
    status_code=status.HTTP_201_CREATED,
)
async def propose_resolution(
    claim_id: uuid.UUID, body: ProposeIn, user: CurrentUser, svc: Service
) -> ResolutionOut:
    """Propose how the claim was settled. Applies only once the other party accepts."""
    resolution = await svc.propose(user, claim_id, body.outcome, body.note)
    await svc.s.commit()
    return ResolutionOut.of(resolution)


@router.post(
    "/claims/{claim_id}/resolutions/{resolution_id}/accept", response_model=ClaimSummaryOut
)
async def accept_resolution(
    claim_id: uuid.UUID, resolution_id: uuid.UUID, user: CurrentUser, svc: Service
) -> ClaimSummaryOut:
    claim = await svc.accept(user, claim_id, resolution_id)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post(
    "/claims/{claim_id}/resolutions/{resolution_id}/decline",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def decline_resolution(
    claim_id: uuid.UUID, resolution_id: uuid.UUID, user: CurrentUser, svc: Service
) -> None:
    await svc.decline(user, claim_id, resolution_id)
    await svc.s.commit()


@router.post("/moderation/claims/{claim_id}/outcome", response_model=ClaimSummaryOut)
async def set_outcome(
    claim_id: uuid.UUID, body: ModeratorOutcomeIn, moderator: Staff, svc: Service
) -> ClaimSummaryOut:
    """Staff only: contested / dismissed outcomes, with a reason citing the evidence."""
    claim = await svc.set_by_moderator(moderator, claim_id, body.outcome, body.reason)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)
