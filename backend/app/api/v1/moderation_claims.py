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
from app.services import staff_access
from app.services.ai import brief as claim_brief
from app.services.ai.cites import cited_of
from app.services.moderation import Case, ModerationService, final_review_pending
from app.services.redaction import EvidenceViewer, RedactionService
from app.services.staff_access import OriginalAccess

router = APIRouter(prefix="/api/v1/moderation", tags=["moderation: claims"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def get_service(request: Request, session: DbSession, settings: AppSettings) -> ModerationService:
    state = request.app.state
    redaction = RedactionService(session, state.s3, state.s3_public, settings.s3_bucket_evidence)
    return ModerationService(session, get_crypto(), redaction)


Service = Annotated[ModerationService, Depends(get_service)]


class CheckCiteOut(BaseModel):
    """Where a passed check found what it looked for in one file: the OCR lines it matched
    (ids of the evidence review's `ocr_words`; a line, not a single word) and what it read
    there. Staff only, drawn on the original file, never on a public copy."""

    evidence_id: str
    words: list[str] = Field(description='OCR line ids, e.g. ["w12", "w13"]')
    quote: str | None = Field(
        description="what was read on those lines (an amount as written, a date as ISO, a "
        "@handle); null for a phone number (never repeated here)"
    )
    kind: Literal["phone", "wallet", "store", "amount", "date"]


def check_cites(raw: dict) -> list[CheckCiteOut]:
    if raw.get("passed") is not True:
        return []
    return [
        CheckCiteOut(evidence_id=ev_id, **hit) for ev_id, hit in cited_of(raw.get("data")).items()
    ]


class AiCheckOut(BaseModel):
    """One automatic evidence check. passed null = it couldn't run (no text read, no
    model yet, type unknown...)."""

    code: str
    passed: bool | None
    weight: float
    detail: str
    evidence_ids: list[str]
    data: dict = {}
    detail_code: str | None = Field(
        default=None,
        description="the result as a stable code (services/ai/checks.py DETAIL_CODES, e.g. "
        "target_found, kinds_missing, dates_far, amount_not_found, model_unsure); null: checked "
        "before the codes (re-run the checks)",
    )
    detail_params: dict = Field(
        default_factory=dict,
        description="the values `detail` is built from (counts, days, amount + currency, type "
        "codes, evidence kind codes...)",
    )
    cited: list[CheckCiteOut] = Field(
        default_factory=list,
        description="the OCR lines of each file where it found what it looked for (target, "
        "amount, dates); empty for a check run before the word ids or a file read only by the "
        "external AI: the file-level `evidence_ids` stay the cite",
    )


class AiTypeSuggestionOut(BaseModel):
    code: str
    confidence: float
    explanation: list[str]
    model: str


class AiRouteOut(BaseModel):
    """Who answered the fast-track question (AI router, high risk: never the local model
    alone). engine: teacher (the external AI saw the evidence and agreed or not) | rules
    (no external AI: the deterministic checks + your final review decide)."""

    engine: str
    reason: str | None = Field(
        description="a stable code (services/ai/router.py REASONS): low_risk | no_local_answer | "
        "local_trusted | local_not_trusted | teacher_unavailable | high_risk | no_answer"
    )
    teacher_label: str | None


class AiReasonOut(BaseModel):
    """Why the fast-track left the claim, as a stable code + its values (word it)."""

    code: str = Field(
        description="services/ai/fasttrack.py REASON_CODES: fast_track_off | "
        "more_evidence_requested | confidence_low | required_check | images_processing | "
        "moderator_on_it | unverified_not_published | teacher_unread_images | "
        "teacher_type_unconfirmed | teacher_reads_type | teacher_disagreed"
    )
    params: dict = Field(
        default_factory=dict,
        description="confidence_low: confidence (null: none), threshold; required_check: check, "
        "state (not_passed | could_not_run | not_run), detail_code; images_processing / "
        "teacher_unread_images: count; teacher_reads_type: type (null: none of the types)",
    )


class AiChecksOut(BaseModel):
    """AI evidence checks of a claim: facts about the evidence, never a verdict."""

    version: str
    confidence: float | None
    decision: str | None
    reasons: list[str]
    reason_codes: list[AiReasonOut] = Field(
        default_factory=list,
        description="`reasons` as codes, same order (empty: checked before the codes, or "
        "nothing held it back)",
    )
    checks: list[AiCheckOut]
    type_suggestion: AiTypeSuggestionOut | None
    evidence_pending: int
    evaluated_at: datetime | None
    route: AiRouteOut | None = None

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
            reason_codes=[
                AiReasonOut(code=str(r["code"]), params=dict(r.get("params") or {}))
                for r in raw.get("reason_codes") or []
                if isinstance(r, dict) and r.get("code")
            ],
            checks=[AiCheckOut(**c, cited=check_cites(c)) for c in raw.get("checks", [])],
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
    fast_tracked_at: datetime | None
    final_review_pending: bool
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
    label_words_found: list[str]
    more_evidence_note: str | None
    more_evidence_requested_at: datetime | None
    fast_track: FastTrackOut
    ai_failed_checks: list[str]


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
    cluster_id: uuid.UUID | None = Field(
        default=None, description="its identity group (GET /moderation/identity/clusters/{id})"
    )


class BriefItemOut(BaseModel):
    """One fact of the reasoning brief, with the entries / files it comes from."""

    text: str = Field(description="plain English for the moderator (word it from `code`)")
    cites: list[str] = Field(description='"entry:<id>" | "evidence:<id>"')
    code: str | None = Field(
        description="stable code for the screen's own wording (e.g. amount_differs, ask_target, "
        "required_kind; ai_* for the external AI's verified items)"
    )
    params: dict = Field(default_factory=dict, description="the values `text` is built from")
    by: Literal["rules", "ai"] = Field(
        description="rules: computed from the checks and the text read; ai: written by the "
        "external AI and kept by the verification pass"
    )
    words: dict[str, list[str]] = Field(
        default_factory=dict,
        description="evidence id -> the OCR line ids this fact was read on (as "
        "`CheckCiteOut.words`); empty: the whole file is the cite",
    )


class BriefQuestionOut(BriefItemOut):
    to: Literal["claimant", "respondent"] = Field(description="who the question is for")


class BriefTermOut(BaseModel):
    """A glossary word of a plain reading and what the glossary says it means (staff's words)."""

    word: str
    meaning: str


class BriefSideOut(BaseModel):
    """What one side says (its entries), facts first."""

    role: Literal["claimant", "respondent"]
    present: bool
    summary: str
    summary_by: Literal["rules", "ai"]
    facts: list[BriefItemOut]
    entry_ids: list[str]
    languages: list[str] = Field(description="ar | derja | fr | en, as detected in its texts")
    plain_reading: str | None = Field(
        description="Derja / Arabizi / Arabic texts: the normaliser's plain reading (the side's "
        "own words, spellings unified; not a translation); null otherwise"
    )
    plain_terms: list[BriefTermOut] = Field(
        default_factory=list,
        description="the glossary words the plain reading kept, with the glossary's meaning",
    )
    summary_code: str | None = Field(
        default=None,
        description="the rules' summary as a code: claimant_summary | respondent_summary (kept "
        "when `summary` is the external AI's)",
    )
    summary_params: dict = Field(
        default_factory=dict,
        description="its values: reporter, type, target, target_display, quote / respondent, "
        "answers, files, quote",
    )


class BriefEvidenceOut(BaseModel):
    """What one file shows and does not show (the file itself is the source of truth)."""

    evidence_id: uuid.UUID
    number: int = Field(description='"file N" in the brief\'s texts (order of the thread)')
    entry_id: uuid.UUID
    side: Literal["claimant", "respondent"]
    kind: str
    kind_label: str
    media: Literal["image", "video", "pdf", "file"]
    status: Literal["read", "no_text", "pending", "failed", "not_read"]
    read_by: list[str] = Field(description='who read it, e.g. "ocr/rapid", "gemini/<model>"')
    description: str | None = Field(description="the vision model's neutral description, if any")
    shows: list[BriefItemOut]
    does_not_show: list[BriefItemOut]
    notes: list[BriefItemOut] = Field(
        description="signs about the file itself: the same file elsewhere, edit signs (signs, "
        "never a proof)"
    )


class BriefCheckOut(BaseModel):
    code: str
    name: str
    passed: bool | None = Field(description="null = could not run")
    detail: str
    evidence_ids: list[str]
    weight: float
    detail_code: str | None = Field(
        default=None, description="as AiCheckOut.detail_code (null: checked before the codes)"
    )
    detail_params: dict = Field(
        default_factory=dict,
        description="as AiCheckOut.detail_params, without label words (`words` becomes `count`)",
    )
    cited: list[CheckCiteOut] = Field(default_factory=list, description="as AiCheckOut.cited")


class BriefTimelineOut(BaseModel):
    at: str = Field(description="ISO date or date-time (Tunis)")
    kind: Literal["incident", "story", "entry", "evidence_date", "milestone", "deadline"]
    text: str = Field(
        description="plain English (word it from `code`); for `story`, the claimant's own words"
    )
    cites: list[str]
    code: str | None = Field(
        default=None,
        description="incident | story | entry | evidence_date | more_evidence_requested | "
        "published_unverified | fast_tracked | reviewed | closed | deadline",
    )
    params: dict = Field(
        default_factory=dict,
        description="entry: role, entry_type, respondent; evidence_date: file (its number); "
        "deadline: respondent",
    )


class BriefVerificationOut(BaseModel):
    """The verification pass on the external AI's answer: items kept, items dropped and why
    (no valid citation, an amount / date / handle not in what it cites, a phone number, a label
    or verdict word)."""

    kept: int
    dropped: int
    reasons: dict[str, int]


class ClaimBriefOut(BaseModel):
    """The reasoning brief for the moderator (services/ai/brief.py): facts with their entry /
    file ids, never a verdict. engine rules = built from the checks, the text read and the
    classification (no external AI, the demo's case); teacher = the external AI's verified parts
    merged in (`by: "ai"` items)."""

    version: str
    engine: Literal["teacher", "rules"]
    model: str
    generated_at: str
    summary: str
    summary_by: Literal["rules", "ai"]
    claimant: BriefSideOut
    respondent: BriefSideOut | None = Field(description="null: the other side has not written")
    evidence: list[BriefEvidenceOut]
    checks: list[BriefCheckOut] = Field(description="every automatic check, passed or not")
    checks_evaluated_at: str | None
    differences: list[BriefItemOut] = Field(
        description="facts that don't match between the claim, the two sides and the files"
    )
    timeline: list[BriefTimelineOut]
    missing: list[BriefItemOut]
    questions: list[BriefQuestionOut] = Field(description="questions you may ask, neutral")
    verification: BriefVerificationOut | None
    external_outdated: bool = Field(
        description="the external AI's brief predates a newer entry or file: re-run the checks "
        "(`rerunClaimAiChecks`) to refresh it"
    )
    refreshed_at: str | None = Field(description="when the external AI was last asked")
    notice: str
    summary_code: str | None = Field(
        default=None,
        description="the rules' summary as a code (case_summary), kept when `summary` is the "
        "external AI's",
    )
    summary_params: dict = Field(
        default_factory=dict,
        description="its values: reporter, type, target, target_display, incident_date, amount, "
        "platform, files, respondent, answer (answered | not_published | none), answers, "
        "respondent_files, hidden, checks_run, checks_passed, checks_failed, checks_open",
    )


class OriginalAccessOut(BaseModel):
    """Why a staff member opens this case's original files (every opening is logged with it)."""

    reason: str | None = Field(
        description="assigned_case | decided_case | open_case (filled in from the case), or the "
        "reason you gave (setting staff_original_reasons); null = give one first"
    )
    auto: bool = Field(description="true: the reason comes from the case itself")
    needs_reason: bool
    until: datetime | None = Field(
        description="a reason you gave holds until then (setting staff_original_grant_minutes)"
    )
    reasons: list[str] = Field(description="the reasons to choose from")

    @classmethod
    def of(cls, a: OriginalAccess) -> "OriginalAccessOut":
        return cls(
            reason=a.reason,
            auto=a.auto,
            needs_reason=a.needs_reason,
            until=a.until,
            reasons=a.reasons,
        )


class CaseOut(BaseModel):
    claim: ClaimSummaryOut
    response_deadline: datetime | None
    outcome_reason: str | None
    entries: list[EntryOut]
    reporter: ReporterOut
    target: TargetOut
    timeline: list[dict] | None
    linked_claims: list[ClaimSummaryOut]
    label_words_found: list[str]
    more_evidence_note: str | None
    more_evidence_requested_at: datetime | None
    ai_checks: AiChecksOut | None
    fast_track: FastTrackOut
    suggested_target_confirmed: bool
    ai_brief: ClaimBriefOut | None = Field(
        default=None,
        description="the reasoning brief (what each side says, what each file shows, the checks, "
        "differences, timeline, what is missing, questions); null when the AI module is off",
    )
    original_access: OriginalAccessOut | None = Field(
        default=None,
        description="why you may open this case's original files: filled in from the case when "
        "it is yours (assigned, decided, still open); otherwise a reason you give "
        "(`POST /moderation/claims/{claim_id}/original-access`) before the originals open",
    )

    @classmethod
    def of(
        cls, c: Case, viewer_id: uuid.UUID | None = None, brief: dict | None = None
    ) -> "CaseOut":
        viewer = EvidenceViewer(viewer_id, staff=True, claim_status=c.claim.status)
        ai = AiChecksOut.of(c.claim)
        target_check = next(
            (x for x in (ai.checks if ai else []) if x.code == "target_in_evidence"), None
        )
        return cls(
            ai_brief=ClaimBriefOut.model_validate(brief) if brief else None,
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


class OriginalAccessIn(BaseModel):
    """The reason to open the originals of a case that is not yours."""

    reason: str = Field(max_length=32, description="one of `reasons` (staff_original_reasons)")
    note: str | None = Field(default=None, max_length=300, description="optional, logged")


class ApproveIn(BaseModel):
    type: str | None = Field(default=None, max_length=32, description="classify at the same time")
    note: str | None = Field(default=None, max_length=2000, description="private staff note")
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
    linked claims, label words, the AI evidence checks (facts, never a verdict), the
    fast-track state and the reasoning brief (`ai_brief`: facts with their entry / file ids,
    questions you may ask; refreshed with the external AI when the checks run). Opening a
    claim waiting for review assigns it to you for a while (setting
    `moderation_assignment_minutes`).
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `409
    assigned_to_other` (another moderator is on it)."""
    case = await svc.open_case(mod, claim_id)
    brief = await claim_brief.for_case(svc.s, case)
    access = await staff_access.original_access(svc.s, mod, case.claim)
    await svc.s.commit()
    out = CaseOut.of(case, mod.id, brief.as_json() if brief else None)
    out.original_access = OriginalAccessOut.of(access)
    return out


@router.post(
    "/claims/{claim_id}/original-access",
    response_model=OriginalAccessOut,
    summary="Give a reason to open a case's originals",
)
async def give_original_access_reason(
    claim_id: uuid.UUID, body: OriginalAccessIn, mod: Staff, svc: Service
) -> OriginalAccessOut:
    """Moderator or admin (not a party). For a case that is not yours (not assigned to you, not
    decided by you, no longer open): records why you open its original files (logged as
    `claim.original_access` with the reason and the note); every opening is then logged with
    that reason for `staff_original_grant_minutes`. A case of yours needs none.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `422 invalid_reason`."""
    claim = await svc.case_claim(mod, claim_id)
    access = await staff_access.grant(svc.s, mod, claim, body.reason, body.note)
    await svc.s.commit()
    return OriginalAccessOut.of(access)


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
    id: uuid.UUID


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
    evidence, never a verdict; never fast-tracks (you are reviewing it). Also proposes the
    name boxes of new screenshots and refreshes the reasoning brief (the external AI when one
    answers): open the case again to read it. Audited.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    ai_disabled` (the AI module is turned off)."""
    claim = await svc.recheck(mod, claim_id)
    await svc.s.commit()
    out = AiChecksOut.of(claim)
    assert out is not None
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
