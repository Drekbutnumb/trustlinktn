import contextlib
import logging
import re
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.claims import Claim, ClaimType, Evidence, EvidenceKind
from app.models.commerce import Carrier
from app.services.ai.brief_types import (
    _ENTRY_WORDS,
    _QUOTE,
    _SIGN_TEXTS,
    _WHAT,
    REMOVED,
    BriefInput,
    EvidenceFacts,
    Item,
    SideSays,
)
from app.services.ai.cites import cited_of
from app.services.ai.helpers import detect_language, mask_phones, simple_reading
from app.services.forensics import signs_of
from app.services.ocr import (
    amounts_in_text,
    dates_in_text,
    handles_in_text,
    links_in_text,
    phones_in_text,
    reading_amounts,
    reading_text,
)
from app.services.settings import get_setting

logger = logging.getLogger("app.services.ai.brief")


def _cite_entry(entry_id: Any) -> str:
    return f"entry:{entry_id}"


def _cite_file(evidence_id: Any) -> str:
    return f"evidence:{evidence_id}"


def _when(at: datetime | None) -> str | None:
    return at.astimezone(TUNIS).isoformat(timespec="minutes") if at is not None else None


def _day(at: datetime) -> str:
    return at.astimezone(TUNIS).date().isoformat()


def _money(value: Decimal, currency: str | None) -> str:
    number = f"{int(value)}" if value == value.to_integral_value() else f"{value:.3f}"
    return f"{number} {currency}" if currency else number


def _amount(a) -> str:
    return _money(a.value, a.currency)


def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def _without_labels(text: str, words: list[str]) -> str:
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
    data: BriefInput
    ctype: ClaimType | None
    kinds: dict[str, str]
    carrier: Carrier | None
    label_words: list[str]
    tolerance_pct: Decimal
    window_days: int
    max_items: int
    text_kinds: frozenset[str]
    checks: dict[str, dict]
    numbers: dict[uuid.UUID, int]
    side_of: dict[uuid.UUID, str]
    texts: dict[uuid.UUID, str] = field(default_factory=dict)
    amounts: dict[uuid.UUID, list] = field(default_factory=dict)
    dates: dict[uuid.UUID, list[date]] = field(default_factory=dict)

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

    def words_of(self, code: str, evidence_id: Any) -> dict[str, list[str]]:
        c = self.checks.get(code) or {}
        if c.get("passed") is not True:
            return {}
        hit = cited_of(c.get("data")).get(str(evidence_id))
        return {str(evidence_id): hit["words"]} if hit else {}

    def quote(self, text: str | None, limit: int = _QUOTE) -> str:
        return _clip(_without_labels(mask_phones(text or "", "[phone]"), self.label_words), limit)

    def matches_claim_amount(self, amount) -> bool:
        claim = self.claim
        if claim.amount is None or amount.currency not in (None, claim.currency):
            return False
        return abs(amount.value - claim.amount) <= abs(claim.amount) * self.tolerance_pct / 100

    def respondent_code(self) -> str:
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
        shows.append(
            Item(
                f"The reported {ctx.what} appears in it",
                cite,
                "target_seen",
                about,
                words=ctx.words_of("target_in_evidence", ev.id),
            )
        )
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
                        words=ctx.words_of("amount_in_evidence", ev.id),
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
                words=ctx.words_of("dates_consistent", ev.id),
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
        params: dict[str, Any] = {"how": how}
        if how_code := (reuse.get("how_code") or {}).get(str(ev.id)):
            params["how_code"] = str(how_code)
        notes.append(Item(f"Used in another reporter's claim ({how})", cite, "reused", params))
    edits = (ctx.check("no_edit_signs") or {}).get("data") or {}
    signs = edits.get("signs") or {}
    if str(ev.id) in signs:
        sign = str(signs[str(ev.id)])
        params = {"sign": sign}
        if sign_code := (edits.get("sign_codes") or {}).get(str(ev.id)):
            params["sign_code"] = str(sign_code)
        if software := (edits.get("software") or {}).get(str(ev.id)):
            params["software"] = ctx.quote(str(software), 40)
        notes.append(Item(f"Edit sign: {sign}", cite, "edit_sign", params))
    for sign in signs_of(ev.extracted_fields):
        sign_params = {k: v for k, v in (sign.get("params") or {}).items() if v is not None}
        text = _SIGN_TEXTS[sign["code"]]
        with contextlib.suppress(KeyError, IndexError, ValueError):
            text = text.format(**sign_params)
        notes.append(
            Item(
                f"Sign inside the picture: {text} (a sign, never a proof)",
                cite,
                "picture_sign",
                {"sign_code": sign["code"], **sign_params},
                words={str(ev.id): [str(w) for w in sign.get("words") or []]}
                if sign.get("words")
                else {},
            )
        )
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
        except Exception:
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
            "reporter": ctx.reporter_noun(),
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
