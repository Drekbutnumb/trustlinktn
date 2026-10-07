"""Masking proposals from the words a screenshot shows (F1).

After the OCR, the words that make a phone number, an e-mail address, a social @handle or a street
address line become *suggested* redaction boxes (source "ocr"): the union of the boxes of the lines
that hold them, a few pixels of margin, clamped to the image. A moderator confirms or rejects each
one like a face box; nothing is ever applied, nor published, without a moderator.

The OCR returns text lines, so a box covers whole lines. A number split over neighbouring lines
("+216 22" then "123 456") is found by reading the lines that follow each other as one text.

Labels and the box model: a redaction row has a `kind` (face, phone, name, address, rib, plate,
other: a check constraint) and a `source`, no label field. The labels `phone` and `address` are the
kinds of the same name; a `handle` is stored as kind `name` and an `email` as kind `other`, always
with source `ocr` (`label_of` reads it back: the review shows the label, no migration).
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.imaging import Box
from app.services.ocr import OcrWord, handles_in_text, phone_spans, plain_text
from app.services.settings import get_setting

# Order = priority: two labels on the same words give one box, with the first label.
LABELS = ("phone", "email", "handle", "address")
LABEL_KIND = {"phone": "phone", "email": "other", "handle": "name", "address": "address"}
_KIND_LABEL = {kind: label for label, kind in LABEL_KIND.items()}

_EMAIL = re.compile(r"(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{2,63})+")
_LABEL_WORDS_BEFORE = 2  # an address label stands at the start of its line
_NEAR_ROWS = 1.5  # lines closer than this many line heights (vertically) read as one text
_NEAR_COLUMNS = 4  # ...and no further apart than this many line heights sideways


@dataclass(frozen=True)
class MaskProposal:
    label: str  # phone | email | handle | address
    kind: str  # the redaction kind that holds it
    box: Box  # with margin, inside the image
    lines: tuple[int, ...]  # the OCR lines (indexes) it covers


@dataclass(frozen=True)
class MaskRules:
    labels: frozenset[str]
    margin: int
    phone_max_lines: int
    strong: tuple[str, ...]
    weak: tuple[str, ...]
    address_labels: tuple[str, ...]
    fillers: tuple[str, ...] = ()  # words after a label that are not the address itself


def label_of(source: str, kind: str) -> str | None:
    """The label of a box the words of a screenshot proposed; None for the other boxes."""
    return _KIND_LABEL.get(kind) if source == "ocr" else None


def _words(value: object) -> tuple[str, ...]:
    items = value if isinstance(value, list) else []
    return tuple(dict.fromkeys(p for w in items if isinstance(w, str) and (p := plain_text(w))))


async def load_rules(session: AsyncSession) -> MaskRules:
    labels = await get_setting(session, "redaction_ocr_labels")
    address = await get_setting(session, "redaction_address_words")
    address = address if isinstance(address, dict) else {}
    return MaskRules(
        labels=frozenset(x for x in labels if x in LABELS)
        if isinstance(labels, list)
        else frozenset(),
        margin=max(0, int(await get_setting(session, "redaction_ocr_margin_px"))),
        phone_max_lines=max(1, int(await get_setting(session, "redaction_ocr_phone_max_lines"))),
        strong=_words(address.get("strong")),
        weak=_words(address.get("weak")),
        address_labels=_words(address.get("labels")),
        fillers=_words(address.get("fillers")),
    )


def _near(a: Box, b: Box) -> bool:
    h = max(a.h, b.h)
    rows = max(0, max(a.y, b.y) - min(a.y + a.h, b.y + b.h))
    columns = max(0, max(a.x, b.x) - min(a.x + a.w, b.x + b.w))
    return rows <= _NEAR_ROWS * h and columns <= _NEAR_COLUMNS * h


def _phone_hits(words: Sequence[OcrWord], max_lines: int) -> list[tuple[int, ...]]:
    """Lines that hold a number; then numbers written over several neighbouring lines (read from
    the lines no number was found in, so a number of its own line is never mixed with its
    neighbours' digits)."""
    hits = [(i,) for i, w in enumerate(words) if phone_spans(w.text)]
    own = {i for (i,) in hits}
    run: list[int] = []

    def read_run() -> None:
        if len(run) >= 2:
            text, starts = "", []
            for i in run:
                starts.append(len(text))
                text += words[i].text + " "
            for start, end, _ in phone_spans(text):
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
    """The boxes to suggest for the lines the OCR read (image size in the OCR's pixels)."""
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
