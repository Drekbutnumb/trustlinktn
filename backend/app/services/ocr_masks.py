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

LABELS = ("phone", "email", "handle", "address")
NAME = "name"
ALL_LABELS = (*LABELS, NAME)
LABEL_KIND = {"phone": "phone", "email": "other", "handle": "name", "address": "address"}
_KIND_LABEL = {kind: label for label, kind in LABEL_KIND.items()}
_AI_KIND_LABEL = {"name": NAME}

_EMAIL = re.compile(r"(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{2,63})+")
_LABEL_WORDS_BEFORE = 2
_NEAR_ROWS = 1.5
_NEAR_COLUMNS = 4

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
_GROUPS = re.compile(
    r"(?<![\d+])(?:(?:\+|00)\s?216[\s.\-]?)?"
    r"\d{2}(?P<sep>[ .\-/])\d{2,3}(?:(?P=sep)\d{2,3}){2}(?!\d)"
)
_DOUBLE = re.compile(r"([^\W\d_])\1+")
_NAME_SEPARATOR = re.compile(r"\s*[:：\-–—=]\s*")
_WORD_EDGE = string.punctuation + "«»“”‘’…·•✓✔✅☑"


@dataclass(frozen=True)
class MaskProposal:
    label: str
    kind: str
    box: Box
    lines: tuple[int, ...]
    source: str = "ocr"


@dataclass(frozen=True)
class MaskRules:
    labels: frozenset[str]
    margin: int
    phone_max_lines: int
    strong: tuple[str, ...]
    weak: tuple[str, ...]
    address_labels: tuple[str, ...]
    fillers: tuple[str, ...] = ()
    name_labels: tuple[str, ...] = ()
    name_fillers: tuple[str, ...] = ()
    first_names: frozenset[str] = frozenset()
    particles: frozenset[str] = frozenset()
    name_min_length: int = 3
    name_line_max_words: int = 4
    header_share: float = 0.2


def label_of(source: str, kind: str) -> str | None:
    if source == "ocr":
        return _KIND_LABEL.get(kind)
    if source == "ai":
        return _AI_KIND_LABEL.get(kind)
    return None


def _words(value: object) -> tuple[str, ...]:
    items = value if isinstance(value, list) else []
    return tuple(dict.fromkeys(p for w in items if isinstance(w, str) and (p := plain_text(w))))


def name_fold(text: str | None) -> str:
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


def ocr_digits(text: str) -> str:

    def fix(m: re.Match) -> str:
        group = m.group(0)
        digits = sum(ch.isdigit() for ch in group)
        alike = sum(ch in _LOOKALIKES for ch in group)
        if digits and alike and digits + alike == len(group) and digits >= alike:
            return group.translate(_LOOKALIKE_TABLE)
        return group

    return _DIGIT_RUN.sub(fix, text)


def line_phone_spans(text: str | None) -> list[tuple[int, int, str]]:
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


def _email_hits(words: Sequence[OcrWord]) -> list[tuple[int, ...]]:
    return [(i,) for i, w in enumerate(words) if _EMAIL.search(w.text)]


def _handle_hits(words: Sequence[OcrWord]) -> list[tuple[int, ...]]:
    return [
        (i,)
        for i, w in enumerate(words)
        if any(re.search(r"[^\W\d]", h[1:]) for h in handles_in_text(w.text))
    ]


def _find(word: str, text: str) -> re.Match | None:
    return re.search(rf"(?<!\w){re.escape(word)}(?!\w)", text)


def _address_line(text: str, rules: MaskRules) -> str | None:
    text = " ".join(re.sub(r"[\W_]+", " ", text).split())
    for word in rules.address_labels:
        m = _find(word, text)
        if m and len(text[: m.start()].split()) <= _LABEL_WORDS_BEFORE:
            rest = " ".join(w for w in text[m.end() :].split() if w not in rules.fillers)
            return "line" if len(rest) >= 3 else "label_only"
    for word in rules.strong:
        m = _find(word, text)
        if m and text[m.end() :].strip():
            return "line"
    if any(ch.isdigit() for ch in text):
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
        return None
    scores = [b.confidence for b in boxes if b.confidence is not None]
    return Box(x0, y0, x1 - x0, y1 - y0, min(scores) if scores else None)


def propose(
    words: Sequence[OcrWord], width: int, height: int, rules: MaskRules
) -> list[MaskProposal]:
    found: dict[tuple[int, ...], str] = {}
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


def name_keys(
    names: Iterable[str | None], rules: MaskRules, *, parts: bool = True
) -> set[tuple[str, ...]]:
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
    covered: set[int] = set()
    for key in keys:
        n = len(key)
        for i in range(len(tokens) - n + 1):
            if tuple(tokens[i : i + n]) == key:
                covered.update(range(i, i + n))
    return covered


def _line_words(text: str) -> list[str]:
    return [w for w in (raw.strip(_WORD_EDGE) for raw in text.split()) if w]


def _is_name_word(word: str) -> bool:
    body = word.replace("'", "").replace("-", "").replace(".", "")
    return bool(body) and body.isalnum() and any(ch.isalpha() for ch in body)


def _capitalised(word: str) -> bool:
    first = word[0]
    return not (first.isascii() and first.isalpha()) or first.isupper()


def _name_shaped(word: OcrWord, height: int, rules: MaskRules, kept: set[tuple[str, ...]]) -> bool:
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
    plain = " ".join(plain_text(text).split())
    for label in rules.name_labels:
        m = _find(label, plain)
        if m is None or len(plain[: m.start()].split()) > _LABEL_WORDS_BEFORE:
            continue
        rest = plain[m.end() :]
        while True:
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
