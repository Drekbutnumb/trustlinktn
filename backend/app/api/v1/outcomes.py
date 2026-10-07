import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, require_role
from app.api.v1.claims import ClaimSummaryOut
from app.api.v1.reference import WordedOut
from app.models.claims import ClaimOutcome, ClaimResolution
from app.models.users import User
from app.services.outcomes import OutcomeService

router = APIRouter(prefix="/api/v1", tags=["outcomes"])


def get_outcome_service(session: DbSession) -> OutcomeService:
    return OutcomeService(session)


Service = Annotated[OutcomeService, Depends(get_outcome_service)]
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


class ClaimOutcomeOut(WordedOut):
    code: str
    description: str  # English; `name` / `descriptions` carry fr / ar / en
    category: str = Field(description="resolved | unanswered | contested | dismissed")
    set_by: str = Field(description="both_parties | moderator | system")
    applies_to: str = Field(description="buyer_to_seller | seller_to_buyer | either")


class ProposeIn(BaseModel):
    outcome: str = Field(
        max_length=32,
        description="an outcome code set by both parties (GET /api/v1/claim-outcomes)",
        examples=["refunded"],
    )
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
    outcome: str = Field(
        max_length=32,
        description="an outcome code set by a moderator (GET /api/v1/claim-outcomes)",
    )
    reason: str = Field(
        min_length=10, max_length=2000, description="written reason citing the evidence"
    )


@router.get("/claim-outcomes", response_model=list[ClaimOutcomeOut], summary="List claim outcomes")
async def list_claim_outcomes(session: DbSession) -> list[ClaimOutcomeOut]:
    """Anyone, no sign-in. The active outcomes a claim can end with, and who sets each
    one (both parties, a moderator, or the system)."""
    rows = await session.scalars(select(ClaimOutcome).where(ClaimOutcome.active))
    return [
        ClaimOutcomeOut(
            code=o.code,
            description=o.description,
            category=o.category,
            set_by=o.set_by,
            applies_to=o.applies_to,
            **WordedOut.words(o),
        )
        for o in rows
    ]


@router.post(
    "/claims/{claim_id}/resolutions",
    response_model=ResolutionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Propose a settlement",
)
async def propose_resolution(
    claim_id: uuid.UUID, body: ProposeIn, user: CurrentUser, svc: Service
) -> ResolutionOut:
    """The claimant or the respondent. Propose how the claim was settled (e.g.
    refunded). It applies only once the other party accepts. Returns the proposal.

    Errors: `404 not_found`, `409 claim_not_open`, `400 resolution_pending` (answer the
    other party's proposal first), `422 invalid_outcome`."""
    resolution = await svc.propose(user, claim_id, body.outcome, body.note)
    await svc.s.commit()
    return ResolutionOut.of(resolution)


@router.post(
    "/claims/{claim_id}/resolutions/{resolution_id}/accept",
    response_model=ClaimSummaryOut,
    summary="Accept a settlement",
)
async def accept_resolution(
    claim_id: uuid.UUID, resolution_id: uuid.UUID, user: CurrentUser, svc: Service
) -> ClaimSummaryOut:
    """The other party (not the one who proposed it). The claim closes with that
    outcome; returns the claim.

    Errors: `404 not_found` (no open proposal), `403 own_proposal`, `409
    claim_not_open`."""
    claim = await svc.accept(user, claim_id, resolution_id)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post(
    "/claims/{claim_id}/resolutions/{resolution_id}/decline",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Decline or withdraw a settlement",
)
async def decline_resolution(
    claim_id: uuid.UUID, resolution_id: uuid.UUID, user: CurrentUser, svc: Service
) -> None:
    """The claimant or the respondent. Closes the open proposal without changing the
    claim. No body.

    Errors: `404 not_found` (no open proposal)."""
    await svc.decline(user, claim_id, resolution_id)
    await svc.s.commit()


@router.post(
    "/moderation/claims/{claim_id}/outcome",
    response_model=ClaimSummaryOut,
    summary="Record a moderator outcome",
)
async def set_claim_outcome(
    claim_id: uuid.UUID, body: ModeratorOutcomeIn, moderator: Staff, svc: Service
) -> ClaimSummaryOut:
    """Moderator or admin. Contested / dismissed outcomes, with a written reason citing
    the evidence. Returns the claim. Later changes go through appeals.

    Errors: `403 forbidden`, `403 conflict_of_interest` (your own claim), `404
    not_found`, `409 claim_not_open` (outcome already recorded), `409 not_answered`
    (this outcome needs the other party's answer first), `422 invalid_outcome`."""
    claim = await svc.set_by_moderator(moderator, claim_id, body.outcome, body.reason)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)
