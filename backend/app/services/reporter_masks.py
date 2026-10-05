"""The reporter hides parts of their own screenshot before sending (CLM-3, build map section 5).

The claim window opens a screenshot, shows the zones the system already proposes (faces, lines with
a phone number: the `redactions` rows the evidence pipeline made) and lets the reporter draw more.
What they draw is kept on the evidence (`Evidence.reporter_masks`, boxes as shares of the image:
x, y, w, h in 0..1, so no pixel size is needed while the image is still being processed).

It changes nothing public by itself. The reporter's boxes are only a PROPOSAL for the masked copy
of a public dispute: a moderator opens the file, sees them next to the automatic suggestions, and
adopts them (they become confirmed boxes of the moderator) or dismisses them
(services/redaction.py). Until then the file counts as not reviewed, so no masked copy is ever
published from them without a moderator. The original is never touched.

Only on the uploader's own image that is not attached to a claim yet.
"""

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence, Redaction
from app.models.users import User
from app.services.settings import get_setting

PRECISION = 4  # decimals kept: a box is a share of the image, not a pixel
EDGE = 1e-6  # float slack for a box that ends exactly on the image's edge
AUTOMATIC_SOURCES = ("face_detector", "ocr", "ai")


class EvidenceAttachedError(AppError):
    status_code = 409
    code = "evidence_attached"


@dataclass(frozen=True)
class Box:
    """A zone as shares of the image (0..1): x, y = top left corner, w, h = size."""

    x: float
    y: float
    w: float
    h: float


@dataclass(frozen=True)
class Suggestion:
    """A zone the system proposes (not decided by anyone yet)."""

    kind: str  # face | phone | name | address | rib | plate | other
    source: str  # face_detector | ocr | ai
    box: Box
    confidence: float | None


@dataclass
class MaskSuggestions:
    evidence: Evidence
    suggestions: list[Suggestion]
    boxes: list[Box]  # the reporter's own, as saved


def proposed(ev: Evidence) -> list[dict[str, Any]]:
    """The reporter's boxes no moderator decided on yet (the ones that wait for a review)."""
    return [b for b in ev.reporter_masks or [] if b.get("decision") is None]


def to_box(raw: dict[str, Any]) -> Box:
    return Box(float(raw["x"]), float(raw["y"]), float(raw["w"]), float(raw["h"]))


def to_pixels(raw: dict[str, Any], width: int, height: int) -> tuple[int, int, int, int]:
    """A box as shares of the image -> (x, y, w, h) in its pixels, always inside it."""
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
        # Someone else's file is unknown to you (404), same as everywhere in the evidence API.
        if ev is None or ev.uploader_user_id != user.id or ev.status != "uploaded":
            raise NotFoundError("evidence not found")
        return ev

    @staticmethod
    def _require_image(ev: Evidence) -> None:
        if not ev.mime.startswith("image/"):
            raise ValidationFailedError("only an image can be masked", code="not_an_image")

    async def suggestions(self, user: User, evidence_id: uuid.UUID) -> MaskSuggestions:
        """The zones already proposed on this image (faces, lines with a phone number: shares of
        the image, undecided only) and the reporter's own boxes. The image may still be in
        processing: the list is then empty and `processing_status` says so (try again)."""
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
        """Replace the reporter's boxes (an empty list clears them). Before the file is attached
        to a claim; afterwards only a moderator decides about masks."""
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
