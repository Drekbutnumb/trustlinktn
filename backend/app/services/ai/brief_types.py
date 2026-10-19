import logging
import uuid
from dataclasses import asdict, dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.identity import Identifier
from app.services.moderation import Case

logger = logging.getLogger("app.services.ai.brief")


BRIEF_VERSION = "claim_brief@v1"
RULES_MODEL = "rules/claim_brief@v1"
TASK = "claim_brief"
SIDES = ("claimant", "respondent")
NOTICE = (
    "Facts to check, each with the files or entries it comes from. Never a decision: you decide."
)
REMOVED = "[word removed]"
_MAX_FILES_DATES = 3
_QUOTE = 240

CHECK_NAMES = {
    "target_in_evidence": "The reported party appears in the files",
    "required_evidence": "The files the claim type needs",
    "evidence_not_reused": "Files not used in another reporter's claim",
    "reporter_in_good_standing": "The reporter's record",
    "facts_only_wording": "Facts-only wording",
    "dates_consistent": "Dates in the files near the incident",
    "amount_in_evidence": "The claim's amount in the files",
    "no_edit_signs": "No edit signs in the files",
    "type_confident": "The claim type model's reading",
    "screenshot_signs": "No signs inside the pictures",
    "filed_after_being_reported": "The buyer's earlier claims against this store",
}
_SIGN_TEXTS = {
    "clock_before_messages": "the status-bar clock ({clock}) is earlier than the latest message "
    "time read ({latest})",
    "line_compressed_differently": "{lines} line(s) of text compressed differently from the rest",
    "not_a_screen_ratio": "its size ({width}x{height}) is not a phone screen's",
}
_WHAT = {
    "phone": "number",
    "profile": "store",
    "carrier": "delivery company",
    "payment_handle": "wallet",
}
_ENTRY_WORDS = {
    "opening": "filed the claim",
    "response": "answered",
    "rebuttal": "answered back",
    "correction": "added a correction",
    "resolution_request": "proposed a resolution",
}


@dataclass
class Item:
    text: str
    cites: list[str] = field(default_factory=list)
    code: str | None = None
    params: dict[str, Any] = field(default_factory=dict)
    by: str = "rules"
    words: dict[str, list[str]] = field(default_factory=dict)


@dataclass
class Question(Item):
    to: str = "claimant"


@dataclass
class SideSays:
    role: str
    present: bool
    summary: str
    summary_by: str
    facts: list[Item]
    entry_ids: list[str]
    languages: list[str]
    plain_reading: str | None
    summary_code: str | None = None
    summary_params: dict[str, Any] = field(default_factory=dict)
    plain_terms: list[dict[str, str]] = field(default_factory=list)


@dataclass
class EvidenceFacts:
    evidence_id: str
    number: int
    entry_id: str
    side: str
    kind: str
    kind_label: str
    media: str
    status: str
    read_by: list[str]
    description: str | None
    shows: list[Item]
    does_not_show: list[Item]
    notes: list[Item]


@dataclass
class CheckLine:
    code: str
    name: str
    passed: bool | None
    detail: str
    evidence_ids: list[str]
    weight: float
    detail_code: str | None = None
    detail_params: dict[str, Any] = field(default_factory=dict)
    cited: list[dict[str, Any]] = field(default_factory=list)


TIMELINE_CODES = {
    "incident": ("incident",),
    "story": ("story",),
    "entry": ("entry",),
    "evidence_date": ("evidence_date",),
    "milestone": (
        "more_evidence_requested",
        "published_unverified",
        "fast_tracked",
        "reviewed",
        "closed",
    ),
    "deadline": ("deadline",),
}
RESPONDENT_CODES = (
    "buyer",
    "delivery_company",
    "delivery_agent",
    "store",
    "wallet_holder",
    "seller",
)


@dataclass
class TimelineItem:
    at: str
    kind: str
    text: str
    cites: list[str] = field(default_factory=list)
    code: str | None = None
    params: dict[str, Any] = field(default_factory=dict)


@dataclass
class ReasoningBrief:
    claim_id: uuid.UUID
    version: str
    engine: str
    model: str
    generated_at: str
    summary: str
    summary_by: str
    claimant: SideSays
    respondent: SideSays | None
    evidence: list[EvidenceFacts]
    checks: list[CheckLine]
    checks_evaluated_at: str | None
    differences: list[Item]
    timeline: list[TimelineItem]
    missing: list[Item]
    questions: list[Question]
    verification: dict[str, Any] | None
    external_outdated: bool
    refreshed_at: str | None
    notice: str = NOTICE
    summary_code: str | None = None
    summary_params: dict[str, Any] = field(default_factory=dict)

    def as_json(self) -> dict[str, Any]:
        out = asdict(self)
        out["claim_id"] = str(self.claim_id)
        return out


@dataclass
class BriefInput:
    claim: Claim
    entries: list[ClaimEntry]
    hidden: int
    files: dict[uuid.UUID, list[Evidence]]
    target_type: str
    target_display: str

    @property
    def evidence(self) -> list[Evidence]:
        return [ev for e in self.entries for ev in self.files.get(e.id, [])]

    def based_on(self) -> list[str]:
        return sorted(str(e.id) for e in self.entries) + sorted(
            f"{ev.id}:{ev.processing_status}" for ev in self.evidence
        )

    @classmethod
    def from_case(cls, case: Case) -> "BriefInput":
        sides = [e for e in case.entries if e.role in SIDES]
        visible = [e for e in sides if e.status == "visible"]
        files = {
            e.id: [ev for ev in case.evidence.get(e.id, []) if ev.status == "uploaded"]
            for e in visible
        }
        return cls(
            case.claim,
            visible,
            len(sides) - len(visible),
            files,
            case.target.type,
            case.target.display,
        )


async def load_input(session: AsyncSession, claim: Claim) -> BriefInput:
    sides = list(
        await session.scalars(
            select(ClaimEntry)
            .where(ClaimEntry.claim_id == claim.id, ClaimEntry.role.in_(SIDES))
            .order_by(ClaimEntry.created_at, ClaimEntry.id)
        )
    )
    visible = [e for e in sides if e.status == "visible"]
    files: dict[uuid.UUID, list[Evidence]] = {e.id: [] for e in visible}
    if visible:
        for ev in await session.scalars(
            select(Evidence)
            .where(Evidence.entry_id.in_(list(files)), Evidence.status == "uploaded")
            .order_by(Evidence.created_at, Evidence.id)
        ):
            files[ev.entry_id].append(ev)
    target = await session.get_one(Identifier, claim.target_identifier_id)
    return BriefInput(
        claim, visible, len(sides) - len(visible), files, target.type_code, target.display_hint
    )
