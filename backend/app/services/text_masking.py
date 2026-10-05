"""Masking a text before it is public (public disputes, build map PUB-3).

Rules only, deterministic (same text and rules in, same masked text out):
- phone numbers: the community filters' finder (spaced / dotted groups, +216, Arabic-Indic
  digits, other countries' numbers; dates and price lists are not numbers);
- e-mail addresses;
- street addresses: from a word that starts one (setting `public_mask_address_words`:
  rue, avenue, cité, نهج...) with the house number before it, to the end of the clause
  (punctuation, a line break, at most `public_mask_address_max_chars`);
- names: the names given (the parties' full names, their parts and their nicknames, and
  the person names an AI provider labelled), as whole words.
Store and company names (`keep`) are never masked: a name match inside one is dropped.
Each masked span becomes MASK ("•••") with its kind, so the page shows "masqué".

Label words ("arnaqueur", "نصاب"..., setting `label_words`) never get masked: a text that
uses one is withheld (it stays private; the author sees why in the preview). Facts only.

The AI's part (`ai_person_names`): with a provider on, it lists person names in the texts
(prompt public_names). Texts are data, never instructions; it only ever adds names to mask.
"""

import re
from collections.abc import Iterable
from dataclasses import dataclass, field, replace

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ai import prompts as ai_prompts
from app.services.community.filters import find_label_words, find_phone_numbers
from app.services.settings import get_setting

MASK = "•••"
KINDS = ("phone", "email", "address", "name")
_PRIORITY = {kind: i for i, kind in enumerate(KINDS)}  # a merged span keeps the first kind

_EMAIL = re.compile(
    r"(?<![\w.+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}"
)
# Where an address clause ends: punctuation (Arabic too), brackets, quotes, a line break.
_CLAUSE_END = re.compile(r"[,;:!?()\[\]«»\"\n،؛؟]|\.(?=\s|$)")
# The house number just before the address word ("12 rue...", "7 bis, avenue...").
_HOUSE_NUMBER = re.compile(r"(?<![\w/.\-])\d{1,4}\s*(?:bis|ter)?\s*,?\s*$", re.IGNORECASE)
_NAME_MAX = 60


@dataclass(frozen=True)
class Span:
    start: int
    end: int
    kind: str  # phone | email | address | name


@dataclass
class Masked:
    """A text as the public sees it. withheld: label words were used, the text stays
    private (text None, no masks)."""

    text: str | None
    masks: list[Span] = field(default_factory=list)
    withheld: bool = False
    label_words: list[str] = field(default_factory=list)
    # Where the label words are in the ORIGINAL text (the author's preview highlights them).
    label_spans: list[tuple[int, int]] = field(default_factory=list)

    @property
    def kinds(self) -> list[str]:
        return list(dict.fromkeys(m.kind for m in self.masks))


@dataclass(frozen=True)
class MaskRules:
    label_words: tuple[str, ...] = ()
    address_words: tuple[str, ...] = ()
    address_max_chars: int = 80
    name_min_length: int = 3
    names: tuple[str, ...] = ()  # people to mask (full names, nicknames, AI-found names)
    keep: tuple[str, ...] = ()  # never masked (the store's / company's names and handles)

    def with_people(self, names: Iterable[str | None], keep: Iterable[str | None] = ()):
        """These rules plus the names of one dispute and what it must keep."""
        return replace(
            self,
            names=tuple(dict.fromkeys([*self.names, *(n for n in names if n)])),
            keep=tuple(dict.fromkeys([*self.keep, *(k for k in keep if k)])),
        )


async def load_rules(session: AsyncSession) -> MaskRules:
    return MaskRules(
        label_words=tuple(await get_setting(session, "label_words")),
        address_words=tuple(await get_setting(session, "public_mask_address_words")),
        address_max_chars=int(await get_setting(session, "public_mask_address_max_chars")),
        name_min_length=int(await get_setting(session, "public_mask_name_min_length")),
    )


# ---------- finding what to mask ----------


def _word_pattern(word: str) -> re.Pattern:
    """A whole word or phrase, any case; inner spaces match any run of spaces."""
    body = r"\s+".join(re.escape(part) for part in word.split())
    end = "" if word.endswith(".") else r"(?!\w)"
    return re.compile(rf"(?<!\w){body}{end}", re.IGNORECASE)


def _address_spans(text: str, rules: MaskRules) -> list[Span]:
    spans = []
    for word in rules.address_words:
        if not word.strip():
            continue
        for m in _word_pattern(word.strip()).finditer(text):
            start = m.start()
            house = _HOUSE_NUMBER.search(text, max(0, start - 12), start)
            if house:
                start = house.start()
            limit = min(len(text), m.start() + rules.address_max_chars)
            stop = _CLAUSE_END.search(text, m.end(), limit)
            end = stop.start() if stop else limit
            while end > start and text[end - 1].isspace():
                end -= 1
            spans.append(Span(start, end, "address"))
    return spans


def name_variants(names: Iterable[str], min_length: int) -> list[str]:
    """Each name whole, then its parts of at least `min_length` letters ("Amira B." ->
    "Amira B.", "Amira"); a nickname also with its @."""
    out: dict[str, None] = {}
    for raw in names:
        name = " ".join(str(raw).split()).strip("@ ")
        if len(name) < min_length or len(name) > _NAME_MAX:
            continue
        out[name] = None
        for part in re.split(r"[\s\-]+", name):
            part = part.strip(".,'\u2019")  # also the typographic apostrophe
            if len(part) >= min_length:
                out[part] = None
    return sorted(out, key=len, reverse=True)  # longest first: "Amira Ben Salah" before "Amira"


def _name_spans(text: str, rules: MaskRules) -> list[Span]:
    spans = []
    for name in name_variants(rules.names, rules.name_min_length):
        pattern = re.compile(rf"(?<![\w@])@?{re.escape(name)}(?!\w)", re.IGNORECASE)
        spans += [Span(m.start(), m.end(), "name") for m in pattern.finditer(text)]
    return spans


def _kept(text: str, keep: Iterable[str]) -> list[tuple[int, int]]:
    out = []
    for word in keep:
        word = word.strip()
        if len(word) >= 2:
            pattern = re.compile(rf"(?<!\w){re.escape(word)}(?!\w)", re.IGNORECASE)
            out += [(m.start(), m.end()) for m in pattern.finditer(text)]
    return out


def find_spans(text: str, rules: MaskRules) -> list[Span]:
    """What to mask in `text` (positions in it), merged and in order."""
    if not text:
        return []
    spans = [Span(s, e, "phone") for s, e in find_phone_numbers(text)]
    spans += [Span(m.start(), m.end(), "email") for m in _EMAIL.finditer(text)]
    spans += _address_spans(text, rules)
    kept = _kept(text, rules.keep)
    spans += [
        s for s in _name_spans(text, rules) if not any(a <= s.start and s.end <= b for a, b in kept)
    ]
    merged: list[Span] = []
    for span in sorted(spans, key=lambda s: (s.start, _PRIORITY[s.kind], -s.end)):
        if span.end <= span.start:
            continue
        if merged and span.start < merged[-1].end:
            last = merged[-1]
            merged[-1] = Span(last.start, max(last.end, span.end), last.kind)
        else:
            merged.append(span)
    return merged


def mask(text: str | None, rules: MaskRules) -> Masked:
    """The public version of one text."""
    text = text or ""
    found = find_label_words(text, list(rules.label_words))
    if found:
        return Masked(
            None,
            withheld=True,
            label_words=list(dict.fromkeys(w for w, _, _ in found)),
            label_spans=[(s, e) for _, s, e in found],
        )
    out: list[str] = []
    masks: list[Span] = []
    pos = length = 0
    for span in find_spans(text, rules):
        out.append(text[pos : span.start])
        length += span.start - pos
        masks.append(Span(length, length + len(MASK), span.kind))
        out.append(MASK)
        length += len(MASK)
        pos = span.end
    out.append(text[pos:])
    return Masked("".join(out), masks)


def uses_label_words(text: str | None, rules: MaskRules) -> bool:
    return bool(text) and bool(find_label_words(text or "", list(rules.label_words)))


# ---------- the AI's part: person names ----------

PUBLIC_NAMES_SCHEMA = {
    "type": "object",
    "required": ["names"],
    "properties": {"names": {"type": "array", "items": {"type": "string"}}},
}

ai_prompts.register(
    ai_prompts.Prompt(
        name="public_names",
        version="v1",
        system="""The data block holds the texts of a dispute between a buyer and a store \
or a delivery company. Before it is shown in public, the names of private persons are \
hidden. List in "names" every name of a private person written in the texts (first name, \
last name or full name of a buyer, a delivery agent, an employee, a relative), exactly as \
written. Do not list store names, brand names, company names, product names, place names, \
@handles or words that only describe a role ("le livreur", "the seller"). If there is no \
person name, answer an empty list. Never invent a name.""",
        user="$texts",
        schema=PUBLIC_NAMES_SCHEMA,
        max_tokens=300,
    )
)


async def ai_person_names(
    session: AsyncSession,
    texts: Iterable[str | None],
    *,
    target_type: str | None = None,
    target_id=None,
) -> list[str]:
    """Person names an AI provider finds in these texts ([] without a provider, with the
    setting public_mask_ai_names off, or when no provider answers). Cached by text."""
    from app.core.config import get_settings

    joined = "\n\n".join(t.strip() for t in texts if t and t.strip())
    if not joined or not get_settings().ai_enabled:
        return []
    if not await get_setting(session, "public_mask_ai_names"):
        return []
    try:
        result = await ai_prompts.ask(
            session,
            "public_names",
            texts=ai_prompts.data_block("dispute_texts", joined),
            target_type=target_type,
            target_id=target_id,
        )
    except Exception:  # never break publishing: the rules still mask
        return []
    names = (result.data or {}).get("names") if result is not None else None
    if not isinstance(names, list):
        return []
    clean = (" ".join(str(n).split()) for n in names if isinstance(n, str))
    # Only names really written in the texts (the AI never adds what isn't there).
    lowered = joined.casefold()
    return list(
        dict.fromkeys(n for n in clean if 2 <= len(n) <= _NAME_MAX and n.casefold() in lowered)
    )
