"""Video evidence: metadata, still frames and face suggestions (section 9c, part H).

The evidence pipeline (services/evidence_processing.py) calls `scan_evidence` before it locks the
evidence row and `record` after. OpenCV reads the file (streamed to a temporary file first), on
imaging's one OpenCV thread (see the note there); ffprobe, when the machine has it (setting
`FFPROBE_PATH`, else PATH), adds the file's own metadata in `evidence.exif`, the same place and the
same staff-only access as a photo's EXIF: the creation date, the device (make, model), the encoder,
the rotation and whether it carries a GPS position (`has_gps`; the coordinates are never stored).

What is kept, all private (same access as the original file: the reporter, the reported party once
the claim is approved, staff; never public):
- evidence.extracted_fields["video"]: version, duration_seconds (frames / fps), fps, frame_count,
  width, height (display orientation), codec, truncated, and `keyframes`: [{index, frame,
  time_seconds, key, width, height, faces}]. Each face is a *suggested* box in that still frame's
  own pixels ({id, x, y, w, h, confidence, status, reviewed_by, reviewed_at}); a moderator
  confirms or rejects it (services/video_review.py). The redactions table holds boxes of an
  evidence image and cannot carry a frame reference without a migration, so the faces stay here.
  Nothing is applied to the video itself: a video is published as-is once a moderator looked at it.
- frames/<evidence id>/<index>.jpg in the evidence bucket: the still frames (JPEG, no metadata).
- A file OpenCV cannot read records {"video": {"version", "video_unreadable": true}} and keeps
  working as before (status skipped, published as-is by a moderator). Nothing here fails the job.
- evidence.width / height stay empty for a video: they are the blur editor's image pixels.
Settings: video_keyframes, video_keyframe_max_side, video_max_seconds_scanned; the faces are
found by services/faces.py (YuNet, settings image_face_*).
"""

import asyncio
import json
import logging
import math
import os
import shutil
import subprocess
import tempfile
import uuid
from dataclasses import dataclass
from typing import Any

import cv2
from PIL import Image

from app.core.config import get_settings
from app.models.claims import Evidence
from app.services import faces, imaging
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

VIDEO_VERSION = "video@v1"
FRAMES_PREFIX = "frames"
_JPEG_QUALITY = 85
_MAX_FPS = 1000  # a header claiming more than this is junk
_MAX_REPORTED_FRAMES = 10_000_000  # same
_FALLBACK_FPS = 30  # only to bound the scan of a file that reports no frame rate
_SAME_FACE_IOU = 0.3  # a new suggestion this close to a decided box is the same face


@dataclass
class Keyframe:
    index: int
    frame: int  # frame number in the video
    time_seconds: float | None
    width: int  # of the still frame as stored
    height: int
    jpeg: bytes
    faces: list[imaging.Box]  # in the still frame's pixels


@dataclass
class VideoScan:
    duration_seconds: float | None
    fps: float | None
    frame_count: int
    width: int
    height: int
    codec: str | None
    truncated: bool  # the file reports no frame count: only the first seconds were counted
    keyframes: list[Keyframe]
    probe: dict[str, Any] | None = None  # ffprobe's metadata (probe_file), None without ffprobe


def frame_key(evidence_id: uuid.UUID, index: int) -> str:
    # A sibling prefix of evidence/<id>, never below it (an object key is not a folder).
    return f"{FRAMES_PREFIX}/{evidence_id}/{index}.jpg"


# ---------- reading the file (sync, on the OpenCV thread) ----------


def _num(value: float) -> float:
    return value if math.isfinite(value) else 0.0


def _props(cap) -> dict[str, Any]:
    """What the container says about itself; junk values become 0 (= unknown)."""
    fps = _num(cap.get(cv2.CAP_PROP_FPS))
    count = _num(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    return {
        "fps": fps if 0.01 < fps <= _MAX_FPS else 0.0,
        "frame_count": int(count) if 0 < count <= _MAX_REPORTED_FRAMES else 0,
        "width": int(_num(cap.get(cv2.CAP_PROP_FRAME_WIDTH))),
        "height": int(_num(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))),
        "fourcc": int(_num(cap.get(cv2.CAP_PROP_FOURCC))),
    }


def _codec(fourcc: int) -> str | None:
    text = "".join(chr((fourcc >> (8 * i)) & 0xFF) for i in range(4))
    return text if text.isascii() and text.isprintable() and text.strip() else None


def _targets(total: int, wanted: int) -> list[int]:
    """The first frame, the last and evenly spaced ones between, no duplicates."""
    count = max(1, min(wanted, total))
    if count == 1:
        return [0]
    return sorted({round(i * (total - 1) / (count - 1)) for i in range(count)})


def _count_frames(cap, limit: int) -> tuple[int, bool]:
    """Frames by reading, for a file that reports none: (count, stopped at the limit)."""
    n = 0
    while n < limit:
        if not cap.grab():
            return n, False
        n += 1
    return n, bool(cap.grab())


def _pick_seek(cap, targets: list[int]) -> dict[int, Any]:
    out: dict[int, Any] = {}
    for n in targets:
        for back in range(4):  # a file can report a frame or two more than it holds
            at = n - back
            if at < 0 or at in out:
                break
            cap.set(cv2.CAP_PROP_POS_FRAMES, at)
            ok, frame = cap.read()
            if ok and frame is not None:
                out[at] = frame
                break
    return out


def _pick_sequential(cap, targets: list[int]) -> dict[int, Any]:
    wanted, out, i = set(targets), {}, 0
    while i <= targets[-1] and cap.grab():
        if i in wanted:
            ok, frame = cap.retrieve()
            if ok and frame is not None:
                out[i] = frame
        i += 1
    return out


def _fit(frame, max_side: int):
    h, w = frame.shape[:2]
    scale = max_side / max(h, w)
    if scale >= 1:
        return frame
    size = (max(1, round(w * scale)), max(1, round(h * scale)))
    return cv2.resize(frame, size, interpolation=cv2.INTER_AREA)


def _faces(frame) -> list[imaging.Box]:
    """Suggestions only (a moderator decides). A failure on one frame leaves it without any."""
    try:
        return imaging.detect_faces(Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)))
    except Exception:
        logger.exception("face detection failed on a video frame")
        return []


def scan_file(
    path: str, wanted: int, max_side: int, max_seconds: float, with_faces: bool
) -> VideoScan | None:
    """None when OpenCV cannot read the file. Runs on the OpenCV thread."""
    cap = cv2.VideoCapture(path)
    try:
        if not cap.isOpened():
            return None
        props = _props(cap)
        if props["width"] * props["height"] > imaging.MAX_PIXELS:
            return None
        total, truncated = props["frame_count"], False
        sequential = total == 0
        if sequential:
            total, truncated = _count_frames(
                cap, int(max_seconds * (props["fps"] or _FALLBACK_FPS))
            )
            if total == 0:
                return None
            cap.release()  # counting used the stream up: read it again from the start
            if not cap.open(path):
                return None
        targets = _targets(total, wanted)
        picked = (_pick_sequential if sequential else _pick_seek)(cap, targets)
    finally:
        cap.release()
    fps = props["fps"] or None
    size: tuple[int, int] | None = None
    keyframes: list[Keyframe] = []
    for number, frame in sorted(picked.items()):
        size = size or (frame.shape[1], frame.shape[0])
        shown = _fit(frame, max_side)
        ok, buf = cv2.imencode(".jpg", shown, [cv2.IMWRITE_JPEG_QUALITY, _JPEG_QUALITY])
        if not ok:
            continue
        keyframes.append(
            Keyframe(
                index=len(keyframes),
                frame=number,
                time_seconds=round(number / fps, 3) if fps else None,
                width=shown.shape[1],
                height=shown.shape[0],
                jpeg=buf.tobytes(),
                faces=_faces(shown) if with_faces else [],
            )
        )
    if not keyframes or size is None:
        return None
    return VideoScan(
        duration_seconds=round(total / fps, 3) if fps else None,
        fps=round(fps, 3) if fps else None,
        frame_count=total,
        width=size[0],
        height=size[1],
        codec=_codec(props["fourcc"]),
        truncated=truncated,
        keyframes=keyframes,
    )


# ---------- ffprobe (the file's own metadata) ----------

_PROBE_TIMEOUT_S = 20
# where cameras and phones write the make, the model and the place (QuickTime / Android / MP4)
_MAKE_TAGS = ("com.apple.quicktime.make", "com.android.manufacturer", "make", "manufacturer")
_MODEL_TAGS = ("com.apple.quicktime.model", "com.android.model", "model")
_GPS_TAGS = ("location", "com.apple.quicktime.location.iso6709", "location-eng")


def ffprobe_bin() -> str | None:
    """The ffprobe to run: the setting's path when it exists, else the one on PATH, else None."""
    configured = get_settings().ffprobe_path.strip()
    if configured and os.path.isfile(configured):
        return configured
    return shutil.which("ffprobe")


def _tag(tags: dict[str, Any], names: tuple[str, ...]) -> str | None:
    lowered = {str(k).lower(): v for k, v in tags.items()}
    for name in names:
        value = lowered.get(name)
        if isinstance(value, str) and value.strip():
            return value.strip()[:80]
    return None


def probe_facts(data: dict[str, Any]) -> dict[str, Any]:
    """What is kept from ffprobe's JSON (-show_format -show_streams): never the coordinates."""
    fmt = data.get("format") or {}
    tags: dict[str, Any] = dict(fmt.get("tags") or {})
    rotation = None
    for stream in data.get("streams") or []:
        if stream.get("codec_type") != "video":
            continue
        tags = {**(stream.get("tags") or {}), **tags}  # the container's tags win
        for side in stream.get("side_data_list") or []:
            if isinstance(side.get("rotation"), int | float):
                rotation = int(side["rotation"])
        if (
            rotation is None
            and str((stream.get("tags") or {}).get("rotate", "")).lstrip("-").isdigit()
        ):
            rotation = int(stream["tags"]["rotate"])
        break
    make, model = _tag(tags, _MAKE_TAGS), _tag(tags, _MODEL_TAGS)
    device = " ".join(p for p in (make, model) if p) or None
    return {
        "source": "ffprobe",
        "created": _tag(tags, ("creation_time", "com.apple.quicktime.creationdate", "date")),
        "device": device,
        "software": _tag(tags, ("encoder", "com.apple.quicktime.software", "software")),
        "rotation": rotation,
        "has_gps": _tag(tags, _GPS_TAGS) is not None,
    }


def probe_file(path: str) -> dict[str, Any] | None:
    """The file's metadata through ffprobe, or None (no ffprobe, an unreadable file, a timeout)."""
    binary = ffprobe_bin()
    if binary is None:
        return None
    try:
        done = subprocess.run(
            [binary, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path],
            capture_output=True,
            timeout=_PROBE_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        logger.warning("ffprobe could not read %s", path)
        return None
    if done.returncode != 0:
        return None
    try:
        return probe_facts(json.loads(done.stdout or b"{}"))
    except (ValueError, TypeError):
        return None


# ---------- the pipeline's two calls ----------


def _download_to(s3, bucket: str, key: str, path: str) -> None:
    body = s3.get_object(Bucket=bucket, Key=key)["Body"]
    with open(path, "wb") as fh:
        for chunk in body.iter_chunks(1 << 20):
            fh.write(chunk)


def _store_frames(s3, bucket: str, evidence_id: uuid.UUID, scan: VideoScan | None, old: set[str]):
    """The still frames (private, next to the original); frames of an earlier run that this run
    does not replace are deleted."""
    keys: set[str] = set()
    for kf in scan.keyframes if scan else []:
        key = frame_key(evidence_id, kf.index)
        s3.put_object(Bucket=bucket, Key=key, Body=kf.jpeg, ContentType="image/jpeg")
        keys.add(key)
    for stale in old - keys:
        try:
            s3.delete_object(Bucket=bucket, Key=stale)
        except Exception:
            logger.warning("could not delete the old video frame %s", stale)


async def scan_evidence(session, s3, bucket: str, ev: Evidence) -> VideoScan | None:
    """The metadata, the stored still frames and the face suggestions of an uploaded video, or
    None when OpenCV cannot read it. Never raises: an unreadable video is not a failed job."""
    old = {k.get("key") for k in (facts_of(ev) or {}).get("keyframes") or [] if k.get("key")}
    scan = None
    try:
        wanted = max(1, int(await get_setting(session, "video_keyframes")))
        max_side = max(16, int(await get_setting(session, "video_keyframe_max_side")))
        seconds = max(1.0, float(await get_setting(session, "video_max_seconds_scanned")))
        if get_settings().face_detection:
            await faces.load_params(session)  # the face thresholds (settings rows)
        suffix = {"video/quicktime": ".mov", "video/webm": ".webm"}.get(ev.mime, ".mp4")
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            path = os.path.join(tmp, f"video{suffix}")
            await asyncio.to_thread(_download_to, s3, bucket, ev.storage_key, path)
            scan = await imaging.run_cv(
                scan_file, path, wanted, max_side, seconds, get_settings().face_detection
            )
            if scan is not None:
                scan.probe = await asyncio.to_thread(probe_file, path)
        await asyncio.to_thread(_store_frames, s3, bucket, ev.id, scan, old)
    except Exception:
        logger.exception("reading video evidence %s failed", ev.id)
        return None
    return scan


def record(ev: Evidence, scan: VideoScan | None) -> str:
    """Write the facts on the (locked) evidence row; returns its processing status: done for a
    readable video, skipped for one OpenCV cannot read (as before). Faces a moderator decided on
    an earlier run of the same frame are kept; the undecided ones are replaced by the new run."""
    fields = dict(ev.extracted_fields or {})
    old = fields.pop("video", None) or {}
    if scan is None:
        fields["video"] = {"version": VIDEO_VERSION, "video_unreadable": True}
        ev.extracted_fields = fields
        return "skipped"
    before = {k.get("frame"): k for k in old.get("keyframes") or []}
    fields["video"] = {
        "version": VIDEO_VERSION,
        "duration_seconds": scan.duration_seconds,
        "fps": scan.fps,
        "frame_count": scan.frame_count,
        "width": scan.width,
        "height": scan.height,
        "codec": scan.codec,
        "truncated": scan.truncated,
        "keyframes": [
            {
                "index": kf.index,
                "frame": kf.frame,
                "time_seconds": kf.time_seconds,
                "key": frame_key(ev.id, kf.index),
                "width": kf.width,
                "height": kf.height,
                "faces": _merge_faces(before.get(kf.frame), kf.faces),
            }
            for kf in scan.keyframes
        ],
    }
    ev.extracted_fields = fields
    if scan.probe is not None:  # the file's own metadata, as a photo's EXIF (staff only)
        ev.exif = scan.probe
    return "done"


def _iou(a: dict, b: imaging.Box) -> float:
    w = min(a["x"] + a["w"], b.x + b.w) - max(a["x"], b.x)
    h = min(a["y"] + a["h"], b.y + b.h) - max(a["y"], b.y)
    if w <= 0 or h <= 0:
        return 0.0
    inter = w * h
    return inter / (a["w"] * a["h"] + b.w * b.h - inter)


def _merge_faces(before: dict | None, boxes: list[imaging.Box]) -> list[dict]:
    kept = [f for f in (before or {}).get("faces") or [] if f.get("status") != "suggested"]
    fresh = [
        {
            "id": str(uuid.uuid4()),
            "x": b.x,
            "y": b.y,
            "w": b.w,
            "h": b.h,
            "confidence": b.confidence,
            "status": "suggested",
            "reviewed_by": None,
            "reviewed_at": None,
        }
        for b in boxes
        if not any(_iou(f, b) > _SAME_FACE_IOU for f in kept)
    ]
    return kept + fresh


# ---------- reading the facts back ----------


def facts_of(ev: Evidence) -> dict[str, Any] | None:
    """The video facts of a video evidence, or None (not a video, not processed yet)."""
    if not ev.mime.startswith("video/"):
        return None
    facts = (ev.extracted_fields or {}).get("video")
    return facts if isinstance(facts, dict) else None


def duration_label(seconds: float | None) -> str | None:
    """42.4 -> "0:42", 3725 -> "1:02:05"."""
    if seconds is None:
        return None
    total = int(seconds + 0.5)  # half up (round() would make 2.5 s "0:02")
    hours, rest = divmod(total, 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes}:{secs:02d}"


def summary(ev: Evidence) -> dict[str, Any] | None:
    """What the owner of the file may see: duration, size, frame rate. None for a file that is
    not a video or not processed yet."""
    facts = facts_of(ev)
    if facts is None:
        return None
    unreadable = bool(facts.get("video_unreadable"))
    return {
        "duration_seconds": None if unreadable else facts.get("duration_seconds"),
        "duration_label": None if unreadable else duration_label(facts.get("duration_seconds")),
        "width": None if unreadable else facts.get("width"),
        "height": None if unreadable else facts.get("height"),
        "fps": None if unreadable else facts.get("fps"),
        "frame_count": None if unreadable else facts.get("frame_count"),
        "unreadable": unreadable,
    }


def keyframes_of(ev: Evidence) -> list[dict[str, Any]]:
    return list((facts_of(ev) or {}).get("keyframes") or [])


def undecided_faces(ev: Evidence) -> int:
    """Suggested faces on the still frames that wait for a moderator."""
    return sum(
        1
        for kf in keyframes_of(ev)
        for face in kf.get("faces") or []
        if face.get("status") == "suggested"
    )
