"""Staff: the claim review queue and case decisions.

Outcomes (dismissals with a reason, contested outcomes): POST /moderation/claims/{id}/outcome.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, DbSession, require_role
from app.api.v1.claims import ClaimSummaryOut, EntryOut
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.moderation import Case, ModerationService
from app.services.redaction import RedactionService

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: claims"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def get_service(request: Request, session: DbSession, settings: AppSettings) -> ModerationService:
    state = request.app.state
    redaction = RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)
    return ModerationService(session, get_crypto(), redaction)


Service = Annotated[ModerationService, Depends(get_service)]


class QueueItemOut(BaseModel):
    claim: ClaimSummaryOut
    assigned_to_me: bool
    assigned: bool
    evidence_count: int
    reused_evidence: int
    unprocessed_evidence: int
    other_claims_on_target: int
    # Words like "scammer" in the claim's texts: facts only, ask for a rewording.
    label_words_found: list[str]
    more_evidence_note: str | None
    more_evidence_requested_at: datetime | None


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
    label_words_found: list[str]
    more_evidence_note: str | None
    more_evidence_requested_at: datetime | None

    @classmethod
    def of(cls, c: Case) -> "CaseOut":
        return cls(
            label_words_found=c.label_words_found,
            more_evidence_note=c.claim.more_evidence_note,
            more_evidence_requested_at=c.claim.more_evidence_requested_at,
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
    # Required (422 confirm_target otherwise): the reported number or store appears in
    # the evidence. The reported side then sees the claim and its evidence.
    target_confirmed: bool = False


class ClassifyIn(BaseModel):
    type: str = Field(max_length=32)


class NoteIn(BaseModel):
    text: str = Field(min_length=3, max_length=2000)


class HideIn(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


class RequestEvidenceIn(BaseModel):
    note: str = Field(
        min_length=10, max_length=2000, description="what is missing (shown to the claimant)"
    )


@router.get("/claims", response_model=list[QueueItemOut])
async def queue(
    mod: Staff,
    svc: Service,
    mine: bool = False,
    stage: Literal["submitted", "evidence_requested", "disputed"] = "submitted",
    limit: int = Query(default=50, ge=1, le=200),
) -> list[QueueItemOut]:
    """Oldest first. submitted: waiting for review; evidence_requested: waiting for the
    claimant's extra evidence; disputed: both sides answered (record an outcome)."""
    return [
        QueueItemOut(
            claim=ClaimSummaryOut.of(i.claim),
            assigned_to_me=i.claim.assigned_to == mod.id,
            assigned=i.claim.assigned_to is not None,
            evidence_count=i.evidence_count,
            reused_evidence=i.reused_evidence,
            unprocessed_evidence=i.unprocessed_evidence,
            other_claims_on_target=i.other_claims_on_target,
            label_words_found=i.label_words_found,
            more_evidence_note=i.claim.more_evidence_note,
            more_evidence_requested_at=i.claim.more_evidence_requested_at,
        )
        for i in await svc.queue(mod, mine=mine, limit=limit, stage=stage)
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
    """Claim becomes reviewed; the response window starts; the reported side is notified
    and can open the claim and its evidence. Needs target_confirmed=true."""
    claim = await svc.approve(
        mod, claim_id, body.type, body.note, target_confirmed=body.target_confirmed
    )
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post("/claims/{claim_id}/request-evidence", response_model=ClaimSummaryOut)
async def request_evidence(
    claim_id: uuid.UUID, body: RequestEvidenceIn, mod: Staff, svc: Service
) -> ClaimSummaryOut:
    """Ask the claimant for more evidence instead of dismissing. The claim waits in the
    evidence_requested stage until they add a correction with evidence."""
    claim = await svc.request_evidence(mod, claim_id, body.note)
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
