"""Runs in the worker after an upload is confirmed (outbox job "evidence.uploaded").

Images: metadata (kept for moderators only), perceptual hash, face boxes and OCR
boxes as *suggested* redactions. Video / PDF: skipped for now (manual review).
Coordinates are in display orientation (EXIF rotation applied).
"""

import asyncio
import logging
import uuid
from datetime import UTC, datetime

from PIL import ImageOps
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.claims import Evidence, Redaction
from app.models.images import Image
from app.services import embeddings, imaging
from app.services.ocr import get_ocr_engine

logger = logging.getLogger(__name__)


def _download(s3, bucket: str, key: str) -> bytes:
    return s3.get_object(Bucket=bucket, Key=key)["Body"].read()


async def process_evidence(session: AsyncSession, s3, bucket: str, evidence_id: uuid.UUID) -> str:
    ev = await session.get(Evidence, evidence_id, with_for_update=True)
    if ev is None or ev.status != "uploaded" or ev.processing_status != "pending":
        return "ignored"  # idempotent: re-delivered jobs do nothing
    now = datetime.now(UTC)
    if not ev.mime.startswith("image/"):
        ev.processing_status = "skipped"
        ev.processed_at = now
        await session.flush()
        return "skipped"

    try:
        data = await asyncio.to_thread(_download, s3, bucket, ev.storage_key)
        img = await asyncio.to_thread(imaging.open_image, data)
        meta = imaging.extract_metadata(img)
        shown = ImageOps.exif_transpose(img)
        ev.width, ev.height = shown.width, shown.height
        ev.exif = meta
        ev.phash = await asyncio.to_thread(imaging.phash64, img)
        # Into the shared image index (evidence, store photos, originals).
        vector = await asyncio.to_thread(embeddings.embed, img)
        indexed = await session.scalar(select(Image).where(Image.evidence_id == ev.id))
        if indexed is None:  # re-processing keeps the same index entry
            indexed = Image(source="evidence", evidence_id=ev.id, owner_user_id=ev.uploader_user_id)
            session.add(indexed)
        indexed.status, indexed.indexed_at = "indexed", now
        indexed.sha256, indexed.phash = ev.sha256, ev.phash
        indexed.embedding = vector
        indexed.embedding_model = embeddings.model_name() if vector is not None else None
        indexed.width, indexed.height = shown.width, shown.height

        if get_settings().face_detection:
            for box in await asyncio.to_thread(imaging.detect_faces, img):
                session.add(_suggestion(ev.id, "face_detector", "face", box))
        # OCR words are only kept as positions here; the AI (step 5) decides which
        # of them are names / phones / addresses and creates the suggestions.
        await asyncio.to_thread(get_ocr_engine().read, shown)

        ev.processing_status = "done"
    except Exception:
        logger.exception("processing evidence %s failed", evidence_id)
        ev.processing_status = "failed"
    ev.processed_at = now
    await session.flush()
    return ev.processing_status


def _suggestion(evidence_id: uuid.UUID, source: str, kind: str, box: imaging.Box) -> Redaction:
    return Redaction(
        evidence_id=evidence_id,
        source=source,
        kind=kind,
        x=box.x,
        y=box.y,
        w=box.w,
        h=box.h,
        confidence=box.confidence,
    )
