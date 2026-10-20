import io
import re
import statistics
from dataclasses import asdict, dataclass, field
from typing import Any

from PIL import Image, ImageChops, ImageOps, ImageStat
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ocr import dates_in_text, plain_text
from app.services.settings import get_setting

FORENSICS_VERSION = "forensics@v1"
SIGN_CODES = ("clock_before_messages", "line_compressed_differently", "not_a_screen_ratio")
ELA_PREFIX = "forensics"
_TIME = re.compile(r"(?<!\d)([01]?\d|2[0-3])\s?[:h]\s?([0-5]\d)(?!\d)\s*(am|pm)?", re.IGNORECASE)


@dataclass(frozen=True)
class Params:
    status_bar_share: float
    clock_tolerance_minutes: int
    day_words: tuple[str, ...]
    ela_qualities: tuple[int, ...]
    ela_factor: float
    ela_min_level: float
    ela_min_lines: int
    ela_heat_gain: float
    screen_ratios: tuple[float, ...]
    ratio_tolerance: float
    screenshot_kinds: tuple[str, ...]


@dataclass
class Sign:
    code: str
    params: dict[str, Any] = field(default_factory=dict)
    words: list[str] = field(default_factory=list)


@dataclass
class Result:
    signs: list[Sign]
    lines: list[dict[str, Any]]
    heat: bytes | None
    ratio: float | None
    ela_quality: int | None = None

    def as_json(self, heat_key: str | None) -> dict[str, Any]:
        return {
            "version": FORENSICS_VERSION,
            "signs": [asdict(s) for s in self.signs],
            "lines": self.lines,
            "ratio": self.ratio,
            "ela_quality": self.ela_quality,
            "ela_key": heat_key,
        }


async def load_params(session: AsyncSession) -> Params:
    async def get(key: str) -> Any:
        return await get_setting(session, key)

    return Params(
        status_bar_share=float(await get("forensics_status_bar_share")),
        clock_tolerance_minutes=int(await get("forensics_clock_tolerance_minutes")),
        day_words=tuple(str(w) for w in await get("forensics_day_words")),
        ela_qualities=tuple(int(q) for q in await get("forensics_ela_qualities")),
        ela_factor=float(await get("forensics_ela_factor")),
        ela_min_level=float(await get("forensics_ela_min_level")),
        ela_min_lines=int(await get("forensics_ela_min_lines")),
        ela_heat_gain=float(await get("forensics_ela_heat_gain")),
        screen_ratios=tuple(float(r) for r in await get("forensics_screen_ratios")),
        ratio_tolerance=float(await get("forensics_ratio_tolerance")),
        screenshot_kinds=tuple(str(k) for k in await get("forensics_screenshot_kinds")),
    )


def times_in(text: str) -> list[int]:
    out = []
    for h, m, half in _TIME.findall(text):
        hour = int(h)
        if half and half.lower() == "pm" and hour < 12:
            hour += 12
        if half and half.lower() == "am" and hour == 12:
            hour = 0
        out.append(hour * 60 + int(m))
    return out


def _label(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _has_word(plain: str, word: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(plain_text(word))}(?!\w)", plain) is not None


def _centre_y(word: dict) -> float:
    _, y, _, h = word["box"]
    return y + h / 2


def clock_sign(words: list[dict], height: int, p: Params) -> Sign | None:
    band = height * p.status_bar_share
    top = [w for w in words if _centre_y(w) <= band]
    below = [w for w in words if _centre_y(w) > band]
    clock = next((t for w in top for t in times_in(w["text"])), None)
    if clock is None:
        return None
    for w in below:
        text = w["text"]
        plain = plain_text(text)
        if dates_in_text(text) or any(_has_word(plain, d) for d in p.day_words if d):
            return None
    stamps = [(t, w["id"]) for w in below for t in times_in(w["text"])]
    if not stamps:
        return None
    latest, latest_word = max(stamps)
    if latest - clock <= p.clock_tolerance_minutes:
        return None
    clock_word = next(w["id"] for w in top if times_in(w["text"]))
    return Sign(
        "clock_before_messages",
        {"clock": _label(clock), "latest": _label(latest), "minutes": latest - clock},
        [clock_word, latest_word],
    )


def _levels(lum: Image.Image, rgb: Image.Image, words: list[dict], quality: int):
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=quality)
    diff = ImageChops.difference(lum, Image.open(io.BytesIO(buf.getvalue())).convert("L"))
    levels: dict[str, float] = {}
    for w in words:
        x, y, bw, bh = (int(v) for v in w["box"])
        crop = diff.crop((x, y, min(diff.width, x + bw), min(diff.height, y + bh)))
        if crop.width and crop.height:
            levels[str(w["id"])] = round(ImageStat.Stat(crop).mean[0], 2)
    return diff, levels


def _contrast(levels: dict[str, float]) -> float:
    if not levels:
        return 0.0
    median = statistics.median(levels.values())
    return max(levels.values()) / median if median > 0.05 else 0.0


def ela(
    img: Image.Image, words: list[dict], p: Params
) -> tuple[bytes, dict[str, float], int | None]:
    rgb = img.convert("RGB")
    lum = rgb.convert("L")
    best: tuple[float, Image.Image | None, dict[str, float], int | None] = (-1.0, None, {}, None)
    for quality in p.ela_qualities:
        diff, levels = _levels(lum, rgb, words, quality)
        contrast = _contrast(levels)
        if contrast > best[0]:
            best = (contrast, diff, levels, quality)
    _, diff, levels, quality = best
    if diff is None:
        return b"", {}, None
    heat = diff.point(lambda v: min(255, int(v * p.ela_heat_gain)))
    out = io.BytesIO()
    ImageOps.colorize(heat, black="black", white="white", mid="#ff4d57").save(out, format="PNG")
    return out.getvalue(), levels, quality


def ela_sign(levels: dict[str, float], p: Params) -> Sign | None:
    if len(levels) < p.ela_min_lines:
        return None
    median = statistics.median(levels.values())
    bar = max(p.ela_min_level, p.ela_factor * median)
    odd = sorted((lvl, wid) for wid, lvl in levels.items() if lvl > bar)
    if not odd:
        return None
    return Sign(
        "line_compressed_differently",
        {
            "lines": len(odd),
            "level": odd[-1][0],
            "median": round(median, 2),
            "factor": round(odd[-1][0] / median, 1) if median else None,
        },
        [wid for _, wid in reversed(odd)],
    )


def screen_ratio(width: int, height: int) -> float:
    return round(max(width, height) / min(width, height), 3)


def ratio_sign(width: int, height: int, kind: str, p: Params) -> Sign | None:
    if kind not in p.screenshot_kinds or not width or not height:
        return None
    ratio = screen_ratio(width, height)
    if any(abs(ratio - r) <= p.ratio_tolerance for r in p.screen_ratios):
        return None
    return Sign("not_a_screen_ratio", {"width": width, "height": height, "ratio": ratio})


def analyse(img: Image.Image, words: list[dict], kind: str, p: Params) -> Result:
    boxed = [w for w in words if isinstance(w.get("box"), list) and len(w["box"]) == 4]
    heat, levels, quality = ela(img, boxed, p)
    signs = [
        s
        for s in (
            clock_sign(boxed, img.height, p),
            ela_sign(levels, p),
            ratio_sign(img.width, img.height, kind, p),
        )
        if s is not None
    ]
    lines = [{"id": wid, "level": lvl} for wid, lvl in levels.items()]
    return Result(signs, lines, heat or None, screen_ratio(img.width, img.height), quality)


def heat_key(evidence_id: Any) -> str:
    return f"{ELA_PREFIX}/{evidence_id}/ela.png"


def facts_of(fields: dict | None) -> dict[str, Any] | None:
    found = (fields or {}).get("forensics")
    return found if isinstance(found, dict) else None


def signs_of(fields: dict | None) -> list[dict[str, Any]]:
    found = facts_of(fields) or {}
    return [
        s for s in found.get("signs") or [] if isinstance(s, dict) and s.get("code") in SIGN_CODES
    ]
