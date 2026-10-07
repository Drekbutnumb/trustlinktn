"""Pure image functions: metadata, perceptual hash, face boxes, redacted rendering.

No DB, no storage: easy to test and to swap implementations.
"""

import asyncio
import io
import queue
import threading
from concurrent.futures import Future
from dataclasses import dataclass
from functools import lru_cache

import cv2
import imagehash
import numpy as np
from PIL import ExifTags, Image, ImageDraw, ImageOps
from pillow_heif import register_heif_opener

register_heif_opener()

# EXIF tags worth keeping for moderators (edit software, device, dates, GPS presence).
_EXIF_KEEP = {"Make", "Model", "Software", "DateTime", "DateTimeOriginal", "DateTimeDigitized"}
MAX_PIXELS = 60_000_000  # refuse decompression bombs


@dataclass(frozen=True)
class Box:
    x: int
    y: int
    w: int
    h: int
    confidence: float | None = None


def open_image(data: bytes) -> Image.Image:
    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    img = Image.open(io.BytesIO(data))
    img.load()
    return img


def extract_metadata(img: Image.Image) -> dict:
    meta: dict = {"format": img.format, "width": img.width, "height": img.height}
    exif = img.getexif()
    if not exif:
        return meta
    tags = {ExifTags.TAGS.get(k, str(k)): v for k, v in exif.items()}
    # Date tags often live in the Exif sub-IFD.
    sub = exif.get_ifd(ExifTags.IFD.Exif)
    tags.update({ExifTags.TAGS.get(k, str(k)): v for k, v in sub.items()})
    meta["exif"] = {k: str(v)[:200] for k, v in tags.items() if k in _EXIF_KEEP}
    gps = exif.get_ifd(ExifTags.IFD.GPSInfo)
    meta["has_gps"] = bool(gps)
    return meta


def phash64(img: Image.Image) -> int:
    """64-bit perceptual hash as a signed int (fits PostgreSQL BIGINT)."""
    value = int(str(imagehash.phash(ImageOps.exif_transpose(img).convert("RGB"))), 16)
    return value - (1 << 64) if value >= (1 << 63) else value


def hamming64(a: int, b: int) -> int:
    return bin((a ^ b) & ((1 << 64) - 1)).count("1")


@lru_cache
def _face_cascade() -> cv2.CascadeClassifier:
    return cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")


def detect_faces(img: Image.Image) -> list[Box]:
    """Suggestions only (a moderator confirms). Haar cascade: fast, local, imperfect."""
    gray = np.array(ImageOps.exif_transpose(img).convert("L"))
    min_side = max(24, min(gray.shape) // 20)
    found = _face_cascade().detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=5, minSize=(min_side, min_side)
    )
    return [Box(int(x), int(y), int(w), int(h)) for x, y, w, h in found]


# OpenCV runs on one long-lived thread. On Windows its thread runtime (Concurrency) freezes
# the process at exit once a thread that ran detectMultiScale has ended, and asyncio.to_thread
# threads end at shutdown: the seed and the worker would never exit. A daemon thread that
# stays alive until exit doesn't.
_cv_jobs: queue.SimpleQueue = queue.SimpleQueue()
_cv_start = threading.Lock()
_cv_thread: threading.Thread | None = None


def _cv_loop() -> None:
    while True:
        fn, args, fut = _cv_jobs.get()
        if not fut.set_running_or_notify_cancel():
            continue
        try:
            fut.set_result(fn(*args))
        except BaseException as exc:  # handed to the caller
            fut.set_exception(exc)


async def run_cv(fn, *args):
    """fn(*args) off the event loop, on the OpenCV thread (face detection, video reading)."""
    global _cv_thread
    with _cv_start:
        if _cv_thread is None:
            _cv_thread = threading.Thread(target=_cv_loop, name="opencv", daemon=True)
            _cv_thread.start()
    fut: Future = Future()
    _cv_jobs.put((fn, args, fut))
    return await asyncio.wrap_future(fut)


async def find_faces(img: Image.Image) -> list[Box]:
    """detect_faces off the event loop, on the OpenCV thread."""
    return await run_cv(detect_faces, img)


def render_redacted(img: Image.Image, boxes: list[Box], padding: int = 4) -> bytes:
    """Solid boxes (not blur: blurred text can sometimes be recovered).
    Re-encoding drops all metadata (EXIF, GPS)."""
    out = ImageOps.exif_transpose(img).convert("RGB")
    draw = ImageDraw.Draw(out)
    for b in boxes:
        draw.rectangle(
            (b.x - padding, b.y - padding, b.x + b.w + padding, b.y + b.h + padding),
            fill=(0, 0, 0),
        )
    buf = io.BytesIO()
    out.save(buf, format="JPEG", quality=88)
    return buf.getvalue()
