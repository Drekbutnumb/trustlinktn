"""AI helpers for people: translation, claim helper, reply draft (store copilot), post
caption, and the moderator's claim brief. Plus the small text utilities the assistant
shares (language, normalization, label words, phone masking, data files).

Every helper works without an external provider: internal models (a2) and rules give a
complete, useful answer; an external provider (provider.py) makes it better when one is
configured. `engine` in each result says which one answered (internal|external|rules).

Rules kept here:
- The AI only sees what the current user may see (ClaimsService.detail decides).
- External providers never receive phone numbers: they are masked before sending.
- Outputs with label words ("scammer", "nassab"...) are refused and replaced by the rules
  answer; citations are checked against the ids actually given.
- The AI suggests and explains; it never decides, dismisses or judges anyone.
"""

import json
import logging
import re
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.rate_limit import hit
from app.core.tz import tunis_today
from app.models.claims import ClaimType, Evidence, EvidenceKind
from app.models.commerce import Carrier
from app.models.users import User
from app.services.ai import derja, numbers, prompts, router
from app.services.ai.provider import log_prediction
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ClaimsService, ConflictError, missing_groups
from app.services.permissions import has_verified_store, is_staff
from app.services.redaction import EvidenceViewer
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

DATA_DIR = Path(__file__).resolve().parent / "data"
LANGUAGES = ("ar", "fr", "en")
# How to ask the external model to write (keys: answer languages + Arabizi Derja).
LANGUAGE_NAMES = {
    "ar": "Arabic (simple Modern Standard Arabic)",
    "fr": "French",
    "en": "English",
    "derja": "Tunisian Derja written in Latin letters (Arabizi), like the user",
}


class NotAPartyError(ForbiddenError):
    code = "not_a_party"


class StaffOnlyError(ForbiddenError):
    code = "staff_only"


class StoreRequiredError(ForbiddenError):
    code = "verified_store_required"


# =============================================================================== utilities


@lru_cache
def load_data(name: str) -> dict[str, Any]:
    """A JSON file of app/services/ai/data (loaded once per process)."""
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


_ARABIC = re.compile(r"[؀-ۿ]")
_LETTER = re.compile(r"[^\W\d_]", re.UNICODE)
_WORD = re.compile(r"[\w']+", re.UNICODE)
_ARABIZI_TOKEN = re.compile(r"^(?=.*[a-z])(?=.*[235789])[a-z235789']+$")
_FRENCH_ACCENTS = re.compile(r"[éèêàâçùûôîïë]")
_FRENCH_WORDS = frozenset(
    re.split(
        r"\s+",
        "je j'ai mon ma mes comment pourquoi est une les des pour avec vous boutique "
        "réclamation reclamation commande colis quoi que qui dans pas sur mais c'est "
        "est-ce votre notre il elle ils nous",
    )
)
_DERJA_WORDS = frozenset(
    re.split(
        r"\s+",
        "chnowa chnoua chneya chniya kifech kifach nheb n7eb 3andi famma fama barcha "
        "ya3tik mte3 mta3 bech bch ena inti enti win 3lech aleh chbih chkoun ma3adech "
        "yesser behi bahi taw tawa 3la najem najjem nejem mouch mech nchouf 9olli "
        "9alli ch7al 9addech kadech sahbi khouya",
    )
)


def detect_language(text: str) -> str:
    """ar | derja (Arabizi) | fr | en. Cheap heuristics, good enough to pick the answer
    language; the original text is always kept."""
    letters = len(_LETTER.findall(text))
    if letters and len(_ARABIC.findall(text)) / letters > 0.3:
        return "ar"
    words = [w.lower() for w in _WORD.findall(text)]
    if any(w in _DERJA_WORDS or _ARABIZI_TOKEN.match(w) for w in words):
        return "derja"
    if _FRENCH_ACCENTS.search(text.lower()) or sum(w in _FRENCH_WORDS for w in words) >= 1:
        return "fr"
    return "en"


def answer_language(detected: str, user: User | None, fallback: str = "fr") -> str:
    """ar | fr | en for fixed texts: the message's language; Arabizi Derja -> the
    user's language setting (Tunisians read it), else French."""
    if detected in LANGUAGES:
        return detected
    return user.language if user is not None and user.language in LANGUAGES else fallback


def normalize(text: str) -> str:
    """Matching form (Derja/Arabizi/French/Arabic): the internal models' normalizer when
    available (a2), else the community filter's, else lowercase."""
    try:
        from app.services.ai.internal import normalize_derja

        return normalize_derja(text)
    except Exception:
        try:
            from app.services.community.filters import normalize as filters_normalize

            return filters_normalize(text)
        except Exception:
            return " ".join(text.lower().split())


async def label_words_in(session: AsyncSession, text: str) -> list[str]:
    """Label words (setting `label_words`) used in the text, as written."""
    if not text:
        return []
    try:
        from app.services.community.filters import check_text

        return list((await check_text(session, text)).label_words)
    except Exception:
        from app.services.moderation import find_label_words

        return find_label_words([text], list(await get_setting(session, "label_words")))


def phone_spans(text: str) -> list[tuple[int, int]]:
    """Spans of the phone numbers written in the text. Dates, times, amounts with their
    currency and ids are blanked first (numbers.py): "2026-09-28" is not a phone number."""
    shielded = numbers.blanked(text)
    try:
        from app.services.community.filters import find_phone_numbers

        return find_phone_numbers(shielded)
    except Exception:
        return [m.span() for m in re.finditer(r"(?:\+?\d[\s.-]?){8,}", shielded)]


def mask_phones(text: str | None, mask: str = "[phone]") -> str:
    """Phone numbers replaced by a mask (external providers never receive them)."""
    text = text or ""
    for start, end in sorted(phone_spans(text), reverse=True):
        text = text[:start] + mask + text[end:]
    return text


async def check_rate(
    session: AsyncSession, redis: Redis, key: str, setting: str, window: int = 3600
) -> None:
    """Per user / IP rate limit (429 rate_limited), limit from a setting."""
    await hit(redis, f"ai:{key}", int(await get_setting(session, setting)), window)


def _clip(text: str | None, limit: int) -> str:
    text = " ".join((text or "").split()) if limit <= 300 else (text or "").strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


async def _evidence_kinds(session: AsyncSession) -> dict[str, str]:
    return dict((await session.execute(select(EvidenceKind.code, EvidenceKind.description))).all())


def _fields_text(fields: dict | None) -> str:
    if not fields:
        return ""
    flat = {k: v for k, v in fields.items() if isinstance(v, str | int | float) and v != ""}
    return "; ".join(f"{k}: {v}" for k, v in list(flat.items())[:12])


def _software(ev: Evidence) -> str | None:
    """EXIF "Software" of an image (evidence processing keeps it under exif.exif)."""
    meta = ev.exif if isinstance(ev.exif, dict) else {}
    tags = meta.get("exif") if isinstance(meta.get("exif"), dict) else {}
    value = str(tags.get("Software") or "").strip()
    return value[:60] or None


def _evidence_line(
    ev: Evidence, kinds: dict[str, str], chars: int, where: str, with_text: bool = True
) -> str:
    """One evidence description for a prompt: id + kind + (masked) OCR text as data."""
    parts = [f"[evidence:{ev.id}] kind: {ev.kind_code} ({kinds.get(ev.kind_code, '')}); {where}"]
    if ev.duplicate_of_id:
        parts.append("note: the same file was also uploaded by another account")
    software = _software(ev)
    if software:
        parts.append(f"metadata: saved by {software}")
    if with_text:
        text = mask_phones(_clip(ev.ocr_text, chars)) if ev.ocr_text else ""
        fields = mask_phones(_fields_text(ev.extracted_fields))
        if text or fields:
            parts.append(prompts.data_block(f"evidence_text:{ev.id}", "\n".join([fields, text])))
        else:
            parts.append("(no text read from this file)")
    return "\n".join(parts)


_CITE = re.compile(r"\[(evidence|entry):([0-9a-fA-F-]{36})\]")


def _strip_unknown_citations(text: str, allowed: set[str]) -> tuple[str, list[str]]:
    """Removes [evidence:<id>] / [entry:<id>] citations of ids that weren't given;
    returns the text and the kept ids (in order, once)."""
    kept: list[str] = []

    def keep(m: re.Match) -> str:
        ident = m.group(2).lower()
        if ident in allowed:
            if ident not in kept:
                kept.append(ident)
            return m.group(0)
        return ""

    return _CITE.sub(keep, text), kept


# ============================================================================= translate


@dataclass
class Translation:
    translated: str | None  # None = no provider available
    target: str
    source_language: str | None
    engine: str  # external | none
    cached: bool = False
    reason: str | None = None  # "unavailable" when translated is None
    note: str | None = None  # "simple_reading": the internal engine's plain reading, no translation
    terms: list[tuple[str, str]] = field(default_factory=list)  # (word, meaning) the reading kept


SIMPLE_READING = "simple_reading"


async def simple_reading(session: AsyncSession, text: str, target: str) -> Translation | None:
    """Without an AI provider (F7): the Derja / Arabizi normaliser's plain reading of a message in
    Arabic script or Arabizi (spellings unified, glossary words in their canonical form) with what
    the glossary says the words mean. Not a translation: `note` says so. A French or English text
    has nothing for a word list to read: None."""
    detected = detect_language(text)
    if detected not in ("ar", "derja"):
        return None
    glossary = await derja.refresh_glossary(session)
    reading = derja.normalize_derja(mask_phones(text), glossary)
    if not reading:
        return None
    known = set(glossary.phrases.values())
    words = [w for w in dict.fromkeys(reading.split()) if w in known]
    meaning = await derja.meanings(session, words)
    return Translation(
        reading,
        target,
        detected,
        "internal",
        note=SIMPLE_READING,
        terms=[(w, meaning[w]) for w in words if w in meaning],
    )


async def translate(session: AsyncSession, redis: Redis, text: str, target: str) -> Translation:
    """Translation by an external provider (cached). Phone numbers are masked. Without a
    provider: the internal engine's simple reading of a Derja / Arabizi text (`engine "internal"`,
    `note "simple_reading"`), else translated None, reason "unavailable" (never an error)."""
    target = target if target in LANGUAGES else "en"
    names = {"ar": "Arabic", "fr": "French", "en": "English"}
    result = await prompts.ask(
        session,
        "translate",
        redis=redis,
        target_name=names[target],
        text=prompts.data_block("text", mask_phones(text)),
    )
    translated = (
        str(result.data.get("translation") or "").strip()
        if result is not None and isinstance(result.data, dict)
        else ""
    )
    if result is None or not translated:
        return await simple_reading(session, text, target) or Translation(
            None, target, None, "none", reason="unavailable"
        )
    source = result.data.get("source_language")
    return Translation(
        translated[: max(4000, len(text) * 3)],
        target,
        str(source)[:16] if source else None,
        "external",
        cached=result.cached,
    )


# ========================================================================== claim helper


@dataclass
class TypeSuggestion:
    code: str
    description: str
    confidence: float | None  # internal model probability; None when from the external AI
    explanation: list[str]  # words that pointed to this type
    source: str  # internal | external


@dataclass
class ClaimDraft:
    title: str
    text: str
    timeline: list[dict[str, Any]]  # [{"at": "2026-09-01" | None, "event": "..."}]
    type_suggestion: TypeSuggestion | None
    required_evidence: list[list[str]]  # groups: one kind from every group
    label_words_found: list[str]  # in the story: describe what happened instead


@dataclass(frozen=True)
class MissingFact:
    """What the claim still lacks, for the window: the form field it goes to and a code (the fact
    asked about, or a rule such as photo_required): never free text, the page words it (CLM-4)."""

    field: str  # story | incident_date | amount | platform | carrier | evidence
    code: str


@dataclass
class ClaimHelp:
    questions: list[str]
    draft: ClaimDraft
    engine: str  # external | internal | rules
    missing: list[MissingFact] = field(default_factory=list)


@dataclass(frozen=True)
class ClaimKnown:
    """What the claim window already holds (all optional): the helper only reports what is
    really missing. evidence_kinds / photos: None = the window did not say (no evidence checks)."""

    type_code: str | None = None
    incident_date: date | None = None
    amount: Decimal | None = None
    platform: str | None = None
    carrier_code: str | None = None
    evidence_kinds: list[str] | None = None
    photos: int | None = None


_DMY = re.compile(r"\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b")
_ISO = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
# Where a sentence may end: . ! ? ؟ … (one or more) before a space or the end, or a line break.
# A dot with no space after it is inside a handle ("electro.bizerte.demo"), a link, an e-mail, a
# number ("12.5", "05.10.2026"): never an end.
_SENTENCE_END = re.compile(r"[.!?؟…]+(?=\s|$)|\n")  # the Arabic question mark too
# Words whose dot is not a sentence end ("M. Ali", "réf. 123", "Av. Habib Bourguiba").
_ABBREVIATIONS = frozenset(
    {"m", "mm", "mme", "mlle", "mr", "dr", "pr", "st", "ste", "av", "bd", "réf", "ref", "tél"}
    | {"tel", "no", "n°", "num", "ex", "cf", "env", "approx"}
)
# Clauses of a sentence (for a title when the sentence has a label word).
_CLAUSE_END = re.compile(r"[,;:،؛]\s+")  # the Arabic comma and semicolon too


def _abbreviation_before(text: str, dot: int) -> bool:
    """The dot at `dot` closes an abbreviation or an initial ("M.", "A.")."""
    word = re.search(r"[\w°]+$", text[:dot])
    if not word:
        return False
    w = word.group()
    return w.casefold() in _ABBREVIATIONS or (len(w) == 1 and w.isalpha() and w.isupper())


def sentences(text: str) -> list[str]:
    """The sentences of a story, each on one line with its end mark. A sentence ends at a
    line break or at . ! ? followed by a space or the end, never at a dot inside a handle, a
    link, an e-mail, a number or after an abbreviation."""
    out, start = [], 0
    for m in _SENTENCE_END.finditer(text):
        if m.group() == "." and _abbreviation_before(text, m.start()):
            continue
        out.append(text[start : m.end()])
        start = m.end()
    out.append(text[start:])
    return [s for s in (" ".join(part.split()) for part in out) if s]


def _date_in(sentence: str, today: date) -> str | None:
    m = _ISO.search(sentence)
    try:
        if m:
            return date(int(m[1]), int(m[2]), int(m[3])).isoformat()
        m = _DMY.search(sentence)
        if m:
            year = int(m[3]) if m[3] else today.year
            year = year + 2000 if year < 100 else year
            return date(year, int(m[2]), int(m[1])).isoformat()
    except ValueError:
        return None
    return None


def rules_timeline(story: str, today: date | None = None) -> list[dict[str, Any]]:
    """Sentences of the story that carry a date, as dated events (oldest first)."""
    today = today or tunis_today()
    events = []
    for event in sentences(story):
        at = _date_in(event, today)
        if at:
            events.append({"at": at, "event": _clip(event, 300)})
    return sorted(events, key=lambda e: e["at"])[:30]


def rules_questions(story: str, type_code: str | None, direction: str, lang: str) -> list[str]:
    """Questions about the facts a claim of this type usually needs and the story lacks."""
    data = load_data("help_claim_questions.json")
    wanted = data["by_type"].get(type_code or "") or data["by_direction"].get(direction, [])
    lowered = story.lower()
    questions = []
    for key in wanted:
        fact = data["facts"].get(key)
        if not fact:
            continue
        if any(re.search(p, lowered) for p in fact["patterns"]):
            continue
        questions.append(fact["question"].get(lang) or fact["question"]["en"])
    return questions[: int(data.get("max_questions", 5))]


def rules_missing(
    story: str,
    type_code: str | None,
    direction: str,
    known: ClaimKnown,
    *,
    required_evidence: list[list[str]] | None = None,
    min_photos: int = 1,
    today: date | None = None,
) -> list[MissingFact]:
    """The facts a claim of this type usually needs that neither the story nor the fields already
    given have, each with the field it goes to (data: help_claim_questions.json, "fields"). Works
    without any AI. Evidence facts are judged on the files only when the window sent their kinds."""
    data = load_data("help_claim_questions.json")
    wanted = data["by_type"].get(type_code or "") or data["by_direction"].get(direction, [])
    lowered = story.lower()
    given = {
        "date": known.incident_date is not None,
        "amount": known.amount is not None,
        "platform": bool(known.platform),
        "delivery_company": bool(known.carrier_code),
    }
    out: list[MissingFact] = []
    today = today or tunis_today()
    if known.incident_date is not None and known.incident_date > today:
        out.append(MissingFact("incident_date", "date_in_future"))
    for key in wanted:
        fact, spec = data["facts"].get(key), data.get("fields", {}).get(key)
        if not fact or not spec:
            continue
        if spec["field"] == "evidence":
            if known.evidence_kinds is None or set(known.evidence_kinds) & set(spec["kinds"]):
                continue
        elif given.get(key) or any(re.search(p, lowered) for p in fact["patterns"]):
            continue
        item = MissingFact(spec["field"], key)
        if item not in out:
            out.append(item)
    if known.photos is not None and known.photos < min_photos:
        out.append(MissingFact("evidence", "photo_required"))
    if required_evidence and known.evidence_kinds is not None:
        have = set(known.evidence_kinds)
        if any(not have.intersection(group) for group in required_evidence):
            out.append(MissingFact("evidence", "required_evidence"))
    return out


def _rules_title(story: str, suggestion: TypeSuggestion | None, avoid: list[str]) -> str:
    """The story's first factual sentence (no label word); in a sentence that has one, its
    first clause without any (three words at least: "Page X na9ab, khallast 35 dt..." gives
    "Khallast 35 dt..."); else the type. Sentences never end inside a handle or a link."""
    avoid = [w.casefold() for w in avoid if w.strip()]

    def factual(part: str) -> bool:
        return not any(w in part.casefold() for w in avoid)

    for sentence in sentences(story):
        if len(sentence) < 5:
            continue
        if factual(sentence):
            return _clip(sentence, 100)
        for clause in _CLAUSE_END.split(sentence):
            clause = clause.strip()
            if len(clause.split()) >= 3 and factual(clause):
                return _clip(clause[:1].upper() + clause[1:], 100)
    return _clip(suggestion.description if suggestion else story, 100)


async def _claim_types(session: AsyncSession, direction: str) -> dict[str, ClaimType]:
    fits = ("either", direction) if direction != "to_delivery" else ("to_delivery",)
    rows = await session.scalars(
        select(ClaimType).where(ClaimType.active.is_(True), ClaimType.direction.in_(fits))
    )
    return {t.code: t for t in rows}


async def claim_helper(
    session: AsyncSession,
    redis: Redis,
    user: User,
    story: str,
    direction: str = "buyer_to_seller",
    target_hint: str | None = None,
    known: ClaimKnown | None = None,
) -> ClaimHelp:
    """Turns a free story into a claim draft: title, factual text, storyline, questions
    about missing facts, type suggestion + the evidence that type needs, label words, and
    `missing` (per form field, as codes) judged against what the window already holds (`known`).
    Nothing is filed: the user edits and submits the claim form."""
    await check_rate(session, redis, f"helpers:{user.id}", "ai_helpers_per_hour")
    story = story.strip()
    detected = detect_language(story)
    lang = answer_language(detected, user)
    types = await _claim_types(session, direction)

    suggestion: TypeSuggestion | None = None
    try:
        from app.services.ai.internal import classify_claim_type

        pred = await classify_claim_type(session, story, direction=direction)
    except Exception:
        logger.exception("claim type model unavailable")
        pred = None
    if pred is not None and pred.label in types:
        suggestion = TypeSuggestion(
            pred.label,
            types[pred.label].description,
            round(float(pred.confidence), 3),
            list(pred.explanation),
            "internal",
        )
    label_words = await label_words_in(session, story)

    engine = "internal" if suggestion else "rules"
    title = _rules_title(story, suggestion, label_words)
    text = story[:2000]
    timeline = rules_timeline(story)
    questions = rules_questions(story, suggestion.code if suggestion else None, direction, lang)

    hint = mask_phones(target_hint or "").strip()
    type_list = "\n".join(f"{c}: {t.description}" for c, t in types.items())
    result = await prompts.ask(
        session,
        "claim_helper",
        redis=redis,
        direction=direction,
        types=type_list or "(none)",
        type_hint=f"{suggestion.code} ({suggestion.confidence})" if suggestion else "none",
        story=prompts.data_block("story", mask_phones(story)),
        # the user's words: a data block in the user message (prompt v2), never the system
        target_hint=prompts.data_block("target_hint", _clip(hint, 120)) if hint else "",
    )
    data = result.data if result is not None and isinstance(result.data, dict) else None
    if data is not None:
        ext_title = _clip(str(data.get("title") or ""), 120)
        ext_text = str(data.get("text") or "").strip()[:2000]
        clean = not await label_words_in(session, f"{ext_title}\n{ext_text}")
        if clean and len(ext_title) >= 5 and len(ext_text) >= 20:
            title, text = ext_title, ext_text
        ext_questions = [_clip(str(q), 200) for q in data.get("questions") or [] if str(q).strip()]
        if ext_questions:
            questions = ext_questions[:5]
        ext_timeline = []
        for item in data.get("timeline") or []:
            event = _clip(str(item.get("event") or ""), 300)
            if not event:
                continue
            at = item.get("at")
            ext_timeline.append({"at": _valid_iso(at), "event": event})
        if ext_timeline:
            timeline = ext_timeline[:30]
        engine = "external"

    # The form's type (task claim_type_prefill, low risk, router.py): the local model's
    # suggestion is used at once. Without one, the external AI's type from the draft
    # call above (no extra call) is used and becomes a silver training label. No teacher
    # re-check when the local model answered: the teacher saw the local hint (type_hint),
    # so comparing would be biased.
    ext_type = data.get("type_code") if data is not None else None
    teacher_answer = (
        router.TeacherResult.from_provider(
            result, ext_type if isinstance(ext_type, str) and ext_type in types else None
        )
        if data is not None and result is not None
        else None
    )
    routed = await router.run_task(
        session,
        "claim_type_prefill",
        local=router.given(pred if suggestion is not None else None),
        teacher=router.given(teacher_answer) if teacher_answer is not None else None,
        model="claim_type",
        text=story,
        sample=False,
    )
    if routed.engine == "teacher" and routed.label in types:
        code = str(routed.label)
        suggestion = TypeSuggestion(code, types[code].description, None, [], "external")

    # What is missing per field (rules, so it works with the AI off): the type the person picked
    # decides the facts and the evidence asked for; else the type the helper suggested.
    known = known or ClaimKnown()
    wanted_type = known.type_code if known.type_code in types else None
    if wanted_type is None and suggestion is not None:
        wanted_type = suggestion.code
    missing = rules_missing(
        story,
        wanted_type,
        direction,
        known,
        required_evidence=types[wanted_type].required_evidence if wanted_type else None,
        min_photos=int(await get_setting(session, "claim_min_photos")),
    )

    return ClaimHelp(
        questions=questions,
        draft=ClaimDraft(
            title=title,
            text=text,
            timeline=timeline,
            type_suggestion=suggestion,
            required_evidence=types[suggestion.code].required_evidence if suggestion else [],
            label_words_found=label_words,
        ),
        engine=engine,
        missing=missing,
    )


def _valid_iso(value: Any) -> str | None:
    """An ISO date ("2026-09-12") or date-time from the model, else None."""
    if not isinstance(value, str) or not value.strip():
        return None
    value = value.strip()
    try:
        if len(value) == 10:
            return date.fromisoformat(value).isoformat()
        return datetime.fromisoformat(value.replace("Z", "+00:00")).isoformat()
    except ValueError:
        return None


# ============================================================================ reply draft


@dataclass
class ReplyDraft:
    claim_id: uuid.UUID
    role: str  # claimant | respondent
    entry_type: str | None  # what the user can post now (response / rebuttal / correction)
    can_post: bool
    draft: str
    cited_evidence_ids: list[uuid.UUID]  # cited in the draft (thread files or new files)
    attach_evidence_ids: list[uuid.UUID]  # the user's new files to attach when posting
    missing: list[str]
    engine: str  # external | rules


_REPLY_TEMPLATES = {
    "respondent": {
        "en": (
            "Regarding this claim ({title}, {date}):\n"
            "[Explain what happened on your side, with dates.]\n\n"
            "What my evidence shows:\n{evidence}\n\n"
            "[What you propose: e.g. a refund, a replacement, or why the facts differ.]"
        ),
        "fr": (
            "Concernant cette réclamation ({title}, {date}) :\n"
            "[Expliquez ce qui s'est passé de votre côté, avec les dates.]\n\n"
            "Ce que montrent mes preuves :\n{evidence}\n\n"
            "[Ce que vous proposez : remboursement, remplacement, ou pourquoi les faits "
            "diffèrent.]"
        ),
        "ar": (
            "بخصوص هذه الشكوى ({title}، {date}):\n"
            "[اشرح ما حدث من جهتك مع التواريخ.]\n\n"
            "ما تُظهره أدلتي:\n{evidence}\n\n"
            "[ما تقترحه: استرجاع المبلغ، استبدال، أو لماذا تختلف الوقائع.]"
        ),
    },
    "claimant": {
        "en": (
            "Regarding the reply to my claim ({title}, {date}):\n"
            "[What you want to add or correct, with dates.]\n\n"
            "What my evidence shows:\n{evidence}"
        ),
        "fr": (
            "Concernant la réponse à ma réclamation ({title}, {date}) :\n"
            "[Ce que vous voulez ajouter ou corriger, avec les dates.]\n\n"
            "Ce que montrent mes preuves :\n{evidence}"
        ),
        "ar": (
            "بخصوص الرد على شكواي ({title}، {date}):\n"
            "[ما تريد إضافته أو تصحيحه مع التواريخ.]\n\n"
            "ما تُظهره أدلتي:\n{evidence}"
        ),
    },
}
_NO_EVIDENCE = {
    "en": "- [Attach evidence for your reply: chat, delivery status, receipt...]",
    "fr": "- [Joignez des preuves : discussion, statut de livraison, reçu...]",
    "ar": "- [أرفق أدلة لردك: محادثة، حالة التوصيل، وصل...]",
}
_EVIDENCE_LINE = {
    "en": "- {kind} [evidence:{id}]: [what it shows]",
    "fr": "- {kind} [evidence:{id}] : [ce qu'elle montre]",
    "ar": "- {kind} [evidence:{id}]: [ما يُظهره]",
}
# Evidence that usually answers a claim, per side (codes of evidence_kinds).
_REPLY_EVIDENCE = {
    "respondent": ["chat_screenshot", "tracking_screenshot", "delivery_slip", "packing_video"],
    "claimant": ["chat_screenshot", "payment_receipt", "unboxing_video", "item_photo"],
}


async def draft_reply(
    session: AsyncSession,
    redis: Redis,
    user: User,
    claim_id: uuid.UUID,
    evidence_ids: list[uuid.UUID] | None = None,
    notes: str | None = None,
) -> ReplyDraft:
    """A calm, factual reply draft for a party of the claim, citing evidence ids (the
    thread's and the user's own new files). Never admits or denies on the user's behalf:
    positions are left as [placeholders]. Nothing is posted."""
    await check_rate(session, redis, f"helpers:{user.id}", "ai_helpers_per_hour")
    detail = await ClaimsService(session, redis, get_crypto()).detail(user, claim_id)
    role = detail.viewer_role
    if role not in ("claimant", "respondent"):
        raise NotAPartyError("only the two parties of a claim can draft a reply")
    if detail.content_hidden:
        raise ConflictError(
            "the claim is not public yet: you can reply once a moderator reviewed it",
            code="claim_not_public",
        )
    if user.status != "active" and role != "respondent":
        raise ForbiddenError("account not active", code="account_inactive")
    claim = detail.claim
    lang = answer_language(detect_language(notes or claim.title), user)
    chars = int(await get_setting(session, "ai_evidence_text_chars"))
    kinds = await _evidence_kinds(session)

    own: list[Evidence] = []
    if evidence_ids:
        rows = await session.scalars(
            select(Evidence).where(Evidence.id.in_(list(dict.fromkeys(evidence_ids))[:10]))
        )
        own = [
            e
            for e in rows
            if e.uploader_user_id == user.id and e.status == "uploaded" and e.entry_id is None
        ]
    thread_evidence = [ev for e in detail.entries for ev in detail.evidence.get(e.id, [])]
    allowed = {str(e.id) for e in [*own, *thread_evidence]}

    # ---- rules draft (also the fallback)
    lines = [
        _EVIDENCE_LINE[lang].format(kind=kinds.get(e.kind_code, e.kind_code), id=e.id) for e in own
    ]
    rules_text = _REPLY_TEMPLATES[role][lang].format(
        title=claim.title,
        date=claim.incident_date.isoformat(),
        evidence="\n".join(lines) or _NO_EVIDENCE[lang],
    )
    have = {e.kind_code for e in own}
    missing = [kinds.get(k, k) for k in _REPLY_EVIDENCE[role] if k not in have and k in kinds][:3]
    draft = ReplyDraft(
        claim.id,
        role,
        detail.allowed_entry_types[0] if detail.allowed_entry_types else None,
        bool(detail.allowed_entry_types),
        rules_text,
        [e.id for e in own],
        [e.id for e in own],
        missing,
        "rules",
    )

    # ---- external draft
    claim_text = (
        f"type: {claim.claim_type_code or 'not classified'}; status: {claim.status};"
        f" incident date: {claim.incident_date.isoformat()};"
        f" amount: {claim.amount or '-'} {claim.currency};"
        f" the user is the {role} ({'who filed it' if role == 'claimant' else 'it is about'})\n"
        "title: " + prompts.data_block("title", mask_phones(claim.title))
    )
    entries = "\n\n".join(
        f"[entry:{e.id}] {e.role} {e.entry_type} on {e.created_at:%Y-%m-%d}:\n"
        + prompts.data_block(f"entry:{e.id}", mask_phones(e.text))
        for e in detail.entries
    )
    viewer = EvidenceViewer.for_role(user.id, role, claim)
    entry_status = {e.id: e.status for e in detail.entries}
    evidence = [
        _evidence_line(
            ev,
            kinds,
            chars,
            f"attached to entry:{ev.entry_id}",
            with_text=viewer.can_view(ev, entry_status.get(ev.entry_id)),
        )
        for ev in thread_evidence
    ] + [_evidence_line(ev, kinds, chars, "a new file the user will attach") for ev in own]
    result = await prompts.ask(
        session,
        "draft_reply",
        redis=redis,
        target_type="claim",
        target_id=claim.id,
        role=role,
        language=LANGUAGE_NAMES[lang],
        claim=claim_text,
        entries=entries or "(no entries visible)",
        evidence="\n\n".join(evidence) or "(none)",
        notes=prompts.data_block("notes", mask_phones(notes or "")),
    )
    data = result.data if result is not None and isinstance(result.data, dict) else None
    if data is not None:
        text, cited = _strip_unknown_citations(str(data.get("draft") or "").strip(), allowed)
        text = mask_phones(text)[:2000]
        if len(text) >= 10 and not await label_words_in(session, text):
            draft.draft = text
            draft.cited_evidence_ids = [uuid.UUID(i) for i in cited]
            ext_missing = [_clip(str(m), 200) for m in data.get("missing") or [] if str(m).strip()]
            draft.missing = ext_missing[:5] or draft.missing
            draft.engine = "external"
    return draft


# ============================================================================ post caption


@dataclass
class Caption:
    caption: str
    hashtags: list[str]
    engine: str  # external | rules


_HASHTAG = re.compile(r"[^\w]", re.UNICODE)


def _hashtags(values: list[Any]) -> list[str]:
    out: list[str] = []
    for v in values:
        tag = _HASHTAG.sub("", str(v))[:30]
        if len(tag) >= 2 and tag.lower() not in {t.lower() for t in out}:
            out.append(tag)
    return out[:5]


async def post_caption(
    session: AsyncSession,
    redis: Redis,
    user: User,
    title: str,
    notes: str | None = None,
    language: str | None = None,
) -> Caption:
    """Caption for a store post (verified stores). No phone numbers, no label words."""
    if not await has_verified_store(session, user):
        raise StoreRequiredError("only verified stores can use the post caption helper")
    await check_rate(session, redis, f"helpers:{user.id}", "ai_helpers_per_hour")
    lang = language if language in LANGUAGE_NAMES else detect_language(f"{title} {notes or ''}")
    words = [w for w in _WORD.findall(title) if len(w) >= 4 and not w.isdigit()]
    parts = [p for p in (title.strip(), (notes or "").strip()) if p]
    rules_caption = mask_phones(" — ".join(parts), mask="").strip()
    caption = Caption(_clip(rules_caption, 300), _hashtags(words), "rules")

    result = await prompts.ask(
        session,
        "post_caption",
        redis=redis,
        language=LANGUAGE_NAMES[lang],
        title=prompts.data_block("title", mask_phones(title)),
        notes=prompts.data_block("notes", mask_phones(notes or "")),
    )
    data = result.data if result is not None and isinstance(result.data, dict) else None
    if data is not None:
        text = str(data.get("caption") or "").strip()[:600]
        if text and not phone_spans(text) and not await label_words_in(session, text):
            caption = Caption(text, _hashtags(data.get("hashtags") or []), "external")
    return caption


# ================================================================ moderator claim brief


@dataclass
class BriefPoint:
    text: str
    cites: list[str]  # "entry:<id>" | "evidence:<id>"


@dataclass
class EvidenceNote:
    evidence_id: uuid.UUID
    shows: str
    does_not_show: str | None


@dataclass
class ClaimBrief:
    claim_id: uuid.UUID
    summary: str
    points: list[BriefPoint]
    evidence_notes: list[EvidenceNote]
    missing: list[str]
    engine: str  # external | rules


async def summarize_claim(
    session: AsyncSession, redis: Redis, user: User, claim_id: uuid.UUID
) -> ClaimBrief:
    """Neutral case brief for a moderator: summary, cited key facts, what each evidence
    shows / doesn't show, what is missing. Never a verdict. Staff only, not a party."""
    if not is_staff(user):
        raise StaffOnlyError("moderators only")
    detail = await ClaimsService(session, redis, get_crypto()).detail(user, claim_id)
    if detail.viewer_role != "staff":  # a moderator who is a party of this claim
        raise ForbiddenError(
            "you are a party of this claim: another moderator handles it",
            code="conflict_of_interest",
        )
    await check_rate(session, redis, f"helpers:{user.id}", "ai_helpers_per_hour")
    claim = detail.claim
    entries = [e for e in detail.entries if e.entry_type != "moderator_note"]
    kinds = await _evidence_kinds(session)
    chars = int(await get_setting(session, "ai_evidence_text_chars"))
    ctype = await session.get(ClaimType, claim.claim_type_code) if claim.claim_type_code else None
    carrier = await session.get(Carrier, claim.carrier_code) if claim.carrier_code else None
    evidence_by_entry = {e.id: detail.evidence.get(e.id, []) for e in entries}
    all_evidence = [ev for evs in evidence_by_entry.values() for ev in evs]

    brief = _rules_brief(claim, entries, evidence_by_entry, kinds, ctype)

    claim_text = "\n".join(
        [
            f"direction: {claim.direction}; reporter role: {claim.reporter_role or '-'}",
            f"type: {claim.claim_type_code or 'not classified'}"
            + (f" ({ctype.description})" if ctype else ""),
            f"status: {claim.status}; visibility: {claim.visibility}",
            f"incident date: {claim.incident_date.isoformat()}; amount: "
            f"{claim.amount or '-'} {claim.currency}; platform: {claim.platform_code or '-'}",
            f"delivery company: {carrier.name}" if carrier else "",
            "title: " + prompts.data_block("title", mask_phones(claim.title)),
            "storyline: "
            + prompts.data_block("storyline", mask_phones(json.dumps(claim.timeline or [])))
            if claim.timeline
            else "",
        ]
    )
    entries_text = "\n\n".join(
        f"[entry:{e.id}] {e.role} {e.entry_type} on {e.created_at:%Y-%m-%d}"
        + (" (hidden by moderation)" if e.status != "visible" else "")
        + ":\n"
        + prompts.data_block(f"entry:{e.id}", mask_phones(e.text))
        for e in entries
    )
    evidence_text = "\n\n".join(
        _evidence_line(ev, kinds, chars, f"attached to entry:{ev.entry_id}") for ev in all_evidence
    )
    checks = claim.ai_checks or {}
    result = await prompts.ask(
        session,
        "summarize_claim",
        redis=redis,
        target_type="claim",
        target_id=claim.id,
        claim=claim_text,
        entries=entries_text or "(none)",
        evidence=evidence_text or "(none)",
        # evidence-derived strings (amounts as written, words): data, never instructions
        checks=prompts.data_block(
            "checks", mask_phones(json.dumps(checks, ensure_ascii=False, default=str)[:3000])
        )
        if checks
        else "(none)",
    )
    data = result.data if result is not None and isinstance(result.data, dict) else None
    if data is not None:
        external = await _checked_brief(session, claim.id, data, entries, all_evidence)
        if external is not None:
            external.missing = external.missing or brief.missing
            brief = external
    audit(session, user.id, "ai.summarize_claim", "claim", claim.id, {"engine": brief.engine})
    if brief.engine == "rules":
        log_prediction(
            session,
            task="summarize_claim",
            source="rules",
            model="rules/claim_brief@v1",
            output={"summary": brief.summary, "missing": brief.missing},
            target_type="claim",
            target_id=claim.id,
        )
    return brief


def _rules_brief(claim, entries, evidence_by_entry, kinds, ctype) -> ClaimBrief:
    counts: dict[str, int] = {}
    for e in entries:
        if e.entry_type != "opening":
            counts[e.role] = counts.get(e.role, 0) + 1
    what = ctype.description if ctype else "a problem (type not classified yet)"
    amount = f", amount {claim.amount} {claim.currency}" if claim.amount is not None else ""
    reporter = claim.reporter_role or ("store" if claim.direction == "seller_to_buyer" else "buyer")
    summary = (
        f"The {reporter} reports: {what} (incident on {claim.incident_date.isoformat()}{amount}). "
        f"Status: {claim.status.replace('_', ' ')}. "
        f"Replies: claimant {counts.get('claimant', 0)}, respondent {counts.get('respondent', 0)}."
    )
    points = []
    notes = []
    for e in entries:
        evs = evidence_by_entry.get(e.id, [])
        kinds_list = ", ".join(kinds.get(ev.kind_code, ev.kind_code) for ev in evs) or "no file"
        hidden = " (hidden by moderation)" if e.status != "visible" else ""
        points.append(
            BriefPoint(
                f"{e.role.capitalize()} {e.entry_type.replace('_', ' ')} on "
                f"{e.created_at:%Y-%m-%d}{hidden} with {len(evs)} evidence file(s): {kinds_list}.",
                [f"entry:{e.id}", *(f"evidence:{ev.id}" for ev in evs)],
            )
        )
        for ev in evs:
            shows = [kinds.get(ev.kind_code, ev.kind_code)]
            if ev.ocr_text:
                shows.append("text was read from it")
            if ev.duplicate_of_id:
                shows.append("the same file was uploaded by another account")
            software = _software(ev)
            if software:
                shows.append(f"metadata mentions {software}")
            notes.append(
                EvidenceNote(
                    ev.id,
                    "; ".join(shows),
                    None if ev.processing_status == "done" else "not processed yet",
                )
            )
    missing = []
    opening = next((e for e in entries if e.entry_type == "opening"), None)
    if ctype is not None and opening is not None:
        have = {ev.kind_code for ev in evidence_by_entry.get(opening.id, [])}
        for group in missing_groups(ctype.required_evidence, have):
            missing.append("required evidence missing: one of " + ", ".join(group))
    if claim.claim_type_code is None:
        missing.append("claim type not classified yet")
    if claim.status == "awaiting_response" and not counts.get("respondent"):
        missing.append("no reply from the respondent yet")
    return ClaimBrief(claim.id, summary, points, notes, missing, "rules")


async def _checked_brief(session, claim_id, data, entries, evidence) -> ClaimBrief | None:
    """The external brief, kept only with valid citations and no label words."""
    allowed = {f"entry:{e.id}" for e in entries} | {f"evidence:{ev.id}" for ev in evidence}
    evidence_ids = {str(ev.id) for ev in evidence}
    summary = str(data.get("summary") or "").strip()
    if not summary or await label_words_in(session, summary):
        return None
    points = []
    for p in data.get("points") or []:
        text = str(p.get("text") or "").strip()
        cites = [str(c).strip().lower().strip("[]") for c in p.get("cites") or [] if str(c).strip()]
        cites = [c for c in cites if c in allowed]
        if text and cites and not await label_words_in(session, text):  # uncited = dropped
            points.append(BriefPoint(_clip(text, 500), cites))
    notes = []
    for n in data.get("evidence_notes") or []:
        ident = str(n.get("evidence_id") or "").strip().lower().replace("evidence:", "")
        shows = str(n.get("shows") or "").strip()
        if ident in evidence_ids and shows:
            not_shown = str(n.get("does_not_show") or "").strip() or None
            if not await label_words_in(session, f"{shows} {not_shown or ''}"):
                notes.append(EvidenceNote(uuid.UUID(ident), _clip(shows, 400), not_shown))
    missing = [_clip(str(m), 200) for m in data.get("missing") or [] if str(m).strip()][:8]
    return ClaimBrief(claim_id, _clip(summary, 1200), points, notes, missing, "external")
