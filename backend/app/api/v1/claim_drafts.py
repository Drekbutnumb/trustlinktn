"""Claim drafts on the account (CLM-2): the claim window saves what is written here, so a claim
started on one device opens on another. A draft never publishes anything."""

import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.api.v1.evidence import EvidenceOut
from app.core.crypto import get_crypto
from app.services.claim_drafts import MAX_EVIDENCE_PER_DRAFT, ClaimDraftService, DraftView

router = APIRouter(prefix="/api/v1", tags=["claim drafts"])


def get_service(session: DbSession) -> ClaimDraftService:
    return ClaimDraftService(session, get_crypto())


Service = Annotated[ClaimDraftService, Depends(get_service)]


class ClaimDraftIn(BaseModel):
    data: dict[str, Any] = Field(
        default_factory=dict,
        description="the window's fields as the page keeps them (free JSON, never read by the "
        "server; stored encrypted). Its size is limited (setting claim_draft_max_kb)",
    )
    evidence_ids: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=MAX_EVIDENCE_PER_DRAFT,
        description="your uploads (not attached to a claim yet) kept with the draft",
    )


class MyClaimDraftOut(BaseModel):
    id: uuid.UUID
    data: dict[str, Any]
    evidence_ids: list[uuid.UUID]
    evidence: list[EvidenceOut] = Field(
        description="the files of `evidence_ids` that are still usable (yours, not rejected, not "
        "attached to a claim)"
    )
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(cls, d: DraftView, viewer_id: uuid.UUID) -> "MyClaimDraftOut":
        return cls(
            id=d.id,
            data=d.data,
            evidence_ids=d.evidence_ids,
            evidence=[EvidenceOut.of(e, viewer_id) for e in d.evidence],
            created_at=d.created_at,
            updated_at=d.updated_at,
        )


@router.get("/me/claim-drafts", response_model=list[MyClaimDraftOut], summary="My claim drafts")
async def list_claim_drafts(user: CurrentUser, svc: Service) -> list[MyClaimDraftOut]:
    """Signed in. The drafts kept on your account, last saved first (the "Brouillons" tab). A
    draft is private to you and never published.

    Errors: `401 unauthorized`."""
    return [MyClaimDraftOut.of(d, user.id) for d in await svc.mine(user)]


@router.put(
    "/me/claim-drafts/{draft_id}",
    response_model=MyClaimDraftOut,
    summary="Save a claim draft",
)
async def save_claim_draft(
    draft_id: uuid.UUID, body: ClaimDraftIn, user: CurrentUser, svc: Service
) -> MyClaimDraftOut:
    """Signed in. Creates the draft with this id (the window makes a uuid when it opens) or
    replaces its content: the whole `data` and `evidence_ids` are the new state (autosave).
    An account keeps at most `claim_drafts_max` drafts.

    Errors: `404 draft_not_found` (the id is another account's), `409 draft_closed` (the draft
    was sent or deleted: start a new one with a new id), `422 too_many_drafts`,
    `422 draft_too_large`, `422 evidence_invalid` (a file is not yours, or already used),
    `422 too_much_evidence`."""
    view = await svc.put(user, draft_id, body.data, body.evidence_ids)
    await svc.s.commit()
    return MyClaimDraftOut.of(view, user.id)


@router.delete(
    "/me/claim-drafts/{draft_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a claim draft",
)
async def delete_claim_draft(draft_id: uuid.UUID, user: CurrentUser, svc: Service) -> Response:
    """Signed in. Deletes one of your drafts (the files you uploaded stay yours). Deleting a
    draft twice is fine.

    Errors: `404 draft_not_found`."""
    await svc.delete(user, draft_id)
    await svc.s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
