import contextlib
import logging
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.tz import TUNIS
from app.models.claims import Claim
from app.services.ai import injection, prompts, router
from app.services.ai.brief_context import (
    _amount,
    _blocked_words,
    _cite_entry,
    _cite_file,
    _clip,
    _Context,
    _context,
    _day,
    _list,
    _money,
    _without_labels,
)
from app.services.ai.brief_rules import (
    build_rules,
)
from app.services.ai.brief_types import (
    BRIEF_VERSION,
    RULES_MODEL,
    SIDES,
    TASK,
    TIMELINE_CODES,
    BriefInput,
    Item,
    Question,
    ReasoningBrief,
    load_input,
)
from app.services.ai.helpers import mask_phones, phone_spans
from app.services.ai.internal import Prediction
from app.services.ai.provider import log_prediction
from app.services.moderation import Case, find_label_words
from app.services.ocr import (
    amounts_in_text,
    dates_in_text,
    fold,
    handles_in_text,
    phones_in_text,
)
from app.services.settings import get_setting

__all__ = [
    "BRIEF_SCHEMA",
    "TIMELINE_CODES",
    "ReasoningBrief",
    "_Verifier",
    "_add",
    "_blocked_words",
    "_has_parts",
    "_prompt_values",
    "_without_labels",
    "for_case",
    "merge",
    "refresh",
    "verify",
]

logger = logging.getLogger("app.services.ai.brief")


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
            return router.TeacherResult.from_provider(result, None)

        teacher = ask
    stored_checks = (claim.ai_checks or {}).get("checks") or []
    tainted = any(
        isinstance(c, dict) and c.get("code") == "no_instruction_text" and c.get("passed") is False
        for c in stored_checks
    ) or bool(
        injection.scan_all(
            [
                *((str(e.id), e.text) for e in data.entries),
                *((str(k), v) for k, v in ctx.texts.items()),
            ]
        )
    )
    routed = await router.run_task(
        session,
        TASK,
        local=router.given(local),
        teacher=teacher,
        target_type="claim",
        target_id=claim.id,
        tainted=tainted,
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
