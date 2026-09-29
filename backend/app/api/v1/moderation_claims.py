"""Staff: the claim review queue and case decisions.

Outcomes (dismissals with a reason, contested outcomes): POST /moderation/claims/{id}/outcome.
AI fast-track: stage final_review lists claims published after automatic evidence checks;
POST /moderation/claims/{id}/final-review confirms or pulls them back. Every case shows
the AI evidence checks (facts about the evidence, never a verdict).
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, DbSession, require_role
from app.api.v1.claims import ClaimSummaryOut, EntryOut
from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.users import User
from app.services.moderation import Case, ModerationService, final_review_pending
from app.services.redaction import EvidenceViewer, RedactionService

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: claims"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def get_service(request: Request, session: DbSession, settings: AppSettings) -> ModerationService:
    state = request.app.state
    redaction = RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)
    return ModerationService(session, get_crypto(), redaction)


Service = Annotated[ModerationService, Depends(get_service)]


class AiCheckOut(BaseModel):
    """One automatic evidence check. passed null = it couldn't run (no text read, no
    model yet, type unknown...)."""

    code: str  # target_in_evidence | required_evidence | evidence_not_reused | ...
    passed: bool | None
    weight: float
    detail: str  # plain words for the moderator
    evidence_ids: list[str]  # the files the check is about
    data: dict = {}


class AiTypeSuggestionOut(BaseModel):
    code: str
    confidence: float
    explanation: list[str]  # the words that drove the model
    model: str


class AiRouteOut(BaseModel):
    """Who answered the fast-track question (AI router, high risk: never the local model
    alone). engine: teacher (the external AI saw the evidence and agreed or not) | rules
    (no external AI: the deterministic checks + your final review decide)."""

    engine: str
    reason: str | None
    teacher_label: str | None  # the external AI's answer, when it gave one


class AiChecksOut(BaseModel):
    """AI evidence checks of a claim: facts about the evidence, never a verdict."""

    version: str
    confidence: float | None  # weighted share of passed checks (of those that ran)
    decision: str | None  # fast_tracked | left_for_moderator | rechecked
    reasons: list[str]  # why it wasn't fast-tracked
    checks: list[AiCheckOut]
    type_suggestion: AiTypeSuggestionOut | None
    evidence_pending: int
    evaluated_at: datetime | None
    route: AiRouteOut | None = None  # who answered (null: checked before the router)

    @classmethod
    def of(cls, claim: Claim) -> "AiChecksOut | None":
        raw = claim.ai_checks
        if not raw:
            return None
        suggestion = raw.get("type_suggestion")
        return cls(
            version=raw.get("version", ""),
            confidence=raw.get("confidence"),
            decision=raw.get("decision"),
            reasons=list(raw.get("reasons") or []),
            checks=[AiCheckOut(**c) for c in raw.get("checks", [])],
            type_suggestion=AiTypeSuggestionOut(**suggestion) if suggestion else None,
            evidence_pending=int(raw.get("evidence_pending") or 0),
            evaluated_at=raw.get("evaluated_at"),
            route=AiRouteOut(
                engine=str(route.get("engine") or "rules"),
                reason=route.get("reason"),
                teacher_label=route.get("teacher_label"),
            )
            if isinstance(route := raw.get("route"), dict)
            else None,
        )


class FastTrackOut(BaseModel):
    fast_tracked_at: datetime | None  # published by the AI fast-track at
    final_review_pending: bool  # no moderator has confirmed it yet
    ai_confidence: float | None


def _fast_track(c: Claim) -> FastTrackOut:
    return FastTrackOut(
        fast_tracked_at=c.fast_tracked_at,
        final_review_pending=final_review_pending(c),
        ai_confidence=c.ai_confidence,
    )


def _failed_checks(c: Claim) -> list[str]:
    return [x["code"] for x in (c.ai_checks or {}).get("checks", []) if x.get("passed") is False]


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
    # AI evidence checks (null = not run yet) and the fast-track state.
    fast_track: FastTrackOut
    ai_failed_checks: list[str]  # codes of the checks that didn't pass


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
    # AI evidence checks (null = not run yet), fast-track state, and the value to
    # pre-fill approve's target_confirmed with (the reported number / store was found
    # in the evidence text; the moderator still confirms it).
    ai_checks: AiChecksOut | None
    fast_track: FastTrackOut
    suggested_target_confirmed: bool

    @classmethod
    def of(cls, c: Case, viewer_id: uuid.UUID | None = None) -> "CaseOut":
        """viewer_id: the moderator (staff, not a party: every file is viewable)."""
        viewer = EvidenceViewer(viewer_id, staff=True, claim_status=c.claim.status)
        ai = AiChecksOut.of(c.claim)
        target_check = next(
            (x for x in (ai.checks if ai else []) if x.code == "target_in_evidence"), None
        )
        return cls(
            ai_checks=ai,
            fast_track=_fast_track(c.claim),
            suggested_target_confirmed=bool(target_check and target_check.passed),
            label_words_found=c.label_words_found,
            more_evidence_note=c.claim.more_evidence_note,
            more_evidence_requested_at=c.claim.more_evidence_requested_at,
            claim=ClaimSummaryOut.of(c.claim),
            response_deadline=c.claim.response_deadline,
            outcome_reason=c.claim.outcome_reason,
            entries=[
                EntryOut.of(e, c.evidence.get(e.id, []), viewer_id, viewer) for e in c.entries
            ],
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


@router.get("/claims", response_model=list[QueueItemOut], summary="Claim review queue")
async def moderation_queue(
    mod: Staff,
    svc: Service,
    mine: bool = Query(default=False, description="only the claims assigned to you"),
    stage: Literal["submitted", "evidence_requested", "disputed", "final_review"] = Query(
        default="submitted", description="which queue (see below)"
    ),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[QueueItemOut]:
    """Moderator or admin. Oldest first; never the claims you're a party to.
    submitted: waiting for review; evidence_requested: waiting for the claimant's extra
    evidence; disputed: both sides answered (record an outcome); final_review: published
    by the AI fast-track, waiting for your final review (`finalReviewClaim`).

    Errors: `403 forbidden`, `422 invalid_input` (unknown stage)."""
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
            fast_track=_fast_track(i.claim),
            ai_failed_checks=_failed_checks(i.claim),
        )
        for i in await svc.queue(mod, mine=mine, limit=limit, stage=stage)
    ]


@router.get("/claims/{claim_id}", response_model=CaseOut, summary="Open a claim case")
async def open_claim_case(claim_id: uuid.UUID, mod: Staff, svc: Service) -> CaseOut:
    """Moderator or admin (not a party to the claim). The full case: every entry (hidden
    ones and staff notes too) with its evidence, the reporter's record, the target, the
    linked claims, label words, the AI evidence checks (facts, never a verdict) and the
    fast-track state. Opening a claim waiting for review assigns it to you for a while
    (setting `moderation_assignment_minutes`).

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `409
    assigned_to_other` (another moderator is on it)."""
    case = await svc.open_case(mod, claim_id)
    await svc.s.commit()
    return CaseOut.of(case, mod.id)


@router.post(
    "/claims/{claim_id}/approve", response_model=ClaimSummaryOut, summary="Approve a claim"
)
async def approve_claim(
    claim_id: uuid.UUID, body: ApproveIn, mod: Staff, svc: Service
) -> ClaimSummaryOut:
    """Moderator or admin (not a party). The claim becomes reviewed (public facts), the
    response window starts, both sides are notified and the reported side can open the
    claim and its evidence. Needs `target_confirmed=true` (the reported number / store
    appears in the evidence; `CaseOut.suggested_target_confirmed` pre-fills it).

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    claim_not_open` (already reviewed), `409 assigned_to_other`, `422 confirm_target`,
    `422 invalid_type`, `422 invalid_direction`."""
    claim = await svc.approve(
        mod, claim_id, body.type, body.note, target_confirmed=body.target_confirmed
    )
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post(
    "/claims/{claim_id}/request-evidence",
    response_model=ClaimSummaryOut,
    summary="Ask the claimant for more evidence",
)
async def request_claim_evidence(
    claim_id: uuid.UUID, body: RequestEvidenceIn, mod: Staff, svc: Service
) -> ClaimSummaryOut:
    """Moderator or admin (not a party). Instead of dismissing: the note (shown to the
    claimant) says what is missing. The claim waits in the evidence_requested stage until
    they add a correction with evidence.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    claim_not_open` (already reviewed), `409 assigned_to_other`."""
    claim = await svc.request_evidence(mod, claim_id, body.note)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post(
    "/claims/{claim_id}/classify", response_model=ClaimSummaryOut, summary="Set a claim's type"
)
async def classify_claim(
    claim_id: uuid.UUID, body: ClassifyIn, mod: Staff, svc: Service
) -> ClaimSummaryOut:
    """Moderator or admin (not a party). Sets the claim type (free-form claims are
    classified later; `classified_by` becomes moderator). Types: GET /reference.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `422
    invalid_type`, `422 invalid_direction` (the type doesn't fit who reported whom)."""
    claim = await svc.classify(mod, claim_id, body.type)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


class NoteCreatedOut(BaseModel):
    id: uuid.UUID  # the note's entry id


@router.post(
    "/claims/{claim_id}/notes",
    status_code=201,
    response_model=NoteCreatedOut,
    summary="Add a staff note",
)
async def add_claim_note(
    claim_id: uuid.UUID, body: NoteIn, mod: Staff, svc: Service
) -> NoteCreatedOut:
    """Moderator or admin (not a party). Private note, visible to staff only (never to
    the parties). Returns its id.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`."""
    entry = await svc.add_note(mod, claim_id, body.text)
    await svc.s.commit()
    return NoteCreatedOut(id=entry.id)


class FinalReviewIn(BaseModel):
    decision: Literal["confirm", "pull_back"] = Field(
        description="confirm: it becomes a reviewed claim; pull_back: unpublish it"
    )
    reason: str | None = Field(
        default=None,
        max_length=2000,
        description="pull_back: required (10+ characters), shown to both sides; "
        "confirm: optional, kept as a private staff note",
    )


@router.post(
    "/claims/{claim_id}/final-review",
    response_model=ClaimSummaryOut,
    summary="Final review of a fast-tracked claim",
)
async def final_review_claim(
    claim_id: uuid.UUID, body: FinalReviewIn, mod: Staff, svc: Service
) -> ClaimSummaryOut:
    """Moderator or admin (not a party). For claims the AI fast-track published (queue
    stage final_review). confirm: it becomes a reviewed claim (counts in the tiers and
    the trust score; public "under final review" becomes reviewed facts). pull_back:
    unpublished with a written reason, both sides told; not a dismissal (the reporter's
    credibility is untouched).

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    not_in_final_review` (not fast-tracked, or already reviewed), `400 claim_not_open`
    (pull_back on a closed claim: confirm it or record an outcome), `422
    reason_required`."""
    claim = await svc.final_review(mod, claim_id, body.decision, body.reason)
    await svc.s.commit()
    return ClaimSummaryOut.of(claim)


@router.post(
    "/claims/{claim_id}/ai-checks",
    response_model=AiChecksOut,
    summary="Re-run the AI evidence checks",
)
async def rerun_claim_ai_checks(claim_id: uuid.UUID, mod: Staff, svc: Service) -> AiChecksOut:
    """Moderator or admin (not a party). Runs the automatic evidence checks again (e.g.
    evidence processed after the automatic run) and returns them. Facts about the
    evidence, never a verdict; never fast-tracks (you are reviewing it). Audited.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    ai_disabled` (the AI module is turned off)."""
    claim = await svc.recheck(mod, claim_id)
    await svc.s.commit()
    out = AiChecksOut.of(claim)
    assert out is not None  # just stored
    return out


@router.post("/entries/{entry_id}/hide", status_code=204, summary="Hide an abusive entry")
async def hide_claim_entry(entry_id: uuid.UUID, body: HideIn, mod: Staff, svc: Service) -> None:
    """Moderator or admin (not a party). Hides an abusive reply with a reason: it stays
    stored, immutable and visible to staff. A disputed claim whose only answer is hidden
    waits for an answer again (at least 48 h).

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    cannot_hide_opening` (dismiss the claim instead)."""
    await svc.hide_entry(mod, entry_id, body.reason)
    await svc.s.commit()
