"""Masking proposals from the words a screenshot shows (F1, step 5 "redaction labels on OCR words").

After the OCR, the words that make a phone number, an e-mail, a social @handle, a street address
line or a person's name become *suggested* redaction boxes: the union of the boxes of the lines
that hold them, a few pixels of margin, clamped to the image, with a label. A moderator confirms
or rejects each one like a face box; nothing is ever applied, nor published, without a moderator.

The OCR returns text lines, so a box covers whole lines (one box per line and label; two labels on
the same line give one box, the first label wins). A number split over neighbouring lines ("+216
22" then "123 456") is found by reading the lines that follow each other as one text.

Phone numbers: every way a Tunisian number is written (spaced, dotted, dashed, +216, 00216,
Arabic-Indic digits: ocr.phone_spans), plus what the OCR does to them: letters it reads in place of
digits ("2O 123 456", "22 l23 456") and numbers written in pairs ("22.12.34.56", which the date rule
of phone_spans would otherwise take for a date).

Names (label `name`): the lines that hold one of the given names (the parties' names and nicknames,
the names an AI provider found in the claim's texts), a line after a name label ("Nom :",
"Destinataire :", "الاسم :"), or a short name-shaped line ("Amira Ben Salah", "Bonjour Mohamed", a
first name alone in the chat header). Names are compared folded: Arabizi digits as letters
("Mo7amed" = "Mohamed"), accents and doubled letters dropped ("Sarra" = "Sara"). Store and company
names (`keep`) are never proposed. Names need the claim (who the parties are), so the AI module
proposes them once a claim is filed (services/ai/name_masks.py), with source `ai`.

Labels and the box model: a redaction row has a `kind` (face, phone, name, address, rib, plate,
other: a check constraint) and a `source`, no label field. The labels `phone` and `address` are the
kinds of the same name; a `handle` is stored as kind `name` and an `email` as kind `other`, with
source `ocr`; a person's `name` is kind `name` with source `ai` (`label_of` reads it back: the
review shows the label, no migration).
"""

# Arabic letters in the docstrings are intended:
# ruff: noqa: RUF001

import re
import string
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ai.derja import base_normalize
from app.services.imaging import Box
from app.services.ocr import OcrWord, handles_in_text, phone_spans, plain_text
from app.services.settings import get_setting

# Order = priority: two labels on the same words give one box, with the first label.
LABELS = ("phone", "email", "handle", "address")
NAME = "name"  # proposed by the AI module once the claim is known (propose_names)
ALL_LABELS = (*LABELS, NAME)
LABEL_KIND = {"phone": "phone", "email": "other", "handle": "name", "address": "address"}
_KIND_LABEL = {kind: label for label, kind in LABEL_KIND.items()}
_AI_KIND_LABEL = {"name": NAME}

_EMAIL = re.compile(r"(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{2,63})+")
_LABEL_WORDS_BEFORE = 2  # an address / name label stands at the start of its line
_NEAR_ROWS = 1.5  # lines closer than this many line heights (vertically) read as one text
_NEAR_COLUMNS = 4  # ...and no further apart than this many line heights sideways

# What the OCR reads in place of a digit, inside a group of digits ("D" is not one: "D17").
_LOOKALIKES = {
    "O": "0",
    "o": "0",
    "l": "1",
    "I": "1",
    "|": "1",
    "S": "5",
    "B": "8",
    "Z": "2",
}
_LOOKALIKE_TABLE = str.maketrans(_LOOKALIKES)
_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "0123456789" * 2)
_DIGIT_RUN = re.compile(r"[0-9A-Za-z|٠-٩۰-۹]+")
# A number in 4 groups with one separator (a date has 3; "22.09.26 14:30" mixes two):
# "22.12.34.56", "22-12-34-56", "+216 22.12.34.56".
_GROUPS = re.compile(
    r"(?<![\d+])(?:(?:\+|00)\s?216[\s.\-]?)?"  # +216 / 00216 in front, maybe
    r"\d{2}(?P<sep>[ .\-/])\d{2,3}(?:(?P=sep)\d{2,3}){2}(?!\d)"
)
_DOUBLE = re.compile(r"([^\W\d_])\1+")
_NAME_SEPARATOR = re.compile(r"\s*[:：\-–—=]\s*")
_WORD_EDGE = string.punctuation + "«»“”‘’…·•✓✔✅☑"


@dataclass(frozen=True)
class MaskProposal:
    label: str  # phone | email | handle | address | name
    kind: str  # the redaction kind that holds it
    box: Box  # with margin, inside the image
    lines: tuple[int, ...]  # the OCR lines (indexes) it covers
    source: str = "ocr"  # ocr (the words alone) | ai (names: the AI module, with the claim)


@dataclass(frozen=True)
class MaskRules:
    labels: frozenset[str]
    margin: int
    phone_max_lines: int
    strong: tuple[str, ...]
    weak: tuple[str, ...]
    address_labels: tuple[str, ...]
    fillers: tuple[str, ...] = ()  # words after a label that are not the address itself
    # names (label "name")
    name_labels: tuple[str, ...] = ()  # "nom", "destinataire", "الاسم"... (longest first)
    name_fillers: tuple[str, ...] = ()  # "Nom et prénom :", "Nom du client :"
    first_names: frozenset[str] = frozenset()  # folded (name_fold)
    particles: frozenset[str] = frozenset()  # folded: ben, bin, bent, بن...
    name_min_length: int = 3  # a part of a given name shorter than this is not looked for
    name_line_max_words: int = 4  # a name-shaped line has at most this many words
    header_share: float = 0.2  # a first name alone is a name in this top share of the image


def label_of(source: str, kind: str) -> str | None:
    """The label of a box the words of a screenshot proposed; None for the other boxes."""
    if source == "ocr":
        return _KIND_LABEL.get(kind)
    if source == "ai":
        return _AI_KIND_LABEL.get(kind)
    return None


def _words(value: object) -> tuple[str, ...]:
    items = value if isinstance(value, list) else []
    return tuple(dict.fromkeys(p for w in items if isinstance(w, str) and (p := plain_text(w))))


def name_fold(text: str | None) -> str:
    """The form names are compared in: lowercase, no accents, Arabic letter forms unified, Arabizi
    digits as letters ("Mo7amed" -> "mohamed", "3ali" -> "ali"), doubled letters single ("Sarra" ->
    "sara", "Mohammed" -> "mohamed"); words separated by one space."""
    return _DOUBLE.sub(r"\1", base_normalize(text or ""))


def _folded_set(value: object) -> frozenset[str]:
    items = value if isinstance(value, list) else []
    return frozenset(f for w in items if isinstance(w, str) and (f := name_fold(w)))


async def load_rules(session: AsyncSession) -> MaskRules:
    labels = await get_setting(session, "redaction_ocr_labels")
    address = await get_setting(session, "redaction_address_words")
    address = address if isinstance(address, dict) else {}
    names = await get_setting(session, "redaction_name_words")
    names = names if isinstance(names, dict) else {}
    return MaskRules(
        labels=frozenset(x for x in labels if x in ALL_LABELS)
        if isinstance(labels, list)
        else frozenset(),
        margin=max(0, int(await get_setting(session, "redaction_ocr_margin_px"))),
        phone_max_lines=max(1, int(await get_setting(session, "redaction_ocr_phone_max_lines"))),
        strong=_words(address.get("strong")),
        weak=_words(address.get("weak")),
        address_labels=_words(address.get("labels")),
        fillers=_words(address.get("fillers")),
        name_labels=tuple(sorted(_words(names.get("labels")), key=len, reverse=True)),
        name_fillers=_words(names.get("fillers")),
        first_names=_folded_set(names.get("first_names")),
        particles=_folded_set(names.get("particles")),
        name_min_length=max(2, int(await get_setting(session, "public_mask_name_min_length"))),
        name_line_max_words=max(
            1, int(await get_setting(session, "redaction_name_line_max_words"))
        ),
        header_share=float(await get_setting(session, "redaction_name_header_share")),
    )


def _near(a: Box, b: Box) -> bool:
    h = max(a.h, b.h)
    rows = max(0, max(a.y, b.y) - min(a.y + a.h, b.y + b.h))
    columns = max(0, max(a.x, b.x) - min(a.x + a.w, b.x + b.w))
    return rows <= _NEAR_ROWS * h and columns <= _NEAR_COLUMNS * h


# ---------- phone numbers ----------


def ocr_digits(text: str) -> str:
    """Letters the OCR reads in place of digits, inside a group of digits, read as the digits
    ("2O 123 456" -> "20 123 456", "22 l23 456" -> "22 123 456"). Only in a group made of digits
    and look-alikes alone, with at least as many digits: words are never touched. Same length."""

    def fix(m: re.Match) -> str:
        group = m.group(0)
        digits = sum(ch.isdigit() for ch in group)
        alike = sum(ch in _LOOKALIKES for ch in group)
        if digits and alike and digits + alike == len(group) and digits >= alike:
            return group.translate(_LOOKALIKE_TABLE)
        return group

    return _DIGIT_RUN.sub(fix, text)


def line_phone_spans(text: str | None) -> list[tuple[int, int, str]]:
    """Every phone number written in one OCR text, as (start, end, E.164) in `text`: the written
    forms of ocr.phone_spans (spaced, dotted, +216, 00216, Arabic-Indic digits), after the OCR's
    look-alike letters are read as digits, plus numbers written in 4 groups or more ("22.12.34.56":
    a date has 3)."""
    if not text:
        return []
    fixed = ocr_digits(text)
    found = list(phone_spans(fixed))
    for m in _GROUPS.finditer(fixed.translate(_ARABIC_DIGITS)):
        if any(s < m.end() and m.start() < e for s, e, _ in found):
            continue
        if read := phone_spans(re.sub(r"[^\d+]", "", m.group(0))):
            found.append((m.start(), m.end(), read[0][2]))
    return sorted(found)


def _phone_hits(words: Sequence[OcrWord], max_lines: int) -> list[tuple[int, ...]]:
    """Lines that hold a number; then numbers written over several neighbouring lines (read from
    the lines no number was found in, so a number of its own line is never mixed with its
    neighbours' digits)."""
    hits = [(i,) for i, w in enumerate(words) if line_phone_spans(w.text)]
    own = {i for (i,) in hits}
    run: list[int] = []

    def read_run() -> None:
        if len(run) >= 2:
            text, starts = "", []
            for i in run:
                starts.append(len(text))
                text += words[i].text + " "
            for start, end, _ in line_phone_spans(text):
                lines = tuple(
                    i
                    for i, s in zip(run, starts, strict=True)
                    if s < end and start < s + len(words[i].text)
                )
                if 2 <= len(lines) <= max_lines:
                    hits.append(lines)
        run.clear()

    for i, w in enumerate(words):
        if i in own or not any(ch.isdigit() for ch in w.text):
            read_run()
            continue
        if run and not _near(words[run[-1]].box, w.box):
            read_run()
        run.append(i)
    read_run()
    return hits


# ---------- e-mails, handles, addresses ----------


def _email_hits(words: Sequence[OcrWord]) -> list[tuple[int, ...]]:
    return [(i,) for i, w in enumerate(words) if _EMAIL.search(w.text)]


def _handle_hits(words: Sequence[OcrWord]) -> list[tuple[int, ...]]:
    # A handle has a letter in it ("@12.5" in a price is not one).
    return [
        (i,)
        for i, w in enumerate(words)
        if any(re.search(r"[^\W\d]", h[1:]) for h in handles_in_text(w.text))
    ]


def _find(word: str, text: str) -> re.Match | None:
    return re.search(rf"(?<!\w){re.escape(word)}(?!\w)", text)


def _address_line(text: str, rules: MaskRules) -> str | None:
    """ "line": this line is an address; "label_only": an address label with nothing after it
    (the next line holds the address); None: not an address."""
    text = " ".join(re.sub(r"[\W_]+", " ", text).split())
    for word in rules.address_labels:
        m = _find(word, text)
        if m and len(text[: m.start()].split()) <= _LABEL_WORDS_BEFORE:
            rest = " ".join(w for w in text[m.end() :].split() if w not in rules.fillers)
            return "line" if len(rest) >= 3 else "label_only"
    for word in rules.strong:  # "rue Ibn Khaldoun": something follows the word
        m = _find(word, text)
        if m and text[m.end() :].strip():
            return "line"
    if any(ch.isdigit() for ch in text):  # "Cité Ennasr 2", "imm B bloc C app 4"
        for word in rules.weak:
            if _find(word, text):
                return "line"
    return None


def _address_hits(words: Sequence[OcrWord], rules: MaskRules) -> list[tuple[int, ...]]:
    hits: list[tuple[int, ...]] = []
    for i, w in enumerate(words):
        found = _address_line(plain_text(w.text), rules)
        if found == "line":
            hits.append((i,))
        elif found == "label_only" and i + 1 < len(words) and _near(w.box, words[i + 1].box):
            hits.append((i + 1,))
    return hits


def _union(boxes: Sequence[Box], margin: int, width: int, height: int) -> Box | None:
    x0 = max(0, min(b.x for b in boxes) - margin)
    y0 = max(0, min(b.y for b in boxes) - margin)
    x1 = min(width, max(b.x + b.w for b in boxes) + margin)
    y1 = min(height, max(b.y + b.h for b in boxes) + margin)
    if x1 <= x0 or y1 <= y0:
        return None  # the words are outside the image
    scores = [b.confidence for b in boxes if b.confidence is not None]
    return Box(x0, y0, x1 - x0, y1 - y0, min(scores) if scores else None)


def propose(
    words: Sequence[OcrWord], width: int, height: int, rules: MaskRules
) -> list[MaskProposal]:
    """The boxes to suggest for the lines the OCR read (image size in the OCR's pixels): phone
    numbers, e-mails, handles and addresses (names: propose_names, once the claim is known)."""
    found: dict[tuple[int, ...], str] = {}  # the same lines under two labels: the first wins
    for label in LABELS:
        if label not in rules.labels:
            continue
        if label == "phone":
            lines_list = _phone_hits(words, rules.phone_max_lines)
        elif label == "email":
            lines_list = _email_hits(words)
        elif label == "handle":
            lines_list = _handle_hits(words)
        else:
            lines_list = _address_hits(words, rules)
        for lines in lines_list:
            found.setdefault(lines, label)
    out = []
    for lines, label in found.items():
        box = _union([words[i].box for i in lines], rules.margin, width, height)
        if box is not None:
            out.append(MaskProposal(label, LABEL_KIND[label], box, lines))
    return sorted(out, key=lambda p: (p.box.y, p.box.x))


# ---------- names ----------


def name_keys(
    names: Iterable[str | None], rules: MaskRules, *, parts: bool = True
) -> set[tuple[str, ...]]:
    """The folded word sequences to look for: each name whole, and (parts=True) each of its words
    of at least `name_min_length` letters that is not a particle ("Amira Ben Salah" -> "amira ben
    salah", "amira", "salah"; never "ben")."""
    out: set[tuple[str, ...]] = set()
    for raw in names:
        tokens = tuple(name_fold(str(raw or "").strip().lstrip("@")).split())
        if not tokens or len("".join(tokens)) < rules.name_min_length:
            continue
        out.add(tokens)
        if parts:
            for t in tokens:
                if len(t) >= rules.name_min_length and t not in rules.particles and not t.isdigit():
                    out.add((t,))
    return out


def _positions(tokens: Sequence[str], keys: Iterable[tuple[str, ...]]) -> set[int]:
    """Indexes of the tokens covered by one of the keys (whole word sequences)."""
    covered: set[int] = set()
    for key in keys:
        n = len(key)
        for i in range(len(tokens) - n + 1):
            if tuple(tokens[i : i + n]) == key:
                covered.update(range(i, i + n))
    return covered


def _line_words(text: str) -> list[str]:
    """The words of a line as written, punctuation and check marks around them left out."""
    return [w for w in (raw.strip(_WORD_EDGE) for raw in text.split()) if w]


def _is_name_word(word: str) -> bool:
    """Letters (Latin or Arabic), with Arabizi digits inside ("Mo7amed"), an apostrophe, a dash
    or a dot ("B."); never a number."""
    body = word.replace("'", "").replace("-", "").replace(".", "")
    return bool(body) and body.isalnum() and any(ch.isalpha() for ch in body)


def _capitalised(word: str) -> bool:
    first = word[0]
    return not (first.isascii() and first.isalpha()) or first.isupper()


def _name_shaped(word: OcrWord, height: int, rules: MaskRules, kept: set[tuple[str, ...]]) -> bool:
    """A short line that reads as a person's name: a particle between two words ("Amira Ben
    Salah", "أميرة بن صالح"), or a known first name with other capitalised words ("Bonjour
    Mohamed"), or a capitalised first name alone in the header of the screenshot (a chat's
    contact name). Store names (`kept`) are never names."""
    written = _line_words(word.text)
    if not 1 <= len(written) <= rules.name_line_max_words:
        return False
    if not all(_is_name_word(w) and _capitalised(w) for w in written):
        return False
    folded = [name_fold(w) for w in written]
    if not all(folded):
        return False
    tokens = " ".join(folded).split()
    if kept and len(_positions(tokens, kept)) == len(tokens):
        return False
    if len(folded) >= 3 and any(f in rules.particles for f in folded[1:-1]):
        return True
    if not any(f in rules.first_names for f in folded):
        return False
    if len(folded) >= 2:
        return True
    return word.box.y + word.box.h / 2 <= rules.header_share * height


def _name_label(text: str, rules: MaskRules) -> str | None:
    """ "line": a name label, a separator and a name ("Nom : Amira B.", "الاسم: أميرة");
    "label_only": the label alone (the name is on the next line); None: no name label (a label
    word followed by other words without a separator is a sentence: "Client satisfait")."""
    plain = " ".join(plain_text(text).split())
    for label in rules.name_labels:
        m = _find(label, plain)
        if m is None or len(plain[: m.start()].split()) > _LABEL_WORDS_BEFORE:
            continue
        rest = plain[m.end() :]
        while True:  # "Nom et prénom :", "Nom du client :"
            skipped = re.match(r"\s*(\w+)", rest)
            if skipped is None or (
                skipped.group(1) not in rules.name_fillers
                and skipped.group(1) not in rules.name_labels
            ):
                break
            rest = rest[skipped.end() :]
        separator = _NAME_SEPARATOR.match(rest)
        if separator is not None:
            after = rest[separator.end() :]
            return "line" if any(ch.isalpha() for ch in after) else "label_only"
        if not rest.strip(_WORD_EDGE + " "):
            return "label_only"
    return None


def propose_names(
    words: Sequence[OcrWord],
    width: int,
    height: int,
    rules: MaskRules,
    names: Iterable[str | None] = (),
    keep: Iterable[str | None] = (),
) -> list[MaskProposal]:
    """Boxes for the lines that show a person's name (label `name`, kind `name`, source `ai`):
    a line with one of `names` (whole words, folded), a line after a name label, or a name-shaped
    line. Lines that only show a `keep` name (the store's or company's name and handles) are
    left."""
    if NAME not in rules.labels:
        return []
    given = name_keys(names, rules)
    kept = name_keys(keep, rules, parts=False)
    hits: dict[int, None] = {}
    for i, w in enumerate(words):
        tokens = name_fold(w.text).split()
        own = _positions(tokens, kept)
        if _positions(tokens, given) - own:
            hits[i] = None
            continue
        label = _name_label(w.text, rules)
        if label == "line" and len(own) < len(tokens):
            hits[i] = None
        elif (
            label == "label_only"
            and i + 1 < len(words)
            and _near(w.box, words[i + 1].box)
            and all(_is_name_word(x) for x in _line_words(words[i + 1].text))
        ):
            hits[i + 1] = None
        elif _name_shaped(w, height, rules, kept):
            hits[i] = None
    out = []
    for i in hits:
        box = _union([words[i].box], rules.margin, width, height)
        if box is not None:
            out.append(MaskProposal(NAME, "name", box, (i,), source="ai"))
    return sorted(out, key=lambda p: (p.box.y, p.box.x))
