import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from app.api.deps import DbSession, require_role
from app.models.users import User
from app.services.ai import findings

router = APIRouter()
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Section = Literal[
    "checks",
    "differences",
    "missing",
    "questions",
    "file.shows",
    "file.does_not_show",
    "file.notes",
]


class FindingRefIn(BaseModel):
    """Which AI finding of the case: a check line or a brief item, as the case shows it."""

    section: Section = Field(
        description="checks (a check line) | differences | missing | questions | "
        "file.shows | file.does_not_show | file.notes (a brief item)"
    )
    code: str | None = Field(
        default=None, max_length=64, description="the check code, or the brief item's code"
    )
    cites: list[str] = Field(
        default_factory=list,
        max_length=40,
        description="the item's cites (a file item: evidence:<id> of its file; a check: none)",
    )
    text: str | None = Field(
        default=None, max_length=2000, description="only for a brief item without a code"
    )

    def finding(self) -> findings.Finding:
        return findings.Finding.of(self.section, self.code, self.cites, self.text)


class FindingRefOut(BaseModel):
    """The finding a verdict is about (cites sorted, text only when it has no code)."""

    source: Literal["check", "brief"]
    section: str
    code: str | None
    cites: list[str]
    text: str | None

    @classmethod
    def of(cls, f: findings.Finding) -> "FindingRefOut":
        return cls.model_validate(f.as_json())


class FindingVerdictIn(BaseModel):
    """A moderator's verdict on one AI finding. Never changes the claim or its outcome."""

    finding: FindingRefIn
    verdict: Literal["right", "wrong", "cleared"] = Field(
        description="right (Juste) | wrong (Faux) | cleared (take my verdict back)"
    )


class FindingVerdictOut(BaseModel):
    """The latest verdict on a finding of this claim."""

    finding: FindingRefOut
    kind: str = Field(description="the check code, or <section>:<item code>")
    verdict: Literal["right", "wrong", "cleared"]
    by_me: bool
    at: datetime

    @classmethod
    def of(cls, v: findings.Verdict) -> "FindingVerdictOut":
        return cls(
            finding=FindingRefOut.of(v.finding),
            kind=v.kind,
            verdict=v.verdict,
            by_me=v.by_me,
            at=v.at,
        )


class FindingKindPrecisionOut(BaseModel):
    """Moderators' verdicts on one kind of finding (a check in one state, or a brief item)."""

    kind: str
    source: Literal["check", "brief"]
    section: str
    code: str | None
    state: Literal["passed", "not_passed", "not_run"] | None = Field(
        description="a check: what it said when judged; a brief item: null"
    )
    right: int
    wrong: int
    precision: float | None = Field(description="right / (right + wrong)")


class FindingPrecisionOut(BaseModel):
    """How often moderators judged the AI findings right, per kind (latest verdict counts)."""

    days: int
    claims: int
    right: int
    wrong: int
    precision: float | None
    kinds: list[FindingKindPrecisionOut]


@router.get(
    "/findings/{claim_id}",
    response_model=list[FindingVerdictOut],
    summary="Moderators' verdicts on a claim's AI findings",
)
async def list_finding_verdicts(
    claim_id: uuid.UUID, staff: Staff, session: DbSession
) -> list[FindingVerdictOut]:
    """Staff (moderator, admin), not a party to the claim: the latest Juste / Faux verdict
    on each AI finding of the case (check lines and brief items), with whether it is yours.
    Taken-back verdicts are left out.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`."""
    return [
        FindingVerdictOut.of(v) for v in await findings.claim_verdicts(session, staff, claim_id)
    ]


@router.put(
    "/findings/{claim_id}",
    response_model=FindingVerdictOut,
    summary="Say whether an AI finding is right",
)
async def set_finding_verdict(
    claim_id: uuid.UUID, body: FindingVerdictIn, staff: Staff, session: DbSession
) -> FindingVerdictOut:
    """Staff (moderator, admin), not a party to the claim: Juste (right) or Faux (wrong) on
    one AI finding the case shows now, or cleared to take it back. Stored as AI feedback
    (history kept, the latest verdict counts) for the precision per finding kind and, on the
    claim-type line, as a training label; it never changes the claim, its state or outcome.
    Audited.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `404
    finding_not_found` (not on the case any more: open it again), `422 invalid_input`."""
    verdict = await findings.set_verdict(
        session, staff, claim_id, body.finding.finding(), body.verdict
    )
    await session.commit()
    return FindingVerdictOut.of(verdict)


@router.get(
    "/admin/findings",
    response_model=FindingPrecisionOut,
    summary="Precision of the AI findings, from moderators' verdicts",
)
async def get_finding_precision(
    _: Staff,
    session: DbSession,
    days: Annotated[int, Query(ge=1, le=365)] = 90,
) -> FindingPrecisionOut:
    """Staff (moderator, admin): for each kind of AI finding, how many verdicts said Juste
    and Faux in the last `days` days and the share judged right (precision). The latest
    verdict per finding counts.
    Errors: `403 forbidden`, `422 invalid_input`."""
    p = await findings.precision(session, days)
    return FindingPrecisionOut(
        days=p.days,
        claims=p.claims,
        right=p.right,
        wrong=p.wrong,
        precision=p.precision,
        kinds=[
            FindingKindPrecisionOut(
                kind=k.kind,
                source=k.source,  # type: ignore[arg-type]
                section=k.section,
                code=k.code,
                state=k.state,  # type: ignore[arg-type]
                right=k.right,
                wrong=k.wrong,
                precision=k.precision,
            )
            for k in p.kinds
        ],
    )
