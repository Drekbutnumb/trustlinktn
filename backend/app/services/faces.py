"""Face suggestions: the one face detector of the app (evidence photos, the still frames of a
video, community pictures). Suggestions only: a moderator confirms or rejects every box.

Engine (setting `image_face_detector`):
- "yunet" (default): OpenCV's YuNet face detector (cv2.FaceDetectorYN) with the model file named
  by `image_face_model`, in app/assets/models (MIT licence, source and checksum in the README
  there). Its thresholds are settings rows: `image_face_score_min` (a box scoring under it is not
  suggested), `image_face_nms_iou` (of two boxes overlapping more than this, the weaker goes),
  `image_face_top_k` (candidates kept before that). The input size is set per picture; a
  picture longer than `image_face_max_side` is scaled down first and its boxes scaled back.
- "haar": OpenCV's Haar cascade, the detector before 2026-10-08. It is also the fallback when
  the model file is missing or does not load (logged once), when YuNet fails on one picture, or
  when the setting names an unknown engine: the demo never loses its face suggestions.

Boxes are in the picture's own pixels (EXIF rotation applied), clipped to it; a YuNet box
carries its score as `confidence`, a Haar box none.

The callers keep using imaging.detect_faces / imaging.find_faces (OpenCV runs on imaging's one
thread, with no database session). So a caller reads the settings rows first with
`await load_params(session)`; the values read last are used until the next read (settings rows
are the same for the whole process). Before any read: the defaults.
"""

import logging
import math
import threading
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.imaging import Box
from app.services.settings import default_of, get_setting

logger = logging.getLogger(__name__)

MODELS_DIR = Path(__file__).resolve().parents[1] / "assets" / "models"
ENGINES = ("yunet", "haar")
_MIN_SIDE = 16  # a smaller picture holds no face worth a box

# FaceParams field -> its settings row.
_KEYS = {
    "engine": "image_face_detector",
    "model": "image_face_model",
    "score_min": "image_face_score_min",
    "nms_iou": "image_face_nms_iou",
    "top_k": "image_face_top_k",
    "max_side": "image_face_max_side",
}


@dataclass(frozen=True)
class FaceParams:
    engine: str  # yunet | haar
    model: str  # a file name in MODELS_DIR
    score_min: float  # 0..1
    nms_iou: float  # 0..1
    top_k: int
    max_side: int  # px


def _number(field: str, raw: Any, kind: type, lo: float, hi: float):
    try:
        value = kind(raw)
    except (TypeError, ValueError, OverflowError):
        logger.warning("setting %s: %r is not a number, the default is used", _KEYS[field], raw)
        value = kind(default_of(_KEYS[field]))
    return kind(min(hi, max(lo, value)))


def build_params(values: dict[str, Any]) -> FaceParams:
    """FaceParams from raw setting values (by field name; a missing one = its default). A value
    out of range is brought back into it; one that is not a number gives way to the default."""
    raw = {f: values.get(f, default_of(k)) for f, k in _KEYS.items()}
    return FaceParams(
        engine=str(raw["engine"]).strip().lower(),
        model=str(raw["model"]).strip(),
        score_min=_number("score_min", raw["score_min"], float, 0.0, 1.0),
        nms_iou=_number("nms_iou", raw["nms_iou"], float, 0.0, 1.0),
        top_k=_number("top_k", raw["top_k"], int, 1, 100_000),
        max_side=_number("max_side", raw["max_side"], int, 64, 10_000),
    )


_current: FaceParams | None = None


def current_params() -> FaceParams:
    """The values read last by load_params, or the defaults."""
    return _current if _current is not None else build_params({})


async def load_params(session: AsyncSession) -> FaceParams:
    """Read the settings rows; detection uses them from now on (see the module note)."""
    global _current
    _current = build_params({f: await get_setting(session, k) for f, k in _KEYS.items()})
    return _current


def model_path(name: str) -> Path:
    """The model file: a name inside MODELS_DIR (a path in the setting keeps only its name)."""
    return MODELS_DIR / Path(name).name


# ---------- the engines ----------


@lru_cache(maxsize=4)
def _yunet(path: str, score_min: float, nms_iou: float, top_k: int):
    """The YuNet detector for these values, or None when it cannot be built (logged once)."""
    if not hasattr(cv2, "FaceDetectorYN"):
        logger.warning("this OpenCV has no FaceDetectorYN: faces are found by the Haar cascade")
        return None
    if not Path(path).is_file():
        logger.warning("face model %s is missing: faces are found by the Haar cascade", path)
        return None
    try:
        return cv2.FaceDetectorYN.create(path, "", (320, 320), score_min, nms_iou, top_k)
    except cv2.error:
        logger.warning(
            "face model %s does not load: faces are found by the Haar cascade", path, exc_info=True
        )
        return None


_yunet_lock = threading.Lock()  # one detector object: its input size and run go together


def _detector(p: FaceParams):
    if p.engine != "yunet":
        if p.engine != "haar":
            _unknown_engine(p.engine)
        return None
    return _yunet(str(model_path(p.model)), p.score_min, p.nms_iou, p.top_k)


@lru_cache(maxsize=8)
def _unknown_engine(name: str) -> None:
    logger.warning("unknown face detector %r (%s): the Haar cascade is used", name, ENGINES)


def active_engine(params: FaceParams | None = None) -> str:
    """The engine that answers with these values (default: the current ones): yunet | haar."""
    return "yunet" if _detector(params or current_params()) is not None else "haar"


def yunet_boxes(rows, scale: float, width: int, height: int) -> list[Box]:
    """YuNet's rows (x, y, w, h, 5 landmarks, score; in the scaled picture) as boxes in the
    picture's own pixels (width x height), clipped to it."""
    out: list[Box] = []
    for row in rows if rows is not None else []:
        x, y, w, h = (float(v) / scale for v in row[:4])
        x0, y0 = max(0, math.floor(x)), max(0, math.floor(y))
        x1, y1 = min(width, math.ceil(x + w)), min(height, math.ceil(y + h))
        if x1 - x0 < 1 or y1 - y0 < 1:
            continue
        out.append(Box(x0, y0, x1 - x0, y1 - y0, round(float(row[14]), 3)))
    return out


def _detect_yunet(detector, shown: Image.Image, max_side: int) -> list[Box]:
    width, height = shown.size
    if min(width, height) < _MIN_SIDE:
        return []
    bgr = cv2.cvtColor(np.asarray(shown.convert("RGB")), cv2.COLOR_RGB2BGR)
    scale = min(1.0, max_side / max(width, height))
    if scale < 1:
        size = (max(1, round(width * scale)), max(1, round(height * scale)))
        bgr = cv2.resize(bgr, size, interpolation=cv2.INTER_AREA)
    with _yunet_lock:
        detector.setInputSize((bgr.shape[1], bgr.shape[0]))
        _, rows = detector.detect(bgr)
    return yunet_boxes(rows, scale, width, height)


@lru_cache
def _face_cascade() -> cv2.CascadeClassifier:
    return cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")


def _detect_haar(shown: Image.Image) -> list[Box]:
    """Fast, local, imperfect (the detector before YuNet)."""
    gray = np.array(shown.convert("L"))
    min_side = max(24, min(gray.shape) // 20)
    found = _face_cascade().detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=5, minSize=(min_side, min_side)
    )
    return [Box(int(x), int(y), int(w), int(h)) for x, y, w, h in found]


def detect_faces(img: Image.Image, params: FaceParams | None = None) -> list[Box]:
    """The face boxes suggested on a picture (default: the current settings). Sync and OpenCV:
    run it on imaging's OpenCV thread (imaging.find_faces)."""
    p = params or current_params()
    shown = ImageOps.exif_transpose(img)
    detector = _detector(p)
    if detector is not None:
        try:
            return _detect_yunet(detector, shown, p.max_side)
        except Exception:
            logger.exception("YuNet failed on a picture: the Haar cascade answers")
    return _detect_haar(shown)
