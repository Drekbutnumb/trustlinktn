import asyncio
import io
import queue
import threading
from concurrent.futures import Future
from dataclasses import dataclass

import imagehash
from PIL import ExifTags, Image, ImageDraw, ImageOps
from pillow_heif import register_heif_opener

register_heif_opener()

_EXIF_KEEP = {"Make", "Model", "Software", "DateTime", "DateTimeOriginal", "DateTimeDigitized"}
MAX_PIXELS = 60_000_000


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
    sub = exif.get_ifd(ExifTags.IFD.Exif)
    tags.update({ExifTags.TAGS.get(k, str(k)): v for k, v in sub.items()})
    meta["exif"] = {k: str(v)[:200] for k, v in tags.items() if k in _EXIF_KEEP}
    gps = exif.get_ifd(ExifTags.IFD.GPSInfo)
    meta["has_gps"] = bool(gps)
    return meta


def phash64(img: Image.Image) -> int:
    value = int(str(imagehash.phash(ImageOps.exif_transpose(img).convert("RGB"))), 16)
    return value - (1 << 64) if value >= (1 << 63) else value


def hamming64(a: int, b: int) -> int:
    return bin((a ^ b) & ((1 << 64) - 1)).count("1")


def detect_faces(img: Image.Image) -> list[Box]:
    from app.services import faces

    return faces.detect_faces(img)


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
        except BaseException as exc:
            fut.set_exception(exc)


async def run_cv(fn, *args):
    global _cv_thread
    with _cv_start:
        if _cv_thread is None:
            _cv_thread = threading.Thread(target=_cv_loop, name="opencv", daemon=True)
            _cv_thread.start()
    fut: Future = Future()
    _cv_jobs.put((fn, args, fut))
    return await asyncio.wrap_future(fut)


async def find_faces(img: Image.Image) -> list[Box]:
    return await run_cv(detect_faces, img)


def render_redacted(img: Image.Image, boxes: list[Box], padding: int = 4) -> bytes:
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
