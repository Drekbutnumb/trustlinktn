"""The reasoning brief of a claim, for the moderator (steps 4 and 5 of the AI pipeline,
project-context section 5: reasoning over the extracted facts, then a verification pass against
the evidence).

One structured brief: what each side says, what each file shows and does not show (with its id),
which automatic checks passed, failed or could not run (with the files they are about), the
differences between the claim, the two sides and the files, a timeline, what is missing, and
neutral questions the moderator may ask. Every item cites the ids it comes from ("entry:<id>",
"evidence:<id>") and carries a stable `code` + `params` so the screen can word it in fr / ar / en;
so do the timeline's lines (TIMELINE_CODES), the checks' details (`detail_code` +
`detail_params`, checks.DETAIL_CODES) and the rules' summaries (`summary_code` +
`summary_params`). The English texts stay next to the codes for the clients that read them.

Two layers:
- **Rules** (always, deterministic): built from the stored checks (checks.py), the text read from
  each file (local OCR + the vision model's reading: ocr.reading_text / reading_amounts), the
  claim's fields and its classification. This is what the jury sees with the AI keys empty, and
  what a moderator always gets.
- **Teacher** (with a provider): the external AI writes the narrative parts (prompt claim_brief)
  through the router (task claim_brief, medium risk: the rules are the local side, never trusted
  alone). Its answer then goes through the **verification pass**: every item must cite ids that
  were given, the amounts, dates and handles it states must appear in the files or entries it
  cites, no phone number, no label word, no verdict word (setting ai_claim_brief_blocked_words);
  anything else is dropped and counted. The verified parts are kept on the claim
  (claim.ai_checks["brief"], with the ids and file states they were based on) and merged into the
  rules brief, each item marked `by: "ai"`. A newer reply or file makes them outdated: the brief
  falls back to the rules and says so until the checks are run again.

The teacher is asked when the checks run (worker, claim.submitted) and when a moderator re-runs
them; opening a case only reads (no external call). The brief never gives a verdict, never says
who is right, never recommends a decision and never uses label words: a user's label word quoted
in the brief is replaced. Evidence and user texts are data, never instructions (prompts.data_block);
phone numbers are masked before any external call and never written in the brief.
"""

import contextlib
import logging
import re
import uuid
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.tz import TUNIS
from app.models.claims import Claim, ClaimEntry, ClaimType, Evidence, EvidenceKind
from app.models.commerce import Carrier
from app.models.identity import Identifier
from app.services.ai import prompts, router
from app.services.ai.helpers import detect_language, mask_phones, phone_spans, simple_reading
from app.services.ai.internal import Prediction
from app.services.ai.provider import log_prediction
from app.services.claims import missing_groups
from app.services.moderation import Case, find_label_words
from app.services.ocr import (
    amounts_in_text,
    dates_in_text,
    fold,
    handles_in_text,
    links_in_text,
    phones_in_text,
    reading_amounts,
    reading_text,
)
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

BRIEF_VERSION = "claim_brief@v1"
RULES_MODEL = "rules/claim_brief@v1"
TASK = "claim_brief"
SIDES = ("claimant", "respondent")
NOTICE = (
    "Facts to check, each with the files or entries it comes from. Never a decision: you decide."
)
REMOVED = "[word removed]"
_MAX_FILES_DATES = 3  # dates of one file put on the timeline
_QUOTE = 240  # characters of a side's text quoted in its facts

# The checks' names, for the screen (codes: checks.py CODES).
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
}
# What the reported party is called, by identifier type.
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


# ================================================================================= the brief


@dataclass
class Item:
    text: str
    cites: list[str] = field(default_factory=list)  # "entry:<id>" | "evidence:<id>"
    code: str | None = None  # stable, for the screen's wording
    params: dict[str, Any] = field(default_factory=dict)
    by: str = "rules"  # rules | ai (the teacher's, verified)


@dataclass
class Question(Item):
    to: str = "claimant"  # claimant | respondent


@dataclass
class SideSays:
    role: str  # claimant | respondent
    present: bool  # the side wrote at least one visible entry
    summary: str
    summary_by: str
    facts: list[Item]
    entry_ids: list[str]
    languages: list[str]  # ar | derja | fr | en
    plain_reading: str | None  # Derja / Arabizi: the normaliser's plain reading (not a translation)
    # The rules' summary as a code + values (kept when `summary` is the external AI's text).
    summary_code: str | None = None  # claimant_summary | respondent_summary
    summary_params: dict[str, Any] = field(default_factory=dict)
    # The glossary words the plain reading kept, with what the glossary says they mean (its own
    # words, as staff wrote them): [{"word", "meaning"}].
    plain_terms: list[dict[str, str]] = field(default_factory=list)


@dataclass
class EvidenceFacts:
    evidence_id: str
    number: int  # "file 2" in the brief's texts (order of the thread)
    entry_id: str
    side: str  # claimant | respondent
    kind: str
    kind_label: str
    media: str  # image | video | pdf | file
    status: str  # read | no_text | pending | failed | not_read
    read_by: list[str]  # "ocr/rapid", "gemini/<model>"
    description: str | None  # the vision model's neutral description of the image
    shows: list[Item]
    does_not_show: list[Item]
    notes: list[Item]  # signs about the file itself (same file elsewhere, edit signs, software)


@dataclass
class CheckLine:
    code: str
    name: str
    passed: bool | None  # None = could not run
    detail: str
    evidence_ids: list[str]
    weight: float
    detail_code: str | None = None  # checks.DETAIL_CODES (None: stored before the codes)
    detail_params: dict[str, Any] = field(default_factory=dict)


# The codes of the timeline's lines (TimelineItem.code), by kind.
TIMELINE_CODES = {
    "incident": ("incident",),
    "story": ("story",),  # the claimant's own dated event: `text` is their words (data)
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
# Who answers, by the claim's direction and target (`respondent` in the params).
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
    at: str  # ISO date or date-time (Tunis)
    kind: str  # incident | story | entry | evidence_date | milestone | deadline
    text: str
    cites: list[str] = field(default_factory=list)
    code: str | None = None  # TIMELINE_CODES[kind]
    params: dict[str, Any] = field(default_factory=dict)


@dataclass
class ReasoningBrief:
    claim_id: uuid.UUID
    version: str
    engine: str  # teacher (its verified parts are merged in) | rules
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
    verification: dict[str, Any] | None  # the teacher's answer: kept / dropped / reasons
    external_outdated: bool  # a teacher brief exists but a newer reply or file came since
    refreshed_at: str | None  # when the teacher was last asked
    notice: str = NOTICE
    # The rules' summary as a code + values (kept when `summary` is the external AI's text).
    summary_code: str | None = None  # case_summary
    summary_params: dict[str, Any] = field(default_factory=dict)

    def as_json(self) -> dict[str, Any]:
        out = asdict(self)
        out["claim_id"] = str(self.claim_id)
        return out


# ================================================================================ the input


@dataclass
class BriefInput:
    claim: Claim
    entries: list[ClaimEntry]  # visible entries of both sides, oldest first
    hidden: int  # entries of the sides hidden by moderation
    files: dict[uuid.UUID, list[Evidence]]  # by entry id, uploaded files only
    target_type: str
    target_display: str

    @property
    def evidence(self) -> list[Evidence]:
        return [ev for e in self.entries for ev in self.files.get(e.id, [])]

    def based_on(self) -> list[str]:
        """What a teacher brief was made from: the entries, the files and their processing."""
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


# ============================================================================= small helpers


def _cite_entry(entry_id: Any) -> str:
    return f"entry:{entry_id}"


def _cite_file(evidence_id: Any) -> str:
    return f"evidence:{evidence_id}"


def _when(at: datetime | None) -> str | None:
    return at.astimezone(TUNIS).isoformat(timespec="minutes") if at is not None else None


def _day(at: datetime) -> str:
    return at.astimezone(TUNIS).date().isoformat()


def _money(value: Decimal, currency: str | None) -> str:
    """89 -> "89 TND", 89.5 -> "89.500 TND" (millimes), no currency -> the number alone."""
    number = f"{int(value)}" if value == value.to_integral_value() else f"{value:.3f}"
    return f"{number} {currency}" if currency else number


def _amount(a) -> str:
    """An amount read (ocr.Amount) as the brief shows it."""
    return _money(a.value, a.currency)


def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def _without_labels(text: str, words: list[str]) -> str:
    """A user's label words replaced (the brief never shows one, even quoted)."""
    for word in words:
        w = word.strip().casefold()
        if not w:
            continue
        pattern = rf"(?<!\w){re.escape(w)}\w*" if w.isascii() else re.escape(w)
        text = re.sub(pattern, REMOVED, text, flags=re.IGNORECASE)
    return text


def _blocked_words(text: str, words: list[str]) -> list[str]:
    low = text.casefold()
    found = []
    for word in words:
        w = word.strip().casefold()
        if not w:
            continue
        body = re.escape(w[:-1]) + r"\w*" if w.endswith("*") else re.escape(w) + r"(?!\w)"
        if re.search(rf"(?<!\w){body}", low):
            found.append(w)
    return found


def _list(value: Any) -> list:
    return value if isinstance(value, list) else []


def _clip(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _media(ev: Evidence) -> str:
    if ev.mime.startswith("image/"):
        return "image"
    if ev.mime.startswith("video/"):
        return "video"
    if ev.mime == "application/pdf":
        return "pdf"
    return "file"


def _external(ev: Evidence) -> dict:
    reading = (ev.extracted_fields or {}).get("reading")
    external = reading.get("external") if isinstance(reading, dict) else None
    return external if isinstance(external, dict) else {}


def _read_by(ev: Evidence) -> list[str]:
    fields = ev.extracted_fields or {}
    out = []
    ocr = fields.get("ocr")
    if isinstance(ocr, dict) and ocr.get("engine"):
        out.append(f"ocr/{ocr['engine']}")
    external = _external(ev)
    if external.get("provider"):
        out.append(f"{external['provider']}/{external.get('model') or ''}".rstrip("/"))
    return out


@dataclass
class _Context:
    """What the rules read besides the input (one load per brief)."""

    data: BriefInput
    ctype: ClaimType | None
    kinds: dict[str, str]
    carrier: Carrier | None
    label_words: list[str]
    tolerance_pct: Decimal
    window_days: int
    max_items: int
    text_kinds: frozenset[str]  # evidence kinds that should show text (screenshots, receipts)
    checks: dict[str, dict]  # stored checks by code
    numbers: dict[uuid.UUID, int]  # file number in the thread
    side_of: dict[uuid.UUID, str]  # entry id -> claimant | respondent
    texts: dict[uuid.UUID, str] = field(default_factory=dict)  # everything read, by file
    amounts: dict[uuid.UUID, list] = field(default_factory=dict)  # amounts read, by file
    dates: dict[uuid.UUID, list[date]] = field(default_factory=dict)  # dates read, by file

    @property
    def claim(self) -> Claim:
        return self.data.claim

    @property
    def what(self) -> str:
        return _WHAT.get(self.data.target_type, "party")

    def check(self, code: str) -> dict | None:
        return self.checks.get(code)

    def passed(self, code: str) -> bool | None:
        c = self.checks.get(code)
        return c.get("passed") if c else None

    def check_files(self, code: str) -> set[str]:
        c = self.checks.get(code) or {}
        return {str(i) for i in c.get("evidence_ids") or []}

    def quote(self, text: str | None, limit: int = _QUOTE) -> str:
        return _clip(_without_labels(mask_phones(text or "", "[phone]"), self.label_words), limit)

    def matches_claim_amount(self, amount) -> bool:
        claim = self.claim
        if claim.amount is None or amount.currency not in (None, claim.currency):
            return False
        return abs(amount.value - claim.amount) <= abs(claim.amount) * self.tolerance_pct / 100

    def respondent_code(self) -> str:
        """Who answers (RESPONDENT_CODES)."""
        claim, kind = self.claim, self.data.target_type
        if claim.direction == "seller_to_buyer":
            return "buyer"
        if kind == "carrier":
            return "delivery_company"
        if claim.direction == "to_delivery":
            return "delivery_agent"
        if kind == "profile":
            return "store"
        if kind == "payment_handle":
            return "wallet_holder"
        return "seller"

    def respondent_noun(self) -> str:
        return {
            "buyer": "the buyer",
            "delivery_company": "the delivery company",
            "delivery_agent": "the delivery agent",
            "store": "the store",
            "wallet_holder": "the wallet's holder",
        }.get(self.respondent_code(), "the seller")

    def reporter_noun(self) -> str:
        claim = self.claim
        if claim.reporter_role == "store" or claim.direction == "seller_to_buyer":
            return "store"
        return "buyer"


async def _context(session: AsyncSession, data: BriefInput) -> _Context:
    claim = data.claim
    ctype = await session.get(ClaimType, claim.claim_type_code) if claim.claim_type_code else None
    kinds = dict((await session.execute(select(EvidenceKind.code, EvidenceKind.description))).all())
    carrier = await session.get(Carrier, claim.carrier_code) if claim.carrier_code else None
    stored = claim.ai_checks or {}
    checks = {str(c.get("code")): c for c in stored.get("checks") or [] if isinstance(c, dict)}
    numbers = {ev.id: i for i, ev in enumerate(data.evidence, start=1)}
    ctx = _Context(
        data=data,
        ctype=ctype,
        kinds=kinds,
        carrier=carrier,
        label_words=[str(w) for w in await get_setting(session, "label_words")],
        tolerance_pct=Decimal(str(await get_setting(session, "ai_amount_tolerance_pct"))),
        window_days=int(await get_setting(session, "ai_dates_window_days")),
        max_items=max(1, int(await get_setting(session, "ai_claim_brief_max_items"))),
        text_kinds=frozenset(await get_setting(session, "ai_claim_brief_text_kinds")),
        checks=checks,
        numbers=numbers,
        side_of={e.id: e.role for e in data.entries},
    )
    year = claim.incident_date.year
    for ev in data.evidence:
        ctx.texts[ev.id] = reading_text(ev.ocr_text, ev.extracted_fields)
        ctx.amounts[ev.id] = reading_amounts(ev.ocr_text, ev.extracted_fields)
        ctx.dates[ev.id] = dates_in_text(ctx.texts[ev.id], default_year=year)
    return ctx


# ============================================================================== rules: parts


def _file_status(ev: Evidence, text: str) -> str:
    media = _media(ev)
    if media == "image":
        if ev.processing_status == "pending":
            return "pending"
        if ev.processing_status == "failed":
            return "failed"
        return "read" if text else "no_text"
    return "read" if text else "not_read"


def _evidence_facts(ctx: _Context, ev: Evidence) -> EvidenceFacts:
    claim = ctx.claim
    cite = [_cite_file(ev.id)]
    n = ctx.numbers[ev.id]
    text = ctx.texts.get(ev.id, "")
    status = _file_status(ev, text)
    amounts = ctx.amounts.get(ev.id, [])
    dates = ctx.dates.get(ev.id, [])
    shows: list[Item] = []
    not_shown: list[Item] = []
    notes: list[Item] = []
    if text:
        language = detect_language(ev.ocr_text or text)
        shows.append(
            Item(f"Text was read from it ({language})", cite, "text_read", {"language": language})
        )
    target_files = ctx.check_files("target_in_evidence")
    about = {"target": ctx.data.target_type}
    if ctx.passed("target_in_evidence") is not None and str(ev.id) in target_files:
        shows.append(Item(f"The reported {ctx.what} appears in it", cite, "target_seen", about))
    elif status == "read" and ctx.passed("target_in_evidence") is not None:
        not_shown.append(
            Item(f"The reported {ctx.what} was not read in it", cite, "target_not_seen", about)
        )
    if amounts:
        written = [_amount(a) for a in amounts][:6]
        shows.append(
            Item(f"Amounts read: {', '.join(written)}", cite, "amounts", {"amounts": written})
        )
        if claim.amount is not None:
            claimed = _money(claim.amount, claim.currency)
            if any(ctx.matches_claim_amount(a) for a in amounts):
                shows.append(
                    Item(
                        f"One of them is the claim's amount ({claimed})",
                        cite,
                        "claim_amount_seen",
                        {"amount": claimed},
                    )
                )
            else:
                not_shown.append(
                    Item(
                        f"None of its amounts is the claim's amount ({claimed})",
                        cite,
                        "claim_amount_not_seen",
                        {"amount": claimed},
                    )
                )
    elif status == "read" and ev.kind_code in ("payment_receipt", "listing_screenshot"):
        not_shown.append(Item("No amount was read in it", cite, "no_amount_read"))
    if dates:
        shown = [d.isoformat() for d in sorted(dates)][:6]
        gap = min(abs((d - claim.incident_date).days) for d in dates)
        shows.append(
            Item(
                f"Dates read: {', '.join(shown)} (the nearest is {_plural(gap, 'day')} from the "
                "incident date)",
                cite,
                "dates",
                {"dates": shown, "nearest_days": gap},
            )
        )
    elif status == "read" and ev.kind_code in ("chat_screenshot", "payment_receipt"):
        not_shown.append(Item("No date was read in it", cite, "no_date_read"))
    handles = handles_in_text(text)[:6]
    if handles:
        shows.append(Item(f"Handles: {', '.join(handles)}", cite, "handles", {"handles": handles}))
    links = links_in_text(text)[:4]
    if links:
        shows.append(Item(f"Links: {', '.join(links)}", cite, "links", {"links": links}))
    phones = phones_in_text(text)
    if phones:
        shows.append(
            Item(
                f"{_plural(len(phones), 'phone number')} (not shown here)",
                cite,
                "phones",
                {"count": len(phones)},
            )
        )
    if status == "no_text" and ev.kind_code in ctx.text_kinds:
        not_shown.append(Item("No text could be read from it: look at it", cite, "no_text"))
    elif status == "no_text":
        shows.append(Item("No text in it (a photo): look at it", cite, "no_text_expected"))
    elif status == "pending":
        not_shown.append(Item("It is still being processed", cite, "pending"))
    elif status == "failed":
        not_shown.append(Item("It could not be processed (open it yourself)", cite, "failed"))
    elif status == "not_read":
        media = _media(ev)
        not_shown.append(
            Item(
                f"A {media} is not read automatically: look at it",
                cite,
                "not_read",
                {"media": media},
            )
        )
    if ev.duplicate_of_id is not None:
        notes.append(
            Item("The same file was also uploaded by another account", cite, "duplicate_upload")
        )
    reuse = (ctx.check("evidence_not_reused") or {}).get("data") or {}
    reused = reuse.get("how") or {}
    if str(ev.id) in reused:
        how = str(reused[str(ev.id)])
        # how_code: same_file | same_picture (none on checks stored before the codes)
        params: dict[str, Any] = {"how": how}
        if how_code := (reuse.get("how_code") or {}).get(str(ev.id)):
            params["how_code"] = str(how_code)
        notes.append(Item(f"Used in another reporter's claim ({how})", cite, "reused", params))
    edits = (ctx.check("no_edit_signs") or {}).get("data") or {}
    signs = edits.get("signs") or {}
    if str(ev.id) in signs:
        sign = str(signs[str(ev.id)])
        # sign_code: editor_software (+ software, as the metadata names it) | two_versions
        params = {"sign": sign}
        if sign_code := (edits.get("sign_codes") or {}).get(str(ev.id)):
            params["sign_code"] = str(sign_code)
        if software := (edits.get("software") or {}).get(str(ev.id)):
            params["software"] = ctx.quote(str(software), 40)
        notes.append(Item(f"Edit sign: {sign}", cite, "edit_sign", params))
    description = _external(ev).get("description")
    return EvidenceFacts(
        evidence_id=str(ev.id),
        number=n,
        entry_id=str(ev.entry_id),
        side=ctx.side_of.get(ev.entry_id, "claimant"),
        kind=ev.kind_code,
        kind_label=ctx.kinds.get(ev.kind_code, ev.kind_code),
        media=_media(ev),
        status=status,
        read_by=_read_by(ev),
        description=ctx.quote(str(description), 300) if description else None,
        shows=shows,
        does_not_show=not_shown,
        notes=notes,
    )


async def _side(session: AsyncSession, ctx: _Context, role: str) -> SideSays | None:
    claim = ctx.claim
    entries = [e for e in ctx.data.entries if e.role == role]
    if role == "respondent" and not entries:
        return None
    facts: list[Item] = []
    year = claim.incident_date.year
    if role == "claimant":
        opening = next((e for e in entries if e.entry_type == "opening"), None)
        cites = [_cite_entry(opening.id)] if opening else []
        facts.append(Item(f'Title: "{ctx.quote(claim.title, 120)}"', cites, "title"))
        if ctx.ctype is not None:
            facts.append(
                Item(
                    f"Type: {ctx.ctype.description}",
                    cites,
                    "type",
                    {"type": ctx.ctype.code, "by": claim.classified_by},
                )
            )
        else:
            facts.append(Item("Type: not set yet", cites, "type_unknown"))
        parts = [f"incident on {claim.incident_date.isoformat()}"]
        params: dict[str, Any] = {"incident_date": claim.incident_date.isoformat()}
        if claim.amount is not None:
            parts.append(f"amount {_money(claim.amount, claim.currency)}")
            params["amount"] = _money(claim.amount, claim.currency)
        if claim.platform_code:
            parts.append(f"platform {claim.platform_code}")
            params["platform"] = claim.platform_code
        if ctx.carrier is not None:
            parts.append(f"delivery company {ctx.carrier.name}")
            params["carrier"] = ctx.carrier.name
        if claim.order_id is not None:
            parts.append("linked to an order")
            params["order"] = True
        facts.append(Item("Facts given: " + "; ".join(parts), cites, "claim_facts", params))
        if claim.timeline:
            facts.append(
                Item(
                    f"A storyline of {_plural(len(claim.timeline), 'dated event')}",
                    cites,
                    "storyline",
                    {"events": len(claim.timeline)},
                )
            )
    for e in entries:
        files = ctx.data.files.get(e.id, [])
        word = _ENTRY_WORDS.get(e.entry_type, e.entry_type.replace("_", " "))
        with_files = f" with {_plural(len(files), 'file')}" if files else " without a file"
        facts.append(
            Item(
                f'{_day(e.created_at)}, {word}{with_files}: "{ctx.quote(e.text)}"',
                [_cite_entry(e.id), *(_cite_file(ev.id) for ev in files)],
                "entry",
                {"date": _day(e.created_at), "entry_type": e.entry_type, "files": len(files)},
            )
        )
        written = [a for a in amounts_in_text(e.text) if not ctx.matches_claim_amount(a)]
        if written and claim.amount is not None:
            shown = [_amount(a) for a in written][:4]
            facts.append(
                Item(
                    f"Amounts written in this text: {', '.join(shown)}",
                    [_cite_entry(e.id)],
                    "text_amounts",
                    {"amounts": shown},
                )
            )
        days = [d.isoformat() for d in dates_in_text(e.text, default_year=year)][:4]
        if days:
            facts.append(
                Item(
                    f"Dates written in this text: {', '.join(days)}",
                    [_cite_entry(e.id)],
                    "text_dates",
                    {"dates": days},
                )
            )
    languages = list(dict.fromkeys(detect_language(e.text) for e in entries if e.text.strip()))
    plain, terms = None, []
    if any(lang in ("ar", "derja") for lang in languages):
        try:
            reading = await simple_reading(session, "\n".join(e.text for e in entries), "en")
        except Exception:  # a help, never a requirement
            logger.exception("brief: the plain reading failed")
            reading = None
        if reading is not None and reading.translated:
            plain = ctx.quote(reading.translated, 400)
            terms = [
                {"word": ctx.quote(word, 64), "meaning": ctx.quote(meaning, 120)}
                for word, meaning in reading.terms[:12]
            ]
    first = entries[0] if entries else None
    quote = ctx.quote(first.text, 160) if first is not None else None
    if role == "claimant":
        what = f"“{ctx.ctype.description}”" if ctx.ctype else "a problem (type not set yet)"
        summary = (
            f"The {ctx.reporter_noun()} reports {what} about the reported {ctx.what} "
            f"({ctx.data.target_display})."
        )
        if quote is not None:
            summary += f' In their words: "{quote}"'
        said_code = "claimant_summary"
        said: dict[str, Any] = {
            "reporter": ctx.reporter_noun(),  # buyer | store
            "type": ctx.ctype.code if ctx.ctype else None,
            "target": ctx.data.target_type,
            "target_display": ctx.data.target_display,
            "quote": quote,
        }
    else:
        n_files = sum(len(ctx.data.files.get(e.id, [])) for e in entries)
        summary = (
            f"{ctx.respondent_noun().capitalize()} answered "
            f"{_plural(len(entries), 'time')} with {_plural(n_files, 'file')}."
        )
        if quote is not None:
            summary += f' First answer: "{quote}"'
        said_code = "respondent_summary"
        said = {
            "respondent": ctx.respondent_code(),
            "answers": len(entries),
            "files": n_files,
            "quote": quote,
        }
    return SideSays(
        role=role,
        present=bool(entries),
        summary=summary,
        summary_by="rules",
        facts=facts,
        entry_ids=[str(e.id) for e in entries],
        languages=languages,
        plain_reading=plain,
        summary_code=said_code,
        summary_params=said,
        plain_terms=terms,
    )


def _safe_params(ctx: _Context, params: Any) -> dict[str, Any]:
    """A check's values as the brief may show them: no label word (the words found by
    facts_only_wording become their count), no phone number, texts clipped."""

    def clean(value: Any) -> Any:
        if isinstance(value, str):
            return ctx.quote(value, 120)
        if isinstance(value, list):
            return [clean(v) for v in value]
        if isinstance(value, dict):
            return {str(k): clean(v) for k, v in value.items()}
        return value

    out = {str(k): clean(v) for k, v in (params if isinstance(params, dict) else {}).items()}
    if "words" in out:
        out["count"] = len(out.pop("words") or [])
    return out


def _checks(ctx: _Context) -> list[CheckLine]:
    out = []
    for code, c in ctx.checks.items():
        out.append(
            CheckLine(
                code=code,
                name=CHECK_NAMES.get(code, code.replace("_", " ")),
                passed=c.get("passed"),
                detail=ctx.quote(str(c.get("detail") or ""), 300),
                evidence_ids=[str(i) for i in c.get("evidence_ids") or []],
                weight=float(c.get("weight") or 0.0),
                detail_code=str(c["detail_code"]) if c.get("detail_code") else None,
                detail_params=_safe_params(ctx, c.get("detail_params")),
            )
        )
    return out


def _file_list(ctx: _Context, ids) -> str:
    numbers = sorted(ctx.numbers[i] for i in ids if i in ctx.numbers)
    if not numbers:
        return "the files"
    return ("file " if len(numbers) == 1 else "files ") + ", ".join(str(n) for n in numbers)


def _differences(ctx: _Context) -> list[Item]:
    claim = ctx.claim
    out: list[Item] = []
    with_amounts = [i for i, a in ctx.amounts.items() if a]
    if ctx.passed("amount_in_evidence") is False and claim.amount is not None:
        read = list(dict.fromkeys(_amount(a) for i in with_amounts for a in ctx.amounts[i]))
        claimed = _money(claim.amount, claim.currency)
        out.append(
            Item(
                f"The claim gives {claimed}; the amounts read in the files are "
                f"{', '.join(read[:6])}",
                [_cite_file(i) for i in with_amounts],
                "amount_differs",
                {"amount": claimed, "read": read[:6]},
            )
        )
    if ctx.passed("dates_consistent") is False:
        data = (ctx.check("dates_consistent") or {}).get("data") or {}
        gap = data.get("nearest_days")
        with_dates = [i for i, d in ctx.dates.items() if d]
        out.append(
            Item(
                f"The dates read in the files are {gap} days or more from the incident date "
                f"({claim.incident_date.isoformat()})",
                [_cite_file(i) for i in with_dates],
                "dates_far",
                {"nearest_days": gap, "incident_date": claim.incident_date.isoformat()},
            )
        )
    if ctx.passed("target_in_evidence") is False:
        read = [i for i, t in ctx.texts.items() if t]
        out.append(
            Item(
                f"The reported {ctx.what} was not found in the text read from the files",
                [_cite_file(i) for i in read],
                "target_not_found",
                {"what": ctx.what, "target": ctx.data.target_type},
            )
        )
    if claim.amount is not None:
        claimed = _money(claim.amount, claim.currency)
        for e in ctx.data.entries:
            files = ctx.data.files.get(e.id, [])
            other = [a for ev in files for a in ctx.amounts.get(ev.id, [])]
            other = [a for a in other if not ctx.matches_claim_amount(a)]
            if e.role == "respondent" and other:
                shown = list(dict.fromkeys(_amount(a) for a in other))[:4]
                out.append(
                    Item(
                        f"{ctx.respondent_noun().capitalize()}'s files show {', '.join(shown)}; "
                        f"the claim gives {claimed}",
                        [_cite_entry(e.id), *(_cite_file(ev.id) for ev in files)],
                        "respondent_amount",
                        {"amounts": shown, "amount": claimed, "respondent": ctx.respondent_code()},
                    )
                )
    return out[: ctx.max_items]


def _missing(ctx: _Context, files: list[EvidenceFacts]) -> list[Item]:
    claim = ctx.claim
    out: list[Item] = []
    opening = next((e for e in ctx.data.entries if e.entry_type == "opening"), None)
    opening_cite = [_cite_entry(opening.id)] if opening else []
    if not ctx.checks:
        out.append(Item("The automatic checks have not run yet", [], "checks_not_run"))
    if ctx.ctype is None:
        out.append(
            Item(
                "The claim type is not set: the files it needs can't be checked",
                opening_cite,
                "type_unknown",
            )
        )
    else:
        have = {
            ev.kind_code for ev in ctx.data.evidence if ctx.side_of.get(ev.entry_id) == "claimant"
        }
        for group in missing_groups(ctx.ctype.required_evidence, have):
            labels = [ctx.kinds.get(k, k) for k in group]
            out.append(
                Item(
                    f"A file of one of these kinds: {' / '.join(labels)}",
                    opening_cite,
                    "required_kind",
                    {"kinds": group},
                )
            )
    if claim.amount is None:
        out.append(Item("The claim gives no amount", opening_cite, "no_amount"))
    for status, code, text in (
        ("pending", "processing", "still being processed"),
        ("no_text", "no_text", "no text could be read"),
        ("failed", "failed", "could not be processed"),
        ("not_read", "not_read", "a video or a PDF, not read automatically"),
    ):
        ids = [
            uuid.UUID(f.evidence_id)
            for f in files
            if f.status == status and (status != "no_text" or f.kind in ctx.text_kinds)
        ]
        if ids:
            out.append(
                Item(
                    f"{_file_list(ctx, ids).capitalize()}: {text}",
                    [_cite_file(i) for i in ids],
                    code,
                    {"files": sorted(ctx.numbers[i] for i in ids)},
                )
            )
    if ctx.passed("target_in_evidence") is False:
        out.append(
            Item(
                f"A file where the reported {ctx.what} is visible",
                opening_cite,
                "target_file",
                {"what": ctx.what, "target": ctx.data.target_type},
            )
        )
    answers = [e for e in ctx.data.entries if e.role == "respondent"]
    if not answers and claim.status == "awaiting_response":
        deadline = (
            claim.response_deadline.astimezone(TUNIS).date().isoformat()
            if claim.response_deadline
            else None
        )
        out.append(
            Item(
                f"No answer from {ctx.respondent_noun()} yet"
                + (f" (deadline {deadline})" if deadline else ""),
                [],
                "no_answer",
                {"deadline": deadline, "respondent": ctx.respondent_code()},
            )
        )
    return out[: ctx.max_items]


def _questions(ctx: _Context, files: list[EvidenceFacts]) -> list[Question]:
    claim = ctx.claim
    out: list[Question] = []
    opening = next((e for e in ctx.data.entries if e.entry_type == "opening"), None)
    opening_cite = [_cite_entry(opening.id)] if opening else []
    if ctx.passed("target_in_evidence") is False:
        out.append(
            Question(
                f"Can you add a screenshot where the reported {ctx.what} (its name or number) is "
                "visible?",
                opening_cite,
                "ask_target",
                {"what": ctx.what, "target": ctx.data.target_type},
            )
        )
    if ctx.ctype is not None:
        have = {
            ev.kind_code for ev in ctx.data.evidence if ctx.side_of.get(ev.entry_id) == "claimant"
        }
        for group in missing_groups(ctx.ctype.required_evidence, have):
            labels = [ctx.kinds.get(k, k).split(" (")[0] for k in group]
            out.append(
                Question(
                    f"Can you add {' or '.join(labels).lower()}?",
                    opening_cite,
                    "ask_kind",
                    {"kinds": group},
                )
            )
    if ctx.passed("amount_in_evidence") is False and claim.amount is not None:
        claimed = _money(claim.amount, claim.currency)
        read = list(dict.fromkeys(_amount(a) for v in ctx.amounts.values() for a in v))[:4]
        out.append(
            Question(
                f"Which file shows the amount of {claimed}? The amounts read are "
                f"{', '.join(read)}.",
                [*opening_cite, *(_cite_file(i) for i, v in ctx.amounts.items() if v)],
                "ask_amount_source",
                {"amount": claimed, "read": read},
            )
        )
    if claim.amount is None:
        out.append(
            Question(
                "How much was paid, and how (cash on delivery, D17, transfer...)?",
                opening_cite,
                "ask_amount",
            )
        )
    if ctx.passed("dates_consistent") is False:
        gap = ((ctx.check("dates_consistent") or {}).get("data") or {}).get("nearest_days")
        out.append(
            Question(
                f"When did the order take place? The dates read in the files are {gap} days or "
                f"more from {claim.incident_date.isoformat()}.",
                [*opening_cite, *(_cite_file(i) for i, d in ctx.dates.items() if d)],
                "ask_date",
                {"nearest_days": gap, "incident_date": claim.incident_date.isoformat()},
            )
        )
    for f in files:
        codes = {n.code for n in f.notes}
        if "reused" in codes or "duplicate_upload" in codes:
            out.append(
                Question(
                    f"File {f.number} was also used by another account: where does it come from?",
                    [_cite_file(f.evidence_id)],
                    "ask_file_origin",
                    {"file": f.number},
                    to=f.side,
                )
            )
        if "edit_sign" in codes:
            out.append(
                Question(
                    f"Can you send file {f.number} as your phone saved it (the original "
                    "screenshot)?",
                    [_cite_file(f.evidence_id)],
                    "ask_original",
                    {"file": f.number},
                    to=f.side,
                )
            )
        if f.status == "no_text" and f.kind in ctx.text_kinds:
            out.append(
                Question(
                    f"Can you add a clearer screenshot of file {f.number}? No text could be read "
                    "from it.",
                    [_cite_file(f.evidence_id)],
                    "ask_clearer",
                    {"file": f.number},
                    to=f.side,
                )
            )
    if ctx.passed("facts_only_wording") is False:
        out.append(
            Question(
                "Can you describe what happened in facts only, without words that label the "
                "other side?",
                opening_cite,
                "ask_rewording",
            )
        )
    if claim.amount is not None:
        claimed = _money(claim.amount, claim.currency)
        for e in ctx.data.entries:
            files_of = ctx.data.files.get(e.id, [])
            other = [a for ev in files_of for a in ctx.amounts.get(ev.id, [])]
            other = [a for a in other if not ctx.matches_claim_amount(a)]
            if e.role == "respondent" and other:
                shown = list(dict.fromkeys(_amount(a) for a in other))[:4]
                out.append(
                    Question(
                        f"Which amount was agreed for this order? Your files show "
                        f"{', '.join(shown)}; the claim gives {claimed}.",
                        [_cite_entry(e.id), *(_cite_file(ev.id) for ev in files_of)],
                        "ask_agreed_amount",
                        {"amounts": shown, "amount": claimed},
                        to="respondent",
                    )
                )
    return out[: ctx.max_items]


def _timeline(ctx: _Context) -> list[TimelineItem]:
    claim = ctx.claim
    opening = next((e for e in ctx.data.entries if e.entry_type == "opening"), None)
    opening_cite = [_cite_entry(opening.id)] if opening else []
    items = [
        TimelineItem(
            claim.incident_date.isoformat(),
            "incident",
            "The incident, as the claimant dates it",
            opening_cite,
            "incident",
        )
    ]
    for event in claim.timeline or []:
        at = str(event.get("at") or "")
        if at:
            # The claimant's own words (data): the text is shown as written, never re-worded.
            items.append(
                TimelineItem(
                    at, "story", ctx.quote(str(event.get("event")), 200), opening_cite, "story"
                )
            )
    for e in ctx.data.entries:
        who = "The claimant" if e.role == "claimant" else ctx.respondent_noun().capitalize()
        word = _ENTRY_WORDS.get(e.entry_type, e.entry_type.replace("_", " "))
        params: dict[str, Any] = {"role": e.role, "entry_type": e.entry_type}
        if e.role == "respondent":
            params["respondent"] = ctx.respondent_code()
        items.append(
            TimelineItem(
                _when(e.created_at) or "",
                "entry",
                f"{who} {word}",
                [_cite_entry(e.id)],
                "entry",
                params,
            )
        )
    for ev in ctx.data.evidence:
        for d in sorted(ctx.dates.get(ev.id, []))[:_MAX_FILES_DATES]:
            items.append(
                TimelineItem(
                    d.isoformat(),
                    "evidence_date",
                    f"A date read in file {ctx.numbers[ev.id]}",
                    [_cite_file(ev.id)],
                    "evidence_date",
                    {"file": ctx.numbers[ev.id]},
                )
            )
    milestones = (
        (
            claim.more_evidence_requested_at,
            "more_evidence_requested",
            "A moderator asked for more evidence",
        ),
        (
            claim.unverified_published_at,
            "published_unverified",
            "Published as Non vérifié (every required check passed)",
        ),
        (claim.fast_tracked_at, "fast_tracked", "Published as Revue finale (AI fast-track)"),
        (claim.reviewed_at, "reviewed", "Reviewed by a moderator"),
        (claim.resolved_at, "closed", "Closed"),
    )
    for at, code, text in milestones:
        if at is not None:
            items.append(TimelineItem(_when(at) or "", "milestone", text, [], code))
    if claim.response_deadline is not None and claim.status == "awaiting_response":
        items.append(
            TimelineItem(
                _when(claim.response_deadline) or "",
                "deadline",
                "Deadline for an answer",
                [],
                "deadline",
                {"respondent": ctx.respondent_code()},
            )
        )
    return sorted((i for i in items if i.at), key=lambda i: i.at)


def _summary(ctx: _Context, claimant: SideSays, respondent: SideSays | None) -> str:
    claim = ctx.claim
    what = f"“{ctx.ctype.description}”" if ctx.ctype else "a problem (type not set yet)"
    facts = [f"incident on {claim.incident_date.isoformat()}"]
    if claim.amount is not None:
        facts.append(_money(claim.amount, claim.currency))
    if claim.platform_code:
        facts.append(claim.platform_code)
    mine = [ev for ev in ctx.data.evidence if ctx.side_of.get(ev.entry_id) == "claimant"]
    parts = [
        f"A {ctx.reporter_noun()} reports {what} about the reported {ctx.what} "
        f"({ctx.data.target_display}): {', '.join(facts)}, {_plural(len(mine), 'file')}."
    ]
    if respondent is not None:
        theirs = len(ctx.data.evidence) - len(mine)
        answers = len(respondent.entry_ids)
        parts.append(
            f"{ctx.respondent_noun().capitalize()} answered {_plural(answers, 'time')} with "
            f"{_plural(theirs, 'file')}."
        )
    elif claim.status == "submitted":
        parts.append(f"{ctx.respondent_noun().capitalize()} can't answer before it is published.")
    else:
        parts.append(f"No answer from {ctx.respondent_noun()} yet.")
    if ctx.data.hidden:
        parts.append(f"{_plural(ctx.data.hidden, 'entry')} hidden by moderation.")
    if ctx.checks:
        ran = list(ctx.checks.values())
        ok = sum(1 for c in ran if c.get("passed") is True)
        failed = sum(1 for c in ran if c.get("passed") is False)
        unknown = len(ran) - ok - failed
        parts.append(
            f"Automatic checks: {ok} passed, {failed} not passed, {unknown} could not run."
        )
    else:
        parts.append("The automatic checks have not run yet.")
    return " ".join(parts)


def _summary_params(ctx: _Context, respondent: SideSays | None) -> dict[str, Any]:
    """The values of the rules' summary (code case_summary), for the screen's own wording.
    answer: answered | not_published (the other side can't answer yet) | none."""
    claim = ctx.claim
    mine = [ev for ev in ctx.data.evidence if ctx.side_of.get(ev.entry_id) == "claimant"]
    answer = (
        "answered"
        if respondent is not None
        else "not_published"
        if claim.status == "submitted"
        else "none"
    )
    ran = list(ctx.checks.values())
    passed = sum(1 for c in ran if c.get("passed") is True)
    failed = sum(1 for c in ran if c.get("passed") is False)
    return {
        "reporter": ctx.reporter_noun(),  # buyer | store
        "type": ctx.ctype.code if ctx.ctype else None,
        "target": ctx.data.target_type,
        "target_display": ctx.data.target_display,
        "incident_date": claim.incident_date.isoformat(),
        "amount": _money(claim.amount, claim.currency) if claim.amount is not None else None,
        "platform": claim.platform_code,
        "files": len(mine),
        "respondent": ctx.respondent_code(),
        "answer": answer,
        "answers": len(respondent.entry_ids) if respondent is not None else 0,
        "respondent_files": len(ctx.data.evidence) - len(mine),
        "hidden": ctx.data.hidden,
        "checks_run": bool(ran),
        "checks_passed": passed,
        "checks_failed": failed,
        "checks_open": len(ran) - passed - failed,
    }


async def build_rules(
    session: AsyncSession, data: BriefInput, ctx: _Context | None = None
) -> ReasoningBrief:
    """The deterministic brief (no provider)."""
    ctx = ctx or await _context(session, data)
    claim = data.claim
    files = [_evidence_facts(ctx, ev) for ev in data.evidence]
    claimant = await _side(session, ctx, "claimant")
    assert claimant is not None
    respondent = await _side(session, ctx, "respondent")
    stored = claim.ai_checks or {}
    return ReasoningBrief(
        claim_id=claim.id,
        version=BRIEF_VERSION,
        engine="rules",
        model=RULES_MODEL,
        generated_at=datetime.now(UTC).isoformat(timespec="seconds"),
        summary=_summary(ctx, claimant, respondent),
        summary_by="rules",
        claimant=claimant,
        respondent=respondent,
        evidence=files,
        checks=_checks(ctx),
        checks_evaluated_at=stored.get("evaluated_at"),
        differences=_differences(ctx),
        timeline=_timeline(ctx),
        missing=_missing(ctx, files),
        questions=_questions(ctx, files),
        verification=None,
        external_outdated=False,
        refreshed_at=None,
        summary_code="case_summary",
        summary_params=_summary_params(ctx, respondent),
    )


# ============================================================================== the teacher

BRIEF_SCHEMA = {
    "type": "object",
    "required": ["summary"],
    "properties": {
        "summary": {"type": "string"},
        "claimant_says": {"type": "string"},
        "claimant_cites": {"type": "array", "items": {"type": "string"}},
        "respondent_says": {"type": "string"},
        "respondent_cites": {"type": "array", "items": {"type": "string"}},
        "evidence": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "evidence_id": {"type": "string"},
                    "shows": {"type": "array", "items": {"type": "string"}},
                    "does_not_show": {"type": "array", "items": {"type": "string"}},
                },
            },
        },
        "differences": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "cites": {"type": "array", "items": {"type": "string"}},
                },
            },
        },
        "missing": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "cites": {"type": "array", "items": {"type": "string"}},
                },
            },
        },
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "to": {"type": "string", "enum": ["claimant", "respondent"]},
                    "text": {"type": "string"},
                    "cites": {"type": "array", "items": {"type": "string"}},
                },
            },
        },
    },
}

prompts.register(
    prompts.Prompt(
        name=TASK,
        version="v1",
        system="""Prepare a reasoning brief for a moderator who reviews a claim, using only the \
data blocks: the claim, the thread entries of both sides, what was read from each evidence file \
and the automatic checks already run (facts computed by code).
- "summary": 2-4 neutral sentences: who reports what, what the other side answers (if it did), \
what the files show.
- "claimant_says" / "respondent_says": what each side states, 1-3 neutral sentences, with \
"claimant_cites" / "respondent_cites": the ids of that side's entries. Leave respondent_says empty \
when the other side did not write.
- "evidence": for each evidence id, "shows": facts the file shows (an amount, a date, a store \
name, what the exchange is about) and "does_not_show": what it does not show that the claim \
relies on. Only facts present in that file's data block.
- "differences": facts that do not match between the claim, the two sides and the files.
- "missing": information or files missing to understand the case.
- "questions": neutral questions the moderator may ask, with "to" ("claimant" or "respondent").
Every item of differences, missing and questions has "text" and "cites". A citation is an id \
written "entry:<id>" or "evidence:<id>", only ids given in the data; an item without a valid \
citation is dropped, and so is an item whose amounts or dates are not in what it cites. Never \
say who is right, never judge a file as fake or forged (describe what is visible, signs only), \
never recommend a decision, never label anyone. Phone numbers are hidden as [phone]: never \
write a number. Write in English.""",
        user="""Claim:
$claim

Thread entries (oldest first):
$entries

Evidence files:
$evidence

Automatic checks (computed by code):
$checks

Already found missing by the rules (may be empty):
$missing""",
        schema=BRIEF_SCHEMA,
        max_tokens=1800,
    )
)


async def _prompt_values(session: AsyncSession, ctx: _Context, rules: ReasoningBrief) -> dict:
    claim = ctx.claim
    chars = int(await get_setting(session, "ai_claim_brief_evidence_chars"))
    claim_text = "\n".join(
        line
        for line in [
            f"reported by: {ctx.reporter_noun()}; about: {ctx.respondent_noun()} "
            f"(reported {ctx.what}: {ctx.data.target_display})",
            f"type: {ctx.ctype.code} ({ctx.ctype.description})" if ctx.ctype else "type: not set",
            f"incident date: {claim.incident_date.isoformat()}; amount: "
            + (_money(claim.amount, claim.currency) if claim.amount is not None else "not given")
            + f"; platform: {claim.platform_code or '-'}",
            f"delivery company: {ctx.carrier.name}" if ctx.carrier else "",
            f"status: {claim.status}",
            "title: " + prompts.data_block("title", mask_phones(claim.title)),
            "storyline: "
            + prompts.data_block(
                "storyline",
                mask_phones("\n".join(f"{e.get('at')}: {e.get('event')}" for e in claim.timeline)),
            )
            if claim.timeline
            else "",
        ]
        if line
    )
    entries = "\n\n".join(
        f"[entry:{e.id}] {e.role} {e.entry_type} on {_day(e.created_at)}; files: "
        + (", ".join(f"evidence:{ev.id}" for ev in ctx.data.files.get(e.id, [])) or "none")
        + "\n"
        + prompts.data_block(f"entry:{e.id}", mask_phones(e.text))
        for e in ctx.data.entries
    )
    lines = []
    for f in rules.evidence:
        ev_id = uuid.UUID(f.evidence_id)
        facts = [
            f"amounts: {', '.join(_amount(a) for a in ctx.amounts.get(ev_id, [])) or 'none'}",
            f"dates: {', '.join(d.isoformat() for d in ctx.dates.get(ev_id, [])) or 'none'}",
            f"handles: {', '.join(handles_in_text(ctx.texts.get(ev_id, ''))) or 'none'}",
            f"phone numbers: {len(phones_in_text(ctx.texts.get(ev_id, '')))} (hidden)",
        ]
        head = (
            f"[evidence:{f.evidence_id}] file {f.number}, from the {f.side}, kind: {f.kind} "
            f"({f.kind_label}), {f.media}, {f.status}; " + "; ".join(facts)
        )
        if f.description:
            head += "\n" + prompts.data_block(f"description:{f.evidence_id}", f.description)
        text = mask_phones(_clip(ctx.texts.get(ev_id, ""), chars))
        lines.append(
            head
            + ("\n" + prompts.data_block(f"evidence_text:{f.evidence_id}", text) if text else "")
        )
    state = {True: "passed", False: "not passed", None: "could not run"}
    checks = "\n".join(
        f"- {c.code}: {state[c.passed]} ({c.detail}); files: "
        + (", ".join(_cite_file(i) for i in c.evidence_ids) or "none")
        for c in rules.checks
    )
    return {
        "claim": claim_text,
        "entries": entries or "(none)",
        "evidence": "\n\n".join(lines) or "(none)",
        "checks": prompts.data_block("checks", mask_phones(checks)) if checks else "(none)",
        "missing": "\n".join(f"- {m.text}" for m in rules.missing) or "(none)",
    }


# ===================================================================== the verification pass


@dataclass
class _Verifier:
    ctx: _Context
    label_words: list[str]
    blocked: list[str]
    kept: int = 0
    dropped: int = 0
    reasons: dict[str, int] = field(default_factory=dict)

    def drop(self, reason: str) -> None:
        self.dropped += 1
        self.reasons[reason] = self.reasons.get(reason, 0) + 1

    def allowed(self) -> set[str]:
        return {_cite_entry(e.id) for e in self.ctx.data.entries} | {
            _cite_file(ev.id) for ev in self.ctx.data.evidence
        }

    def cites(self, raw: Any) -> list[str]:
        allowed = self.allowed()
        out = []
        for c in raw if isinstance(raw, list) else []:
            cite = str(c).strip().strip("[]").lower()
            if cite in allowed and cite not in out:
                out.append(cite)
        return out

    def text(self, raw: Any, limit: int) -> str | None:
        """The item's text when it may be shown: no phone number, no label word, no verdict."""
        text = _clip(str(raw or ""), limit)
        if not text:
            return None
        if phone_spans(text) or phones_in_text(text):
            self.drop("phone_number")
            return None
        if find_label_words([text], self.label_words):
            self.drop("label_word")
            return None
        if _blocked_words(text, self.blocked):
            self.drop("verdict_word")
            return None
        return text

    def facts_of(
        self, cites: list[str], with_claim: bool
    ) -> tuple[list[Decimal], set[date], set[str]]:
        """The amounts, dates and handles the cited sources hold (with_claim: + the claim's own
        amount, incident date and storyline dates)."""
        ctx, claim = self.ctx, self.ctx.claim
        year = claim.incident_date.year
        amounts: list[Decimal] = []
        dates: set[date] = set()
        handles: set[str] = set()
        if with_claim:
            amounts += [claim.amount] if claim.amount is not None else []
            dates.add(claim.incident_date)
            for event in claim.timeline or []:
                with contextlib.suppress(ValueError):
                    dates.add(datetime.fromisoformat(str(event.get("at"))).date())
        entries = {_cite_entry(e.id): e for e in ctx.data.entries}
        files = {_cite_file(ev.id): ev for ev in ctx.data.evidence}
        for cite in cites:
            if cite in entries:
                e = entries[cite]
                amounts += [a.value for a in amounts_in_text(e.text)]
                dates |= set(dates_in_text(e.text, default_year=year))
                dates.add(e.created_at.astimezone(TUNIS).date())
                handles |= {fold(h) for h in handles_in_text(e.text)}
            elif cite in files:
                ev = files[cite]
                amounts += [a.value for a in ctx.amounts.get(ev.id, [])]
                dates |= set(ctx.dates.get(ev.id, []))
                handles |= {fold(h) for h in handles_in_text(ctx.texts.get(ev.id, ""))}
        return amounts, dates, handles

    def supported(self, text: str, cites: list[str], with_claim: bool = True) -> bool:
        """Every amount, date and @handle the item states is in what it cites (with_claim: or in
        the claim's own fields; never for what one file shows)."""
        amounts, dates, handles = self.facts_of(cites, with_claim)
        year = self.ctx.claim.incident_date.year
        for a in amounts_in_text(text):
            if not any(abs(a.value - v) <= Decimal("0.001") for v in amounts):
                self.drop("amount_not_in_sources")
                return False
        for d in dates_in_text(text, default_year=year):
            if d not in dates:
                self.drop("date_not_in_sources")
                return False
        for h in handles_in_text(text):
            if fold(h) not in handles:
                self.drop("handle_not_in_sources")
                return False
        return True

    def item(self, raw: Any, limit: int = 400, *, need_cites: bool = True) -> dict | None:
        if not isinstance(raw, dict):
            self.drop("not_an_item")
            return None
        cites = self.cites(raw.get("cites"))
        if need_cites and not cites:
            self.drop("no_valid_citation")
            return None
        text = self.text(raw.get("text"), limit)
        if text is None or not self.supported(text, cites):
            return None
        self.kept += 1
        return {"text": text, "cites": cites}


async def verify(session: AsyncSession, ctx: _Context, answer: dict) -> tuple[dict, dict]:
    """The teacher's answer checked against the evidence: (the parts kept, the verification)."""
    v = _Verifier(
        ctx,
        ctx.label_words,
        [str(w) for w in await get_setting(session, "ai_claim_brief_blocked_words")],
    )
    max_items = ctx.max_items
    every = sorted(v.allowed())
    parts: dict[str, Any] = {"summary": None, "claimant": None, "respondent": None}
    summary = v.text(answer.get("summary"), 1200)
    if summary is not None and v.supported(summary, every):
        parts["summary"] = summary
        v.kept += 1
    for role in SIDES:
        said = answer.get(f"{role}_says")
        if not isinstance(said, str) or not said.strip():
            continue
        own = {_cite_entry(e.id) for e in ctx.data.entries if e.role == role} | {
            _cite_file(ev.id) for ev in ctx.data.evidence if ctx.side_of.get(ev.entry_id) == role
        }
        cites = [c for c in v.cites(answer.get(f"{role}_cites")) if c in own]
        if not cites:
            v.drop("no_valid_citation")
            continue
        text = v.text(said, 600)
        if text is not None and v.supported(text, cites):
            parts[role] = {"text": text, "cites": cites}
            v.kept += 1
    files: dict[str, dict[str, list[str]]] = {}
    known = {str(ev.id): ev for ev in ctx.data.evidence}
    for raw in _list(answer.get("evidence")):
        if not isinstance(raw, dict):
            continue
        ev_id = str(raw.get("evidence_id") or "").strip().strip("[]").lower()
        ev_id = ev_id.removeprefix("evidence:")
        if ev_id not in known:
            v.drop("unknown_evidence")
            continue
        cite = [_cite_file(ev_id)]
        out = files.setdefault(ev_id, {"shows": [], "does_not_show": []})
        for key in ("shows", "does_not_show"):
            for line in _list(raw.get(key))[:max_items]:
                text = v.text(line, 300)
                # What a file shows: only facts read in that file (not the claim's own amount).
                if text is not None and v.supported(text, cite, with_claim=key != "shows"):
                    out[key].append(text)
                    v.kept += 1
    parts["evidence"] = {k: f for k, f in files.items() if f["shows"] or f["does_not_show"]}
    for key in ("differences", "missing"):
        parts[key] = [x for x in (v.item(raw) for raw in _list(answer.get(key))[:max_items]) if x]
    questions = []
    for raw in _list(answer.get("questions"))[:max_items]:
        to = raw.get("to") if isinstance(raw, dict) else None
        if to not in SIDES:
            v.drop("unknown_recipient")
            continue
        item = v.item(raw, 300)
        if item is not None:
            questions.append({**item, "to": to})
    parts["questions"] = questions
    return parts, {"kept": v.kept, "dropped": v.dropped, "reasons": v.reasons}


# ================================================================================ merge, store


def _has_parts(parts: dict | None) -> bool:
    if not parts:
        return False
    return any(
        parts.get(k) for k in ("summary", "claimant", "respondent", "evidence", "differences")
    ) or any(parts.get(k) for k in ("missing", "questions"))


def _add(items: list, new: list, limit: int) -> None:
    seen = {i.text.casefold() for i in items}
    for item in new:
        if len(items) >= limit:
            return
        if item.text.casefold() not in seen:
            items.append(item)
            seen.add(item.text.casefold())


def merge(
    brief: ReasoningBrief, stored: dict | None, data: BriefInput, max_items: int = 8
) -> ReasoningBrief:
    """The teacher's verified parts (claim.ai_checks["brief"]) merged into the rules brief, when
    they were made from the same entries and files; otherwise the rules brief, marked outdated."""
    if not isinstance(stored, dict):
        return brief
    brief.refreshed_at = stored.get("at")
    parts = stored.get("teacher")
    current = stored.get("version") == BRIEF_VERSION and stored.get("based_on") == data.based_on()
    if current:
        brief.verification = stored.get("verification")
    if not _has_parts(parts):
        return brief
    if not current:
        brief.external_outdated = True
        return brief
    assert parts is not None
    brief.engine = "teacher"
    brief.model = str(stored.get("model") or "external")
    if parts.get("summary"):
        brief.summary, brief.summary_by = parts["summary"], "ai"
    for side in (brief.claimant, brief.respondent):
        said = parts.get(side.role) if side is not None else None
        if side is not None and isinstance(said, dict) and said.get("text"):
            side.summary, side.summary_by = said["text"], "ai"
            side.facts.insert(0, Item(said["text"], list(said.get("cites") or []), "said", by="ai"))
    by_id = {f.evidence_id: f for f in brief.evidence}
    for ev_id, notes in (parts.get("evidence") or {}).items():
        f = by_id.get(ev_id)
        if f is None:
            continue
        cite = [_cite_file(ev_id)]
        _add(
            f.shows,
            [Item(t, cite, "ai_shows", by="ai") for t in notes.get("shows") or []],
            2 * max_items,
        )
        _add(
            f.does_not_show,
            [Item(t, cite, "ai_does_not_show", by="ai") for t in notes.get("does_not_show") or []],
            2 * max_items,
        )
    for key, code in (("differences", "ai_difference"), ("missing", "ai_missing")):
        _add(
            getattr(brief, key),
            [Item(x["text"], list(x["cites"]), code, by="ai") for x in parts.get(key) or []],
            2 * max_items,
        )
    _add(
        brief.questions,
        [
            Question(x["text"], list(x["cites"]), "ai_question", by="ai", to=x["to"])
            for x in parts.get("questions") or []
        ],
        2 * max_items,
    )
    return brief


async def for_case(session: AsyncSession, case: Case) -> ReasoningBrief | None:
    """The brief shown in the moderator's case view (GET /moderation/claims/{id}): the rules brief
    built now + the teacher's verified parts kept from the last run. Reads only (no provider call).
    None when the AI module is off; a failure is logged, never breaks the case view."""
    if not get_settings().ai_enabled:
        return None
    try:
        data = BriefInput.from_case(case)
        brief = await build_rules(session, data)
        max_items = int(await get_setting(session, "ai_claim_brief_max_items"))
        return merge(brief, (case.claim.ai_checks or {}).get("brief"), data, max_items)
    except Exception:
        logger.exception("brief: building the brief of claim %s failed", case.claim.id)
        return None


async def refresh(session: AsyncSession, claim: Claim) -> ReasoningBrief:
    """Build the brief and ask the teacher for its narrative parts (task claim_brief through the
    router), verify them, keep them on the claim (claim.ai_checks["brief"]). Without a provider
    (or with setting ai_claim_brief_external off) the rules brief alone. Flush, no commit."""
    data = await load_input(session, claim)
    ctx = await _context(session, data)
    brief = await build_rules(session, data, ctx)
    local_row = log_prediction(
        session,
        task=TASK,
        source="rules",
        model=RULES_MODEL,
        output={
            "missing": [m.code for m in brief.missing],
            "questions": [q.code for q in brief.questions],
            "differences": [d.code for d in brief.differences],
        },
        target_type="claim",
        target_id=claim.id,
    )
    local = Prediction(
        label="rules_brief",
        confidence=1.0,
        explanation=[m.code or "" for m in brief.missing][:8],
        model=RULES_MODEL,
        prediction_id=local_row.id,
    )
    teacher = None
    if await get_setting(session, "ai_claim_brief_external"):
        values = await _prompt_values(session, ctx, brief)

        async def ask() -> router.TeacherResult | None:
            result = await prompts.ask(
                session, TASK, target_type="claim", target_id=claim.id, **values
            )
            if result is None or not isinstance(result.data, dict):
                return None
            # A free-text brief: no label to compare with the rules (no agreement counted).
            return router.TeacherResult.from_provider(result, None)

        teacher = ask
    routed = await router.run_task(
        session,
        TASK,
        local=router.given(local),
        teacher=teacher,
        target_type="claim",
        target_id=claim.id,
    )
    parts, verification, model = None, None, RULES_MODEL
    if routed.engine == "teacher" and routed.teacher is not None:
        parts, verification = await verify(session, ctx, routed.teacher.data)
        model = routed.teacher.model
    stored = {
        "version": BRIEF_VERSION,
        "at": datetime.now(UTC).isoformat(timespec="seconds"),
        "engine": "teacher" if _has_parts(parts) else "rules",
        "model": model,
        "route": {"engine": routed.engine, "reason": routed.reason},
        "based_on": data.based_on(),
        "teacher": parts if _has_parts(parts) else None,
        "verification": verification,
    }
    claim.ai_checks = {**(claim.ai_checks or {}), "brief": stored}
    await session.flush()
    return merge(brief, stored, data, ctx.max_items)
