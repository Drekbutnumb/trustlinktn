"""Runs in the worker after an upload is confirmed (outbox job "evidence.uploaded").

Images: metadata (kept for moderators only), perceptual hash, face boxes, OCR text and
line boxes (evidence.ocr_text / extracted_fields["ocr"]), and the lines that show a phone number,
an e-mail, a @handle or an address as *suggested* redactions (services/ocr_masks.py). Video:
metadata, still frames and face suggestions (services/video_evidence.py). PDF: skipped (manual
review).
When an external AI provider is configured, the image is also read by its vision model
(prompt "evidence_read": text in Arabic script / Derja / Arabizi / French, phones,
handles, links, dates, amounts, a neutral description). Its reading is preferred and
merged with the local OCR (evidence.ocr_text + extracted_fields["reading"]); Derja terms
it explains are suggested to the glossary. Without a provider: local OCR only.
When processing ends, the claim's evidence checks (services/ai/fasttrack.py) can run.
Coordinates are in display orientation (EXIF rotation applied).
"""

import asyncio
import io
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from PIL import ImageOps
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.claims import Evidence, Redaction
from app.models.images import Image
from app.services import embeddings, faces, imaging, ocr_masks, video_evidence
from app.services.ai import prompts, provider
from app.services.ocr import (
    READING_LISTS,
    get_ocr_engine,
    merged_text,
    reading_facts,
)
from app.services.settings import get_setting

logger = logging.getLogger(__name__)


def _download(s3, bucket: str, key: str) -> bytes:
    return s3.get_object(Bucket=bucket, Key=key)["Body"].read()


def _pending(ev: Evidence | None) -> bool:
    return ev is not None and ev.status == "uploaded" and ev.processing_status == "pending"


async def process_evidence(session: AsyncSession, s3, bucket: str, evidence_id: uuid.UUID) -> str:
    ev = await session.get(Evidence, evidence_id, populate_existing=True)
    if not _pending(ev):
        return "ignored"
    # The slow reads (download, the external vision model: seconds) run before the row
    # lock: filing a claim locks its evidence rows and must not wait for them.
    img = shown = reading = None
    if ev.mime.startswith("image/"):
        try:
            data = await asyncio.to_thread(_download, s3, bucket, ev.storage_key)
            img = await asyncio.to_thread(imaging.open_image, data)
            shown = ImageOps.exif_transpose(img)
        except Exception:
            logger.exception("opening evidence %s failed", evidence_id)
            img = shown = None
        else:
            reading = await read_with_ai(session, ev, shown)
    video = None
    if ev.mime.startswith("video/"):  # metadata, still frames, face suggestions: never raises
        video = await video_evidence.scan_evidence(session, s3, bucket, ev)

    ev = await session.get(Evidence, evidence_id, with_for_update=True, populate_existing=True)
    if not _pending(ev):
        return "ignored"  # idempotent: re-delivered jobs do nothing
    now = datetime.now(UTC)
    if not ev.mime.startswith("image/"):
        ev.processing_status = "skipped"
        if ev.mime.startswith("video/"):  # done when OpenCV read it, skipped as before if not
            ev.processing_status = video_evidence.record(ev, video)
        ev.processed_at = now
        await session.flush()
        return ev.processing_status

    try:
        if img is None or shown is None:
            raise ValueError("the file could not be downloaded or opened")
        meta = imaging.extract_metadata(img)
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
            await faces.load_params(session)  # the thresholds (settings rows)
            for box in await imaging.find_faces(img):
                session.add(_suggestion(ev.id, "face_detector", "face", box))
        await _read_text(session, ev, shown, reading)

        ev.processing_status = "done"
    except Exception:
        logger.exception("processing evidence %s failed", evidence_id)
        ev.processing_status = "failed"
    ev.processed_at = now
    await session.flush()
    if ev.processing_status == "done":
        # A file of a filed claim: numbers / store links it shows -> suggested identity links
        # for a moderator (never fails the processing: its own savepoint).
        from app.core.crypto import get_crypto
        from app.services.identity.evidence_links import propose_for_evidence

        await propose_for_evidence(session, get_crypto(), ev)
    return ev.processing_status


async def _read_text(session: AsyncSession, ev: Evidence, shown, reading: dict | None) -> None:
    """Local OCR: text + line boxes kept on the evidence (staff and the evidence checks
    use them); lines holding a phone number become suggested blur boxes. With the
    external vision model's reading, both are merged (see ocr.py). A failure of either
    never fails the processing (the text is a help, not a requirement)."""
    engine = get_ocr_engine()
    try:
        words = await asyncio.to_thread(engine.read, shown)
    except Exception:
        logger.exception("OCR failed on evidence %s", ev.id)
        words = None
    if words is None and reading is None:
        return
    local_text = provider.strip_nul("\n".join(w.text for w in words or [])) or None
    fields = {k: v for k, v in (ev.extracted_fields or {}).items() if k != "reading"}
    if words is not None:
        fields["ocr"] = {
            "engine": engine.name,
            "words": [
                {
                    "id": w.id,
                    "text": w.text,
                    "box": [w.box.x, w.box.y, w.box.w, w.box.h],
                    "confidence": w.box.confidence,
                }
                for w in words
            ],
        }
    if reading is None:
        ev.ocr_text = local_text
    else:
        # Trust order: the external AI's reading first, the local OCR's kept with it.
        # (No NUL: a TEXT column rejects it and the whole job would fail.)
        ev.ocr_text = provider.strip_nul(merged_text(reading["text"], local_text))
        fields["reading"] = {
            "version": READING_VERSION,
            "preferred": "external",
            "local_engine": engine.name if words is not None else None,
            "external": reading,
        }
        fields["reading"]["merged"] = reading_facts(ev.ocr_text, fields)
        _log_local_reading(session, ev, engine.name, local_text, reading)
    ev.extracted_fields = provider.strip_nul(fields)
    if words:
        await _suggest_masks(session, ev, words, shown)


async def _suggest_masks(session: AsyncSession, ev: Evidence, words, shown) -> None:
    """The words that make a phone number, an e-mail, a @handle or an address line become
    suggested boxes (services/ocr_masks.py); a moderator confirms or rejects each. A failure
    here never fails the processing."""
    try:
        rules = await ocr_masks.load_rules(session)
        for p in ocr_masks.propose(words, shown.width, shown.height, rules):
            session.add(_suggestion(ev.id, "ocr", p.kind, p.box))
    except Exception:
        logger.exception("masking proposals failed on evidence %s", ev.id)


# ---------- the external vision model (prompt "evidence_read") ----------

READING_VERSION = "reading@v1"
_MAX_TEXT = 8000  # characters of text kept from the vision model
_MAX_ITEMS = 50  # per list (phones, handles, links, dates, amounts)


def _jpeg_for_ai(shown, max_side: int, quality: int) -> bytes:
    """What the provider receives: the displayed image, resized, re-encoded as JPEG
    (no EXIF / GPS metadata leaves the platform)."""
    img = shown.convert("RGB")  # a copy
    img.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def _strings(value: Any, chars: int = 300) -> list[str]:
    out: list[str] = []
    for item in value if isinstance(value, list) else []:
        if isinstance(item, str | int | float) and not isinstance(item, bool):
            text = " ".join(str(item).split())[:chars]
            if text and text not in out:
                out.append(text)
    return out[:_MAX_ITEMS]


def _clean_reading(data: dict, max_terms: int) -> dict[str, Any]:
    """The model's answer, bounded and typed (it is data: stored, searched, never run)."""
    terms = []
    for t in data.get("derja_terms") or []:
        if not isinstance(t, dict):
            continue
        term = " ".join(str(t.get("term") or "").split())[:64]
        meaning = " ".join(str(t.get("meaning") or "").split())[:300]
        normalized = " ".join(str(t.get("normalized") or "").split())[:64]
        if term and meaning:
            terms.append({"term": term, "meaning": meaning, "normalized": normalized or None})
    return {
        "text": str(data.get("text") or "").strip()[:_MAX_TEXT],
        **{key: _strings(data.get(key)) for key in READING_LISTS},
        "description": " ".join(str(data.get("description") or "").split())[:500] or None,
        "derja_terms": terms[:max_terms],
    }


async def read_with_ai(session: AsyncSession, ev: Evidence, shown) -> dict[str, Any] | None:
    """The external vision model's reading of one evidence image (prompt evidence_read,
    logged in ai_predictions as task evidence_read, source external), or None: no
    provider configured, turned off (setting ai_evidence_read_enabled) or no answer.
    Never raises. Derja terms it explains go to the glossary as pending terms."""
    if not provider.enabled():
        return None
    try:
        if not await get_setting(session, "ai_evidence_read_enabled"):
            return None
        max_side = int(await get_setting(session, "ai_evidence_read_max_side"))
        quality = int(await get_setting(session, "ai_evidence_read_jpeg_quality"))
        max_terms = int(await get_setting(session, "ai_evidence_read_max_terms"))
        jpeg = await asyncio.to_thread(_jpeg_for_ai, shown, max_side, quality)
        prompt = await prompts.active(session, "evidence_read")
        result = await prompts.ask(
            session,
            "evidence_read",
            images=[(jpeg, "image/jpeg")],
            target_type="evidence",
            target_id=ev.id,
            kind=ev.kind_code,
            max_terms=max_terms,
        )
    except Exception:
        logger.exception("vision reading failed on evidence %s", ev.id)
        return None
    if result is None or not isinstance(result.data, dict):
        return None
    reading = _clean_reading(provider.strip_nul(result.data), max_terms)
    reading.update(
        provider=result.provider,
        model=result.model,
        prompt_version=prompt.version,
        prediction_id=str(result.prediction_id) if result.prediction_id else None,
        cached=result.cached,
    )
    await _suggest_terms(session, ev, reading["derja_terms"])
    return reading


async def _suggest_terms(session: AsyncSession, ev: Evidence, terms: list[dict]) -> None:
    """Derja / Arabizi terms explained by the vision model -> derja_terms as pending
    (active=false) for a moderator to confirm on the AI dashboard. Never fails the
    processing (own savepoint)."""
    if not terms:
        return
    from app.services.ai import derja  # the internal models' glossary (a2)

    rows = [
        {
            "term": t["term"],
            "normalized": t["normalized"] or t["term"],
            "meaning": t["meaning"],
            "category": "ai",
        }
        for t in terms
    ]
    try:
        async with session.begin_nested():
            await derja.suggest_terms(session, rows)
    except Exception:
        logger.exception("glossary suggestions failed for evidence %s", ev.id)


def _log_local_reading(
    session: AsyncSession, ev: Evidence, engine: str, local_text: str | None, reading: dict
) -> None:
    """The local OCR's reading next to the external one (teacher / student): what it
    found of the phones, dates and amounts the vision model found."""
    ext = reading_facts(reading["text"], {"reading": {"external": reading}})
    local = reading_facts(local_text, None)

    def keys(facts: dict) -> set[str]:
        amounts = {f"amount:{a['value']}" for a in facts["amounts"]}
        return {*facts["phones"], *facts["dates"], *amounts}

    theirs, ours = keys(ext), keys(local)
    agreement = round(len(theirs & ours) / len(theirs), 3) if theirs else None
    provider.log_prediction(
        session,
        task="evidence_read",
        source="internal",
        model=f"ocr/{engine}",
        target_type="evidence",
        target_id=ev.id,
        output={
            "chars": len(local_text or ""),
            "phones": local["phones"],
            "dates": local["dates"],
            "amounts": [a["value"] for a in local["amounts"]],
            "found_of_external": agreement,  # share of the vision model's facts
        },
    )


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
