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
from app.services import (
    embeddings,
    faces,
    forensics,
    imaging,
    ocr_masks,
    pdf_pages,
    product_photo,
    video_evidence,
)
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
    if ev.mime.startswith("video/"):
        video = await video_evidence.scan_evidence(session, s3, bucket, ev)
    pdf = None
    if pdf_pages.is_pdf(ev):
        pdf = await _read_pdf(session, s3, bucket, ev)

    ev = await session.get(Evidence, evidence_id, with_for_update=True, populate_existing=True)
    if not _pending(ev):
        return "ignored"
    now = datetime.now(UTC)
    if not ev.mime.startswith("image/"):
        ev.processing_status = "skipped"
        if ev.mime.startswith("video/"):
            ev.processing_status = video_evidence.record(ev, video)
        if pdf_pages.is_pdf(ev):
            ev.processing_status = _record_pdf(ev, pdf)
        ev.processed_at = now
        await session.flush()
        if ev.processing_status == "done":
            from app.core.crypto import get_crypto
            from app.services.identity.evidence_links import propose_for_evidence

            await propose_for_evidence(session, get_crypto(), ev)
        return ev.processing_status

    try:
        if img is None or shown is None:
            raise ValueError("the file could not be downloaded or opened")
        meta = imaging.extract_metadata(img)
        ev.width, ev.height = shown.width, shown.height
        ev.exif = meta
        ev.phash = await asyncio.to_thread(imaging.phash64, img)
        vector = await asyncio.to_thread(embeddings.embed, img)
        indexed = await session.scalar(select(Image).where(Image.evidence_id == ev.id))
        if indexed is None:
            indexed = Image(source="evidence", evidence_id=ev.id, owner_user_id=ev.uploader_user_id)
            session.add(indexed)
        indexed.status, indexed.indexed_at = "indexed", now
        indexed.sha256, indexed.phash = ev.sha256, ev.phash
        indexed.embedding = vector
        indexed.embedding_model = embeddings.model_name() if vector is not None else None
        indexed.width, indexed.height = shown.width, shown.height

        if get_settings().face_detection:
            await faces.load_params(session)
            for box in await imaging.find_faces(img):
                session.add(_suggestion(ev.id, "face_detector", "face", box))
        await _read_text(session, ev, shown, reading)
        await _look_for_signs(session, s3, bucket, ev, shown)
        await product_photo.check(session, ev, vector)

        ev.processing_status = "done"
    except Exception:
        logger.exception("processing evidence %s failed", evidence_id)
        ev.processing_status = "failed"
    ev.processed_at = now
    await session.flush()
    if ev.processing_status == "done":
        from app.core.crypto import get_crypto
        from app.services.identity.evidence_links import propose_for_evidence

        await propose_for_evidence(session, get_crypto(), ev)
    return ev.processing_status


async def _read_text(session: AsyncSession, ev: Evidence, shown, reading: dict | None) -> None:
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


def _put(s3, bucket: str, key: str, body: bytes, content_type: str) -> None:
    s3.put_object(Bucket=bucket, Key=key, Body=body, ContentType=content_type)


def _read_pages(engine, rendered: pdf_pages.Rendered) -> list[dict]:
    words: list[dict] = []
    for page in rendered.pages:
        for w in engine.read(page.image):
            words.append(
                {
                    "id": f"p{page.index}{w.id}",
                    "text": w.text,
                    "box": [w.box.x, w.box.y, w.box.w, w.box.h],
                    "confidence": w.box.confidence,
                    "page": page.index,
                }
            )
    return words


async def _read_pdf(session: AsyncSession, s3, bucket: str, ev: Evidence) -> dict | None:
    try:
        max_pages = int(await get_setting(session, "pdf_render_max_pages"))
        max_side = int(await get_setting(session, "pdf_render_max_side"))
        data = await asyncio.to_thread(_download, s3, bucket, ev.storage_key)
        result = await asyncio.to_thread(pdf_pages.render, data, max_pages, max_side)
        for page in result.pages:
            key = pdf_pages.page_key(ev.id, page.index)
            await asyncio.to_thread(_put, s3, bucket, key, page.png, "image/png")
        engine = get_ocr_engine()
        try:
            words = await asyncio.to_thread(_read_pages, engine, result)
        except Exception:
            logger.exception("OCR failed on the pages of PDF evidence %s", ev.id)
            words = []
        return {"facts": pdf_pages.facts(ev.id, result), "engine": engine.name, "words": words}
    except Exception:
        logger.exception("rendering PDF evidence %s failed", ev.id)
        return None


def _record_pdf(ev: Evidence, read: dict | None) -> str:
    fields = {k: v for k, v in (ev.extracted_fields or {}).items() if k not in ("pdf", "ocr")}
    if read is None:
        fields["pdf"] = {"version": pdf_pages.PDF_VERSION, "unreadable": True}
        ev.extracted_fields = fields
        return "failed"
    fields["pdf"] = read["facts"]
    fields["ocr"] = {"engine": read["engine"], "words": read["words"]}
    ev.extracted_fields = provider.strip_nul(fields)
    ev.ocr_text = provider.strip_nul("\n".join(w["text"] for w in read["words"])) or None
    return "done"


async def _look_for_signs(session: AsyncSession, s3, bucket: str, ev: Evidence, shown) -> None:
    try:
        if not await get_setting(session, "forensics_enabled"):
            return
        params = await forensics.load_params(session)
        words = ((ev.extracted_fields or {}).get("ocr") or {}).get("words") or []
        result = await asyncio.to_thread(forensics.analyse, shown, words, ev.kind_code, params)
        key = None
        if result.heat:
            key = forensics.heat_key(ev.id)
            await asyncio.to_thread(_put, s3, bucket, key, result.heat, "image/png")
        ev.extracted_fields = {**(ev.extracted_fields or {}), "forensics": result.as_json(key)}
    except Exception:
        logger.exception("looking for signs failed on evidence %s", ev.id)


async def _suggest_masks(session: AsyncSession, ev: Evidence, words, shown) -> None:
    try:
        rules = await ocr_masks.load_rules(session)
        for p in ocr_masks.propose(words, shown.width, shown.height, rules):
            session.add(_suggestion(ev.id, "ocr", p.kind, p.box))
    except Exception:
        logger.exception("masking proposals failed on evidence %s", ev.id)


READING_VERSION = "reading@v1"
_MAX_TEXT = 8000
_MAX_ITEMS = 50


def _jpeg_for_ai(shown, max_side: int, quality: int) -> bytes:
    img = shown.convert("RGB")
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
    if not terms:
        return
    from app.services.ai import derja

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
            "found_of_external": agreement,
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
