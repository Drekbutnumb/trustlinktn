import logging
import re
import threading
import unicodedata
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from pathlib import Path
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


OCR_MODELS = Path(__file__).resolve().parents[1] / "assets" / "models" / "ocr"
OCR_PARTS = (
    ("Det", "ch_PP-OCRv4_det_infer.onnx"),
    ("Cls", "ch_ppocr_mobile_v2.0_cls_infer.onnx"),
    ("Rec", "ch_PP-OCRv4_rec_infer.onnx"),
)


SAME_LINE_PX = 10
MAX_SIDE_PX = 2000


def line_scale(width: int, height: int) -> float:
    longest = max(width, height)
    if longest <= MAX_SIDE_PX:
        return 1.0
    resized = round(int(height * MAX_SIDE_PX / longest) / 32) * 32
    return resized / height


def reading_order(lines: list, scale: float = 1.0) -> list:
    def corner(line):
        x, y = line[0][0][0], line[0][0][1]
        return round(float(y) * scale, 2), round(float(x) * scale, 2)

    ordered = sorted(lines, key=corner)
    for i in range(len(ordered) - 1):
        for j in range(i, -1, -1):
            top, below = corner(ordered[j]), corner(ordered[j + 1])
            if abs(below[0] - top[0]) < SAME_LINE_PX and below[1] < top[1]:
                ordered[j], ordered[j + 1] = ordered[j + 1], ordered[j]
            else:
                break
    return ordered


def rapid_params(engine_type: Any, threads: int) -> dict[str, Any]:
    from rapidocr import ModelType, OCRVersion

    params: dict[str, Any] = {
        "Global.log_level": "warning",
        "Global.text_score": 0.0,
        "Global.max_side_len": MAX_SIDE_PX,
    }
    for part, name in OCR_PARTS:
        params[f"{part}.engine_type"] = engine_type
        params[f"{part}.model_path"] = str(OCR_MODELS / name)
        params[f"{part}.ocr_version"] = OCRVersion.PPOCRV4
        params[f"{part}.model_type"] = ModelType.MOBILE
    if threads:
        params["EngineConfig.openvino.inference_num_threads"] = threads
        params["EngineConfig.onnxruntime.intra_op_num_threads"] = threads
        params["EngineConfig.onnxruntime.inter_op_num_threads"] = threads
    return params


class RapidOcr:
    name = "rapid"

    def __init__(self, min_score: float = 0.5):
        self.min_score = min_score
        self._engine = None
        self.backend: str | None = None
        self._lock = threading.Lock()

    def _build(self, backend: str):
        from rapidocr import EngineType, RapidOCR

        kind = EngineType.OPENVINO if backend == "openvino" else EngineType.ONNXRUNTIME
        engine = RapidOCR(params=rapid_params(kind, get_settings().model_threads))
        self._engine, self.backend = engine, backend
        return engine

    def _fallback(self, exc: BaseException):
        logger.warning("OpenVINO OCR engine unavailable (%r): using onnxruntime", exc)
        return self._build("onnxruntime")

    def _get(self):
        if self._engine is None:
            try:
                self._build("openvino")
            except Exception as exc:
                self._fallback(exc)
        return self._engine

    def _run(self, rgb: Image.Image):
        engine = self._get()
        try:
            return engine(rgb)
        except Exception as exc:
            if self.backend != "openvino":
                raise
            return self._fallback(exc)(rgb)

    def read(self, img: Image.Image) -> list[OcrWord]:
        rgb = img.convert("RGB")
        with self._lock:
            out = self._run(rgb)
        if not out.txts:
            return []
        lines = list(zip(out.boxes, out.txts, out.scores, strict=True))
        ordered = reading_order(lines, line_scale(*rgb.size))
        return words_from_lines(ordered, self.min_score)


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
        from app.services import ocr_paddle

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


_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "0123456789" * 2)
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
_MONTH_FIRST_DATE = re.compile(
    r"(?<![a-z])([a-z]{3,9})\.?\s*(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(\d{4})(?!\d)"
)


def _ascii(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.translate(_DIGITS).casefold())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def _without_dates(text: str) -> str:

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
        candidate = digits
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
    if not text:
        return []
    found: list[tuple[int, int, str]] = []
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
    return list(dict.fromkeys(phone for _, _, phone in phone_spans(text)))


def _valid_date(y: int, m: int, d: int) -> date | None:
    if y < 100:
        y += 2000
    try:
        return date(y, m, d)
    except ValueError:
        return None


def dates_in_text(text: str | None, default_year: int | None = None) -> list[date]:
    if not text:
        return []
    clean = _ascii(text)
    found: dict[date, None] = {}
    for y, m, d in _ISO_DATE.findall(clean):
        if (v := _valid_date(int(y), int(m), int(d))) is not None:
            found[v] = None
    for d, m, y in _NUMERIC_DATE.findall(_ISO_DATE.sub(" ", clean)):
        day, month = int(d), int(m)
        if month > 12 and day <= 12:
            day, month = month, day
        if (v := _valid_date(int(y), month, day)) is not None:
            found[v] = None
    for d, word, y in _WORD_DATE.findall(clean):
        month = _MONTHS.get(word) or _MONTHS.get(word[:4]) or _MONTHS.get(word[:3])
        year = int(y) if y else default_year
        if month and year and (v := _valid_date(year, month, int(d))) is not None:
            found[v] = None
    for word, d, y in _MONTH_FIRST_DATE.findall(clean):
        month = _MONTHS.get(word) or _MONTHS.get(word[:4]) or _MONTHS.get(word[:3])
        if month and (v := _valid_date(int(y), month, int(d))) is not None:
            found[v] = None
    return list(found)


_CONFUSABLE = str.maketrans({"0": "o", "1": "l", "i": "l", "|": "l"})


def fold(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"[^a-z0-9]", "", _ascii(text).translate(_CONFUSABLE))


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
_BEFORE = ("tnd", "eur", "usd", "€", "$")


def _alternatives(words) -> str:
    return "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))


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
    currency: str | None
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
    if not text:
        return []
    clean = _ascii(text)
    found: dict[tuple[Decimal, str | None], Amount] = {}
    matches = [(m.group(1), m.group(2), m.group(0)) for m in _AMOUNT_AFTER.finditer(clean)]
    matches += [(m.group(2), m.group(1), m.group(0)) for m in _AMOUNT_BEFORE.finditer(clean)]
    for number, currency, written in matches:
        if (value := _decimal(number)) is not None:
            code = _CURRENCIES[currency]
            found.setdefault((value, code), Amount(value, code, written))
    return list(found.values())


def parse_amount(value: Any) -> Amount | None:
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
    if not text:
        return []
    return list(dict.fromkeys("@" + h.rstrip(".") for h in _HANDLE.findall(_ascii(text))))


def links_in_text(text: str | None) -> list[str]:
    if not text:
        return []
    return list(dict.fromkeys(m.rstrip(".,;:!?") for m in _LINK.findall(text)))


READING_LISTS = ("phones", "handles", "links", "dates", "amounts")


def plain_text(text: str | None) -> str:
    return _ascii(text or "")


def merged_text(ai_text: str | None, local_text: str | None) -> str | None:
    texts = [t.strip() for t in (ai_text, local_text) if t and t.strip()]
    if len(texts) == 2 and fold(texts[0]) == fold(texts[1]):
        texts = texts[:1]
    return "\n\n".join(texts) or None


def _external(fields: dict | None) -> dict:
    reading = (fields or {}).get("reading")
    external = reading.get("external") if isinstance(reading, dict) else None
    return external if isinstance(external, dict) else {}


def reading_text(ocr_text: str | None, fields: dict | None) -> str:
    external = _external(fields)
    lines = [ocr_text or ""]
    for key in READING_LISTS:
        items = external.get(key)
        if isinstance(items, list):
            lines += [str(i) for i in items if isinstance(i, str | int | float)]
    return "\n".join(line for line in lines if line)


def reading_amounts(ocr_text: str | None, fields: dict | None) -> list[Amount]:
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
    text = reading_text(ocr_text, fields)
    return {
        "phones": phones_in_text(text),
        "handles": handles_in_text(text),
        "links": links_in_text(text),
        "dates": [d.isoformat() for d in dates_in_text(text)],
        "amounts": [a.as_json() for a in reading_amounts(ocr_text, fields)],
    }
