import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.services.ai.brief_context import (
    _amount,
    _cite_entry,
    _cite_file,
    _Context,
    _context,
    _evidence_facts,
    _money,
    _plural,
    _side,
    _when,
)
from app.services.ai.brief_types import (
    _ENTRY_WORDS,
    _MAX_FILES_DATES,
    BRIEF_VERSION,
    CHECK_NAMES,
    RULES_MODEL,
    BriefInput,
    CheckLine,
    EvidenceFacts,
    Item,
    Question,
    ReasoningBrief,
    SideSays,
    TimelineItem,
)
from app.services.ai.cites import cited_of
from app.services.claims import missing_groups

logger = logging.getLogger("app.services.ai.brief")


def _safe_params(ctx: _Context, params: Any) -> dict[str, Any]:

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
                cited=[
                    {"evidence_id": ev_id, **hit}
                    for ev_id, hit in cited_of(c.get("data")).items()
                    if c.get("passed") is True
                ],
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
        "reporter": ctx.reporter_noun(),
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
