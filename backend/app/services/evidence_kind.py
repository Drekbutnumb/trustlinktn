import re
from datetime import date, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Evidence
from app.services.forensics import facts_of
from app.services.ocr import reading_text
from app.services.settings import get_setting

PHOTO_KINDS = ("item_photo",)
TAKEN_KINDS = ("item_photo", "unboxing_video", "packing_video")
SCREENSHOT_TEXT_CHARS = 80
_EXIF_DATE = re.compile(r"(\d{4}):(\d{2}):(\d{2})")
_ISO_DATE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


def exif_tags(ev: Evidence) -> dict[str, Any]:
    tags = (ev.exif or {}).get("exif")
    return tags if isinstance(tags, dict) else {}


def has_camera_facts(ev: Evidence) -> bool:
    tags = exif_tags(ev)
    return bool(tags.get("Make") or tags.get("Model") or tags.get("DateTimeOriginal"))


def screen_shaped(ev: Evidence, ratios: tuple[float, ...], tolerance: float) -> bool:
    facts = facts_of(ev.extracted_fields) or {}
    ratio = facts.get("ratio")
    if not isinstance(ratio, int | float):
        if not ev.width or not ev.height:
            return False
        ratio = max(ev.width, ev.height) / min(ev.width, ev.height)
    return any(abs(float(ratio) - r) <= tolerance for r in ratios)


def looks_like(ev: Evidence, ratios: tuple[float, ...], tolerance: float) -> str | None:
    if not ev.mime.startswith("image/") or ev.processing_status != "done":
        return None
    if has_camera_facts(ev):
        return "photo"
    text = reading_text(ev.ocr_text, ev.extracted_fields) or ""
    wordy = len(text.strip()) >= SCREENSHOT_TEXT_CHARS
    return "screenshot" if wordy and screen_shaped(ev, ratios, tolerance) else "photo"


def taken_on(ev: Evidence) -> date | None:
    tags = exif_tags(ev)
    for key in ("DateTimeOriginal", "DateTimeDigitized"):
        if m := _EXIF_DATE.match(str(tags.get(key) or "")):
            return _day(*m.groups())
    created = (ev.exif or {}).get("created") if ev.mime.startswith("video/") else None
    if created and (m := _ISO_DATE.search(str(created))):
        return _day(*m.groups())
    return None


def _day(y: str, mo: str, d: str) -> date | None:
    try:
        found = date(int(y), int(mo), int(d))
    except ValueError:
        return None
    return found if 2000 <= found.year <= datetime.now().year + 1 else None


async def shape_of(session: AsyncSession, ev: Evidence) -> str | None:
    from app.services import product_photo

    if await product_photo.shows_no_product(session, ev):
        return "no_product"
    ratios = tuple(float(r) for r in await get_setting(session, "forensics_screen_ratios"))
    tolerance = float(await get_setting(session, "forensics_ratio_tolerance"))
    return looks_like(ev, ratios, tolerance)
