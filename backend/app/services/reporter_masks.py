import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence, Redaction
from app.models.users import User
from app.services.settings import get_setting

PRECISION = 4
EDGE = 1e-6
AUTOMATIC_SOURCES = ("face_detector", "ocr", "ai")


class EvidenceAttachedError(AppError):
    status_code = 409
    code = "evidence_attached"


@dataclass(frozen=True)
class Box:
    x: float
    y: float
    w: float
    h: float


@dataclass(frozen=True)
class Suggestion:
    kind: str
    source: str
    box: Box
    confidence: float | None


@dataclass
class MaskSuggestions:
    evidence: Evidence
    suggestions: list[Suggestion]
    boxes: list[Box]


def proposed(ev: Evidence) -> list[dict[str, Any]]:
    return [b for b in ev.reporter_masks or [] if b.get("decision") is None]


def to_box(raw: dict[str, Any]) -> Box:
    return Box(float(raw["x"]), float(raw["y"]), float(raw["w"]), float(raw["h"]))


def to_pixels(raw: dict[str, Any], width: int, height: int) -> tuple[int, int, int, int]:
    x = min(round(raw["x"] * width), width - 1)
    y = min(round(raw["y"] * height), height - 1)
    w = max(1, min(round(raw["w"] * width), width - x))
    h = max(1, min(round(raw["h"] * height), height - y))
    return x, y, w, h


class ReporterMaskService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def _own(self, user: User, evidence_id: uuid.UUID, lock: bool = False) -> Evidence:
        ev = await self.s.get(Evidence, evidence_id, with_for_update=lock)
        if ev is None or ev.uploader_user_id != user.id or ev.status != "uploaded":
            raise NotFoundError("evidence not found")
        return ev

    @staticmethod
    def _require_image(ev: Evidence) -> None:
        if not ev.mime.startswith("image/"):
            raise ValidationFailedError("only an image can be masked", code="not_an_image")

    async def suggestions(self, user: User, evidence_id: uuid.UUID) -> MaskSuggestions:
        ev = await self._own(user, evidence_id)
        self._require_image(ev)
        out: list[Suggestion] = []
        if ev.width and ev.height:
            rows = await self.s.scalars(
                select(Redaction)
                .where(
                    Redaction.evidence_id == ev.id,
                    Redaction.source.in_(AUTOMATIC_SOURCES),
                    Redaction.status == "suggested",
                )
                .order_by(Redaction.y, Redaction.x)
            )
            for r in rows:
                box = Box(
                    round(min(r.x / ev.width, 1.0), PRECISION),
                    round(min(r.y / ev.height, 1.0), PRECISION),
                    round(min(r.w / ev.width, 1.0), PRECISION),
                    round(min(r.h / ev.height, 1.0), PRECISION),
                )
                out.append(Suggestion(r.kind, r.source, box, r.confidence))
        return MaskSuggestions(ev, out, [to_box(b) for b in ev.reporter_masks or []])

    async def set_boxes(self, user: User, evidence_id: uuid.UUID, boxes: list[Box]) -> list[Box]:
        ev = await self._own(user, evidence_id, lock=True)
        self._require_image(ev)
        if ev.entry_id is not None:
            raise EvidenceAttachedError(
                "this file is already part of a claim: its masks can't change any more"
            )
        limit = int(await get_setting(self.s, "reporter_masks_max_boxes"))
        if len(boxes) > limit:
            raise ValidationFailedError(f"{limit} zones at most", code="too_many_boxes")
        clean = []
        for b in boxes:
            x, y, w, h = (round(v, PRECISION) for v in (b.x, b.y, b.w, b.h))
            inside = (
                x >= 0 and y >= 0 and w > 0 and h > 0 and x + w <= 1 + EDGE and y + h <= 1 + EDGE
            )
            if not inside:
                raise ValidationFailedError("a zone is outside the image", code="invalid_box")
            clean.append({"x": x, "y": y, "w": w, "h": h})
        ev.reporter_masks = clean or None
        await self.s.flush()
        return [to_box(b) for b in clean]
