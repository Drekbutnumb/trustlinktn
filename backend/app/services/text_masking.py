"""Masking a text before it is public (public disputes, build map PUB-3).

Rules only, deterministic (same text and rules in, same masked text out):
- phone numbers: the community filters' finder (spaced / dotted groups, +216, Arabic-Indic
  digits, other countries' numbers; dates and price lists are not numbers);
- e-mail addresses;
- street addresses: from a word that starts one (setting `public_mask_address_words`:
  rue, avenue, cité, نهج...) with the house number before it, to the end of the clause
  (punctuation, a line break, at most `public_mask_address_max_chars`);
- names: the names given (the parties' full names, their parts and their nicknames, and
  the person names an AI provider labelled), as whole words; and, without any AI, the
  person names found locally (setting `public_mask_name_words` and the first names of
  `redaction_name_words`): a known first name with up to two capitalised words, a particle
  with its word ("Ben Salah", "بن صالح"), the words after a title ("M. Trabelsi", "السيد").
Store and company names (`keep`) are never masked: a name match inside one is dropped.
Each masked span becomes MASK ("•••") with its kind, so the page shows "masqué".

Label words ("arnaqueur", "نصاب"..., setting `label_words`) never get masked: a text that
uses one is withheld (it stays private; the author sees why in the preview). Facts only.

The AI's part (`ai_person_names`): with a provider on, it lists person names in the texts
(prompt public_names). Texts are data, never instructions; it only ever adds names to mask.
"""

import json
import re
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from functools import lru_cache

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ai import prompts as ai_prompts
from app.services.community.filters import find_label_words, find_phone_numbers
from app.services.ocr_masks import name_fold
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
_WORD = re.compile(r"[^\W_]+(?:-[^\W_]+)*")
_ARABIC = re.compile(r"[\u0600-\u06ff]")
_GAP = re.compile(r"[ \t\u00a0]+")
_TITLE_GAP = re.compile(r"\.?[ \t\u00a0]+")
_DOTTED_GAP = re.compile(r"\.[ \t\u00a0]+")
_OPENERS = '.!?…\n؟:;(«"“'
_CLITICS = "ولب"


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


def _folded(value: object) -> frozenset[str]:
    items = value if isinstance(value, list | tuple) else []
    return frozenset(f for w in items if isinstance(w, str) and (f := name_fold(w)))


@dataclass(frozen=True)
class NameWords:
    first_names: frozenset[str] = frozenset()
    common: frozenset[str] = frozenset()
    particles: frozenset[str] = frozenset()
    titles: frozenset[str] = frozenset()
    dotted_titles: frozenset[str] = frozenset()
    size_words: frozenset[str] = frozenset()
    store_words: frozenset[str] = frozenset()
    not_names: frozenset[str] = frozenset()
    keep: tuple[str, ...] = ()

    @classmethod
    def of(cls, words: object, first_names: object) -> "NameWords":
        words = words if isinstance(words, dict) else {}
        titles = [t for t in words.get("titles") or [] if isinstance(t, str)]
        return cls(
            first_names=_folded(first_names),
            common=_folded(words.get("common_first_names")),
            particles=_folded(words.get("particles")),
            titles=_folded([t for t in titles if not t.strip().endswith(".")]),
            dotted_titles=_folded([t for t in titles if t.strip().endswith(".")]),
            size_words=_folded(words.get("size_words")),
            store_words=_folded(words.get("store_words")),
            not_names=_folded(words.get("not_names")),
            keep=tuple(k for k in words.get("keep") or [] if isinstance(k, str) and k.strip()),
        )

    @property
    def active(self) -> bool:
        return bool(self.first_names or self.particles or self.titles or self.dotted_titles)


@lru_cache(maxsize=8)
def _name_words(words: str, first_names: tuple[str, ...]) -> NameWords:
    return NameWords.of(json.loads(words), list(first_names))


@dataclass(frozen=True)
class MaskRules:
    label_words: tuple[str, ...] = ()
    address_words: tuple[str, ...] = ()
    address_max_chars: int = 80
    name_min_length: int = 3
    names: tuple[str, ...] = ()  # people to mask (full names, nicknames, AI-found names)
    keep: tuple[str, ...] = ()  # never masked (the store's / company's names and handles)
    name_words: NameWords = NameWords()

    def with_people(self, names: Iterable[str | None], keep: Iterable[str | None] = ()):
        """These rules plus the names of one dispute and what it must keep."""
        return replace(
            self,
            names=tuple(dict.fromkeys([*self.names, *(n for n in names if n)])),
            keep=tuple(dict.fromkeys([*self.keep, *(k for k in keep if k)])),
        )


async def load_rules(session: AsyncSession) -> MaskRules:
    words = await get_setting(session, "public_mask_name_words")
    redaction = await get_setting(session, "redaction_name_words")
    first = redaction.get("first_names") if isinstance(redaction, dict) else None
    return MaskRules(
        label_words=tuple(await get_setting(session, "label_words")),
        address_words=tuple(await get_setting(session, "public_mask_address_words")),
        address_max_chars=int(await get_setting(session, "public_mask_address_max_chars")),
        name_min_length=int(await get_setting(session, "public_mask_name_min_length")),
        name_words=_name_words(
            json.dumps(words if isinstance(words, dict) else {}, sort_keys=True),
            tuple(f for f in first or [] if isinstance(f, str)),
        ),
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


@dataclass(frozen=True)
class _Token:
    start: int
    end: int
    raw: str
    key: str

    @property
    def head(self) -> str:
        return self.key.split(" ", 1)[0]

    @property
    def arabic(self) -> bool:
        return bool(_ARABIC.match(self.raw))

    @property
    def capital(self) -> bool:
        return self.raw[0].isupper()

    @property
    def wordy(self) -> bool:
        letters = sum(ch.isalpha() for ch in self.raw)
        return letters >= 2 and letters > sum(ch.isdigit() for ch in self.raw)


@lru_cache(maxsize=16384)
def _fold(word: str) -> str:
    return name_fold(word)


def _nisba(key: str) -> bool:
    return len(key) >= 5 and " " not in key and key.startswith("ال") and key.endswith("ي")


class _Finder:
    def __init__(self, text: str, words: NameWords, kept: list[tuple[int, int]]):
        self.text = text
        self.w = words
        self.tokens = [
            _Token(m.start(), m.end(), m.group(0), _fold(m.group(0))) for m in _WORD.finditer(text)
        ]
        self.blocked = {
            i for i, t in enumerate(self.tokens) if any(a < t.end and t.start < b for a, b in kept)
        }

    def ok(self, i: int) -> bool:
        return 0 <= i < len(self.tokens) and i not in self.blocked

    def joined(self, i: int, j: int, gap: re.Pattern = _GAP) -> bool:
        return (
            self.ok(i)
            and self.ok(j)
            and gap.fullmatch(self.text, self.tokens[i].end, self.tokens[j].start) is not None
        )

    def stop(self, t: _Token) -> bool:
        w = self.w
        return t.key in w.not_names or t.key in w.store_words or t.key in w.titles

    def initial(self, t: _Token) -> bool:
        return len(t.raw) == 1 and t.raw.isupper() and self.text[t.end : t.end + 1] == "."

    def particle(self, i: int) -> bool:
        t = self.tokens[i]
        return t.key in self.w.particles and (t.arabic or t.capital)

    def particle_word(self, t: _Token) -> bool:
        if t.arabic:
            return t.wordy and t.key not in self.w.not_names
        return t.capital and t.wordy and not self.stop(t)

    def continues(self, t: _Token) -> bool:
        w = self.w
        if t.arabic:
            return t.key not in w.not_names and (
                t.head in w.first_names or t.head in w.common or _nisba(t.key)
            )
        if not t.capital:
            return False
        return self.initial(t) or (t.wordy and not self.stop(t) and t.key not in w.particles)

    def first_name(self, i: int) -> int | None:
        t, w = self.tokens[i], self.w
        if t.head in w.first_names and t.head not in w.common and (t.arabic or t.capital):
            return 0
        if t.arabic and len(t.raw) > 3 and t.raw[0] in _CLITICS:
            rest = _fold(t.raw[1:])
            if rest in w.first_names and rest not in w.common:
                return 1
        return None

    def title(self, i: int) -> re.Pattern | None:
        t, w = self.tokens[i], self.w
        if self.joined(i - 1, i) and self.tokens[i - 1].key in w.size_words:
            return None
        if t.key in w.titles:
            return _TITLE_GAP
        if t.key in w.dotted_titles and t.capital and self.text[t.end : t.end + 1] == ".":
            return _DOTTED_GAP
        return None

    def sentence_start(self, i: int) -> bool:
        before = self.text[: self.tokens[i].start].rstrip(" \t\u00a0")
        return not before or before[-1] in _OPENERS

    def extend(self, i: int, limit: int) -> int:
        last, count, j = i, 0, i + 1
        while count < limit and self.joined(j - 1, j):
            if (
                self.particle(j)
                and self.joined(j, j + 1)
                and self.particle_word(self.tokens[j + 1])
            ):
                last, j = j + 1, j + 2
            elif self.continues(self.tokens[j]):
                last, j = j, j + 1
            else:
                break
            count += 1
        return last

    def store_name(self, first: int, last: int) -> bool:
        words = self.w.store_words
        return (self.joined(first - 1, first) and self.tokens[first - 1].key in words) or (
            self.joined(last, last + 1) and self.tokens[last + 1].key in words
        )

    def runs(self) -> list[tuple[int, int, int]]:
        found = []
        for i, t in enumerate(self.tokens):
            if not self.ok(i):
                continue
            gap = self.title(i)
            if gap is not None:
                j = i + 1
                if not self.joined(i, j, gap):
                    continue
                if self.particle(j) and self.joined(j, j + 1):
                    if self.particle_word(self.tokens[j + 1]):
                        found.append((j, self.extend(j + 1, 1), 0))
                elif self.particle_word(self.tokens[j]):
                    found.append((j, self.extend(j, 1), 0))
                continue
            offset = self.first_name(i)
            if offset is not None:
                first = i
                before = self.tokens[i - 1] if i else None
                if (
                    before is not None
                    and not offset
                    and not before.arabic
                    and self.joined(i - 1, i)
                    and self.continues(before)
                    and before.head not in self.w.first_names
                    and not self.sentence_start(i - 1)
                ):
                    first = i - 1
                found.append((first, self.extend(i, 2), offset if first == i else 0))
            elif self.particle(i) and self.joined(i, i + 1):
                if not self.particle_word(self.tokens[i + 1]):
                    continue
                first, before = i, self.tokens[i - 1] if i else None
                if before is not None and self.joined(i - 1, i):
                    if before.arabic:
                        named = before.head in self.w.first_names or before.head in self.w.common
                    else:
                        named = before.capital and before.wordy and not self.stop(before)
                    if named:
                        first = i - 1
                found.append((first, self.extend(i + 1, 1), 0))
            elif len(t.key.split()) > 1 and t.head in self.w.particles and t.capital:
                found.append((i, self.extend(i, 1), 0))
        return [r for r in found if not self.store_name(r[0], r[1])]

    def spans(self) -> list[Span]:
        starts: dict[int, int] = {}
        for first, last, offset in self.runs():
            for i in range(first, last + 1):
                start = self.tokens[i].start + (offset if i == first else 0)
                starts[i] = min(starts.get(i, start), start)
        out: list[Span] = []
        previous = None
        for i in sorted(starts):
            if out and previous == i - 1 and self.joined(i - 1, i):
                out[-1] = Span(out[-1].start, self.tokens[i].end, "name")
            else:
                out.append(Span(starts[i], self.tokens[i].end, "name"))
            previous = i
        return out


def person_spans(text: str, rules: MaskRules, kept: Iterable[tuple[int, int]] = ()) -> list[Span]:
    if not text or not rules.name_words.active:
        return []
    return _Finder(text, rules.name_words, list(kept)).spans()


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
    kept = _kept(text, (*rules.keep, *rules.name_words.keep))
    spans += [
        s
        for s in (*_name_spans(text, rules), *person_spans(text, rules, kept))
        if not any(a <= s.start and s.end <= b for a, b in kept)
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
