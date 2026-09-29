"""Staff: the claim review queue and case decisions.

Outcomes (dismissals with a reason, contested outcomes): POST /moderation/claims/{id}/outcome.
"""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from app.api.deps import DbSession, require_role
from app.api.v1.claims import ClaimSummaryOut, EntryOut
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.moderation import Case, ModerationService

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: claims"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def get_service(session: DbSession) -> ModerationService:
    return ModerationService(session, get_crypto())


Service = Annotated[ModerationService, Depends(get_service)]


class QueueItemOut(BaseModel):
    claim: ClaimSummaryOut
    assigned_to_me: bool
    assigned: bool
    evidence_count: int
    reused_evidence: int
    unprocessed_evidence: int
    other_claims_on_target: int


class ReporterOut(BaseModel):
    user_id: uuid.UUID
    account_age_days: int
    claims_by_status: dict[str, int]
    dismissed: int
    active_sanctions: list[str]


class TargetOut(BaseModel):
    identifier_id: uuid.UUID
    type: str
    display: str
    cluster_size: int
    other_claims_by_status: dict[str, int]


class CaseOut(BaseModel):
    claim: ClaimSummaryOut
    response_deadline: datetime | None
    outcome_reason: str | None
    entries: list[EntryOut]  # includes hidden entries and staff notes
    reporter: ReporterOut
    target: TargetOut
    timeline: list[dict] | None  # the reporter's storyline
    linked_claims: list[ClaimSummaryOut]  # same incident, other side

    @classmethod
    def of(cls, c: Case) -> "CaseOut":
        return cls(
            claim=ClaimSummaryOut.of(c.claim),
            response_deadline=c.claim.response_deadline,
            outcome_reason=c.claim.outcome_reason,
            entries=[EntryOut.of(e, c.evidence.get(e.id, [])) for e in c.entries],
            reporter=ReporterOut(**c.reporter.__dict__),
            target=TargetOut(**c.target.__dict__),
            timeline=c.claim.timeline,
            linked_claims=[ClaimSummaryOut.of(x) for x in c.linked],
        )


class ApproveIn(BaseModel):
    type: str | None = Field(default=None, max_length=32, description="classify at the same time")
    note: str | None = Field(default=None, max_length=2000, description="private staff note")


class ClassifyIn(BaseModel):
    type: str = Field(max_length=32)


class NoteIn(BaseModel):
    text: str = Field(min_length=3, max_length=2000)


class HideIn(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


@router.get("/claims", response_model=list[QueueItemOut])
async def queue(
    mod: Staff, svc: Service, mine: bool = False, limit: int = Query(default=50, ge=1, le=200)
) -> list[QueueItemOut]:
    """Claims waiting for review, oldest first."""
    return [
        QueueItemOut(
            claim=ClaimSummaryOut.of(i.claim),
            assigned_to_me=i.claim.assigned_to == mod.id,
            assigned=i.claim.assigned_to is not None,
            evidence_count=i.evidence_count,
            reused_evidence=i.reused_evidence,
            unprocessed_evidence=i.unprocessed_evidence,
            other_claims_on_target=i.other_claims_on_target,
        )
        for i in await svc.queue(mod, mine=mine, limit=limit)
    ]


@router.get("/claims/{claim_id}", response_model=CaseOut)
async def open_case(claim_id: uuid.UUID, mod: Staff, svc: Service) -> CaseOut:
    """Full case. Opening a claim waiting for review assigns it to you for a while."""
    case = await svc.open_case(mod, claim_id)
    await svc.s.commit()
    return CaseOut.of(case)


@router.post("/claims/{claim_id}/approve", response_model=ClaimSummaryOut)
async def approve(
    claim_id: uuid.UUID, body: ApproveIn, mod: Staff, svc: Service
) -> ClaimSummaryOut:
    """Claim becomes reviewed; the response window starts; the reported side is notified."""
    claim = await svc.approve(mod, claim_id, body.type, body.note)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post("/claims/{claim_id}/classify", response_model=ClaimSummaryOut)
async def classify(
    claim_id: uuid.UUID, body: ClassifyIn, mod: Staff, svc: Service
) -> ClaimSummaryOut:
    claim = await svc.classify(mod, claim_id, body.type)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post("/claims/{claim_id}/notes", status_code=201)
async def add_note(claim_id: uuid.UUID, body: NoteIn, mod: Staff, svc: Service) -> dict[str, str]:
    """Private note, visible to staff only."""
    entry = await svc.add_note(mod, claim_id, body.text)
    await svc.s.commit()
    return {"id": str(entry.id)}


@router.post("/entries/{entry_id}/hide", status_code=204)
async def hide_entry(entry_id: uuid.UUID, body: HideIn, mod: Staff, svc: Service) -> None:
    """Hide an abusive reply (it stays stored, immutable, visible to staff)."""
    await svc.hide_entry(mod, entry_id, body.reason)
    await svc.s.commit()
