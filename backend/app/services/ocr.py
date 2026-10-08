"""OCR behind one interface. Engine picked by OCR_ENGINE:

- "rapid" (default, also "rapidocr"): RapidOCR (PaddleOCR PP-OCRv4 models on ONNX
  Runtime, CPU, loaded once on first use). Reads Latin letters and digits well: phone
  numbers, handles, links, dates, amounts. Arabic script is not read, and it often drops
  the spaces between words.
- "paddle" (also "paddleocr"): PaddleOCR itself (services/ocr_paddle.py), PP-OCRv5 with
  the Arabic recognizer by default: Arabic script, Latin letters with French accents and
  digits on one line. Optional install (`uv sync --extra ocr-paddle`); when the package is
  missing, or its models can't load, RapidOCR is used with a logged warning, so the
  evidence pipeline always reads. Comparison: scripts/ocr_benchmark.py, docs/ocr-benchmark.md.
- "none": no OCR.

Each "word" is one detected text line with its box (display orientation), so a moderator
can blur exactly that box; every engine gives the same shape (`words_from_lines`). Plus the
text helpers the evidence checks use on OCR output:
phone numbers (E.164), dates (day first, like in Tunisia), money amounts, @handles, links
and a fuzzy fold for handles.

When an external vision model also read the image (evidence processing, prompt
"evidence_read"), both readings are kept: evidence.ocr_text holds the AI text first (the
better reader, Arabic script included) then the local OCR text, and
extracted_fields["reading"] holds the AI's lists and the merged facts. `reading_text()`
and `reading_amounts()` give the checks everything read from one file.
Evidence text is data: nothing here ever interprets it as instructions.
"""

import logging
import re
import threading
import unicodedata
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from typing import Any, Protocol

from PIL import Image

from app.core.config import get_settings
from app.services.identity.normalize import NormalizationError, normalize_phone
from app.services.imaging import Box

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class OcrWord:
    id: str
    text: str
    box: Box


class OcrEngine(Protocol):
    name: str

    def read(self, img: Image.Image) -> list[OcrWord]: ...


def words_from_lines(
    lines: Iterable[tuple[Sequence[Sequence[float]], Any, Any]], min_score: float
) -> list[OcrWord]:
    """An engine's lines (corner points, text, score) -> the stored word shape: the text with
    single spaces, the upright box around the points (clipped at 0), the score rounded to 3
    places, ids w0, w1... in the engine's order. Empty, low-score or flat lines are dropped."""
    words = []
    for points, text, score in lines:
        text = " ".join(str(text).split())
        if not text or float(score) < min_score:
            continue
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        x, y = max(0, int(min(xs))), max(0, int(min(ys)))
        w, h = int(max(xs)) - x, int(max(ys)) - y
        if w <= 0 or h <= 0:
            continue
        box = Box(x, y, w, h, round(float(score), 3))
        words.append(OcrWord(id=f"w{len(words)}", text=text, box=box))
    return words


class NoOcr:
    name = "none"

    def read(self, img: Image.Image) -> list[OcrWord]:
        return []


class RapidOcr:
    """RapidOCR, lazy-loaded once per process. Calls are serialized (one model)."""

    name = "rapid"

    def __init__(self, min_score: float = 0.5):
        self.min_score = min_score
        self._engine = None
        self._lock = threading.Lock()

    def _get(self):
        if self._engine is None:
            from rapidocr_onnxruntime import RapidOCR  # heavy import: only when used

            self._engine = RapidOCR()
        return self._engine

    def read(self, img: Image.Image) -> list[OcrWord]:
        rgb = img.convert("RGB")
        with self._lock:
            result, _ = self._get()(rgb)
        return words_from_lines(result or [], self.min_score)


# OCR_ENGINE values -> engine (the short names are the stored `engine` of a reading).
ENGINE_NAMES = {
    "rapid": "rapid",
    "rapidocr": "rapid",
    "paddle": "paddle",
    "paddleocr": "paddle",
    "none": "none",
}


@lru_cache
def get_ocr_engine() -> OcrEngine:
    settings = get_settings()
    engine = ENGINE_NAMES.get(settings.ocr_engine.strip().lower())
    if engine is None:
        raise RuntimeError(f"unknown OCR engine: {settings.ocr_engine}")
    if engine == "none":
        return NoOcr()
    if engine == "paddle":
        from app.services import ocr_paddle  # imports PaddleOCR only on the first read

        if ocr_paddle.available():
            return ocr_paddle.PaddleOcr(
                det_model=settings.ocr_paddle_det_model,
                rec_model=settings.ocr_paddle_rec_model,
                det_max_side=settings.ocr_paddle_det_max_side,
                mkldnn=settings.ocr_paddle_mkldnn,
                fallback=RapidOcr(),
            )
        logger.warning(
            "OCR_ENGINE=%s but PaddleOCR is not installed (uv sync --extra ocr-paddle): "
            "using RapidOCR",
            settings.ocr_engine,
        )
    return RapidOcr()


# ---------- text helpers (OCR output) ----------

# Arabic-Indic (U+0660..) and Extended/Persian (U+06F0..) digits -> ASCII.
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "0123456789" * 2)
# Letters may touch the number: OCR often drops spaces ("Tel+21698765432").
_PHONE = re.compile(r"(?<![\d+])(?:\+|00)?\d[\d \t().\-]{6,18}\d(?!\d)")
_NUMERIC_DATE = re.compile(r"(?<!\d)(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})(?!\d)")
_ISO_DATE = re.compile(r"(?<!\d)(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})(?!\d)")
_MONTHS = {
    "jan": 1,
    "janv": 1,
    "janvier": 1,
    "january": 1,
    "feb": 2,
    "fev": 2,
    "fevr": 2,
    "fevrier": 2,
    "february": 2,
    "mar": 3,
    "mars": 3,
    "march": 3,
    "apr": 4,
    "avr": 4,
    "avril": 4,
    "april": 4,
    "mai": 5,
    "may": 5,
    "jun": 6,
    "juin": 6,
    "june": 6,
    "jul": 7,
    "juil": 7,
    "juillet": 7,
    "july": 7,
    "aug": 8,
    "aou": 8,
    "aout": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "septembre": 9,
    "september": 9,
    "oct": 10,
    "octobre": 10,
    "october": 10,
    "nov": 11,
    "novembre": 11,
    "november": 11,
    "dec": 12,
    "decembre": 12,
    "december": 12,
}
_WORD_DATE = re.compile(r"(?<!\d)(\d{1,2})(?:er)?\s+([a-z]{3,9})\.?(?:\s+(\d{4}))?(?!\d)")


def _ascii(text: str) -> str:
    """Lowercase, no accents, ASCII digits."""
    decomposed = unicodedata.normalize("NFKD", text.translate(_DIGITS).casefold())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def _without_dates(text: str) -> str:
    """Dates look like phone numbers ("2026-09-12" = 8 digits): blank real dates first."""

    def blank(m: re.Match, iso: bool) -> str:
        a, b, c = (int(g) for g in m.groups())
        valid = _valid_date(a, b, c) if iso else (_valid_date(c, b, a) or _valid_date(c, a, b))
        return " " * len(m.group(0)) if valid else m.group(0)

    text = _ISO_DATE.sub(lambda m: blank(m, True), text)
    return _NUMERIC_DATE.sub(lambda m: blank(m, False), text)


def _as_phone(digits: str, international: bool) -> str | None:
    if international:
        digits = digits[2:] if digits.startswith("00") else digits
        candidate = f"+{digits}" if len(digits) >= 10 else None
    elif len(digits) == 8:
        candidate = digits  # national Tunisian number
    elif len(digits) == 11 and digits.startswith("216"):
        candidate = f"+{digits}"
    else:
        candidate = None
    if candidate is None:
        return None
    try:
        return normalize_phone(candidate)
    except NormalizationError:
        return None


def phone_spans(text: str | None) -> list[tuple[int, int, str]]:
    """Every phone number written in the text, as (start, end, E.164) with the character range it
    occupies in `text` (a number written twice appears twice). Digit groups are read greedily
    (longest valid number first), so "22 123 456 85 DT" still finds the number and
    "+216 22 123 456" isn't also read as "21622123"."""
    if not text:
        return []
    found: list[tuple[int, int, str]] = []
    # Digits and blanked dates keep the length, so the ranges are the original text's.
    for m in _PHONE.finditer(_without_dates(text.translate(_DIGITS))):
        run = m.group(0)
        groups = list(re.finditer(r"\d+", run))
        prefixed = run.startswith(("+", "00"))
        i = 0
        while i < len(groups):
            best: tuple[int, str] | None = None
            acc = ""
            for j in range(i, len(groups)):
                acc += groups[j].group(0)
                if len(acc) > 15:
                    break
                if (phone := _as_phone(acc, prefixed and i == 0)) is not None:
                    best = (j, phone)
            if best is None:
                i += 1
                continue
            start = m.start() + (0 if i == 0 and prefixed else groups[i].start())
            found.append((start, m.start() + groups[best[0]].end(), best[1]))
            i = best[0] + 1
    return found


def phones_in_text(text: str | None) -> list[str]:
    """Phone numbers written in any common way ("+216 22 123 456", "22.123.456",
    "0021622123456", Arabic-Indic digits) -> unique E.164 numbers, in order.
    8 digits = a Tunisian number; longer ones need 216, + or 00 in front (see phone_spans)."""
    return list(dict.fromkeys(phone for _, _, phone in phone_spans(text)))


def _valid_date(y: int, m: int, d: int) -> date | None:
    if y < 100:
        y += 2000
    try:
        return date(y, m, d)
    except ValueError:
        return None


def dates_in_text(text: str | None, default_year: int | None = None) -> list[date]:
    """Dates in OCR text: 12/09/2026, 12-09-26, 2026-09-12, "12 sept 2026", "3 mai"
    (no year: default_year). Day first, as written in Tunisia and France."""
    if not text:
        return []
    clean = _ascii(text)
    found: dict[date, None] = {}
    for y, m, d in _ISO_DATE.findall(clean):
        if (v := _valid_date(int(y), int(m), int(d))) is not None:
            found[v] = None
    for d, m, y in _NUMERIC_DATE.findall(_ISO_DATE.sub(" ", clean)):
        day, month = int(d), int(m)
        if month > 12 and day <= 12:  # written month first (rare here)
            day, month = month, day
        if (v := _valid_date(int(y), month, day)) is not None:
            found[v] = None
    for d, word, y in _WORD_DATE.findall(clean):
        month = _MONTHS.get(word) or _MONTHS.get(word[:4]) or _MONTHS.get(word[:3])
        year = int(y) if y else default_year
        if month and year and (v := _valid_date(year, month, int(d))) is not None:
            found[v] = None
    return list(found)


_CONFUSABLE = str.maketrans({"0": "o", "1": "l", "i": "l", "|": "l"})


def fold(text: str | None) -> str:
    """For fuzzy "does this handle appear in the screenshot": lowercase, no accents,
    OCR look-alikes merged (0/o, 1/l/i), only letters and digits kept."""
    if not text:
        return ""
    return re.sub(r"[^a-z0-9]", "", _ascii(text).translate(_CONFUSABLE))


# ---------- amounts, handles, links ----------

_CURRENCIES = {
    "tnd": "TND",
    "dt": "TND",
    "d.t": "TND",
    "dinars": "TND",
    "dinar": "TND",
    "د.ت": "TND",
    "دت": "TND",
    "دينار": "TND",
    "دنانير": "TND",
    "eur": "EUR",
    "euros": "EUR",
    "euro": "EUR",
    "€": "EUR",
    "usd": "USD",
    "$": "USD",
}
_BEFORE = ("tnd", "eur", "usd", "€", "$")  # written before the number ("TND 89")


def _alternatives(words) -> str:
    return "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))


# 89 | 89.500 | 89,5 | 1 250,500 (TND has 3 decimals: millimes)
_NUM = r"\d{1,3}(?: \d{3})+(?:[.,]\d{1,3})?|\d+(?:[.,]\d{1,3})?"
_AMOUNT_AFTER = re.compile(rf"(?<![\d.,])({_NUM})\s?({_alternatives(_CURRENCIES)})(?![a-z])")
_AMOUNT_BEFORE = re.compile(rf"(?<![a-z])({_alternatives(_BEFORE)})\s?({_NUM})(?![\d.,]?\d)")
_BARE_NUMBER = re.compile(rf"\s*({_NUM})\s*")
_HANDLE = re.compile(r"(?<![\w@])@([a-z0-9_.]{2,30})")
_LINK = re.compile(
    r"(?:https?://|www\.)[^\s<>\"'()]+"
    r"|(?<![\w.])(?:m\.facebook|facebook|fb|instagram|tiktok|tayara|wa)\.(?:com|me|tn)/[^\s<>\"'()]+",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Amount:
    value: Decimal
    currency: str | None  # TND | EUR | USD; None = not written
    as_written: str

    def as_json(self) -> dict[str, Any]:
        return {
            "value": str(self.value.quantize(Decimal("0.001"))),
            "currency": self.currency,
            "as_written": self.as_written,
        }


def _decimal(number: str) -> Decimal | None:
    try:
        return Decimal(number.replace(" ", "").replace(",", "."))
    except InvalidOperation:
        return None


def amounts_in_text(text: str | None) -> list[Amount]:
    """Money amounts written with a currency: "89 DT", "89,500 dt", "1 250 TND",
    "TND 45", "150 dinars", "30 د.ت", "12 €". Bare numbers are not amounts."""
    if not text:
        return []
    clean = _ascii(text)  # also turns no-break spaces into spaces
    found: dict[tuple[Decimal, str | None], Amount] = {}
    matches = [(m.group(1), m.group(2), m.group(0)) for m in _AMOUNT_AFTER.finditer(clean)]
    matches += [(m.group(2), m.group(1), m.group(0)) for m in _AMOUNT_BEFORE.finditer(clean)]
    for number, currency, written in matches:
        if (value := _decimal(number)) is not None:
            code = _CURRENCIES[currency]
            found.setdefault((value, code), Amount(value, code, written))
    return list(found.values())


def parse_amount(value: Any) -> Amount | None:
    """One amount from the vision model's list ("89 DT", "89.5", 89.5)."""
    if isinstance(value, int | float) and not isinstance(value, bool):
        return Amount(Decimal(str(value)), None, str(value)) if value >= 0 else None
    if not isinstance(value, str):
        return None
    if found := amounts_in_text(value):
        return found[0]
    m = _BARE_NUMBER.fullmatch(_ascii(value))
    number = _decimal(m.group(1)) if m else None
    return Amount(number, None, value.strip()) if number is not None else None


def handles_in_text(text: str | None) -> list[str]:
    """@handles, lowercase, in order."""
    if not text:
        return []
    return list(dict.fromkeys("@" + h.rstrip(".") for h in _HANDLE.findall(_ascii(text))))


def links_in_text(text: str | None) -> list[str]:
    """Links (http(s)://, www., and bare social links like instagram.com/shop)."""
    if not text:
        return []
    return list(dict.fromkeys(m.rstrip(".,;:!?") for m in _LINK.findall(text)))


# ---------- the merged reading (local OCR + external vision model) ----------

READING_LISTS = ("phones", "handles", "links", "dates", "amounts")


def plain_text(text: str | None) -> str:
    """Lowercase, no accents, ASCII digits: the form words are matched in (street words, labels)."""
    return _ascii(text or "")


def merged_text(ai_text: str | None, local_text: str | None) -> str | None:
    """The text kept on the evidence: the AI's reading first (trusted more: it reads
    Arabic script and context), then the local OCR's, both kept."""
    texts = [t.strip() for t in (ai_text, local_text) if t and t.strip()]
    if len(texts) == 2 and fold(texts[0]) == fold(texts[1]):
        texts = texts[:1]
    return "\n\n".join(texts) or None


def _external(fields: dict | None) -> dict:
    reading = (fields or {}).get("reading")
    external = reading.get("external") if isinstance(reading, dict) else None
    return external if isinstance(external, dict) else {}


def reading_text(ocr_text: str | None, fields: dict | None) -> str:
    """Everything read from one file, for text searches (phones, dates, handles):
    evidence.ocr_text + the vision model's lists (one item per line)."""
    external = _external(fields)
    lines = [ocr_text or ""]
    for key in READING_LISTS:
        items = external.get(key)
        if isinstance(items, list):
            lines += [str(i) for i in items if isinstance(i, str | int | float)]
    return "\n".join(line for line in lines if line)


def reading_amounts(ocr_text: str | None, fields: dict | None) -> list[Amount]:
    """Amounts in the text read from one file + the vision model's amounts (it may list
    one without its currency). Same value: the one with a currency wins."""
    found: dict[Decimal, Amount] = {}
    raw = _external(fields).get("amounts")
    parsed = [parse_amount(a) for a in raw] if isinstance(raw, list) else []
    for amount in [*amounts_in_text(reading_text(ocr_text, fields)), *parsed]:
        if amount is None:
            continue
        known = found.get(amount.value)
        if known is None or (known.currency is None and amount.currency is not None):
            found[amount.value] = amount
    return list(found.values())


def reading_facts(ocr_text: str | None, fields: dict | None) -> dict[str, list]:
    """The merged facts stored with a reading (full dates only: a date without a year
    is resolved by the checks against the incident date)."""
    text = reading_text(ocr_text, fields)
    return {
        "phones": phones_in_text(text),
        "handles": handles_in_text(text),
        "links": links_in_text(text),
        "dates": [d.isoformat() for d in dates_in_text(text)],
        "amounts": [a.as_json() for a in reading_amounts(ocr_text, fields)],
    }
