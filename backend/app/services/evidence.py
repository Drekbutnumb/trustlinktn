"""Evidence upload: the client uploads straight to storage with a presigned URL.

1. create_upload: validate kind/type/size, create a `pending_upload` row, return a URL.
2. complete: copy the object to a key no upload URL can write (so the bytes can't be
   swapped later), check its size, that the file really is the declared type (magic
   bytes, not the client's word), compute sha256 server-side, flag if the same file
   was already submitted by someone else.
3. an outbox job hands it to the worker (metadata, fingerprint, blur suggestions).
"""

import asyncio
import contextlib
import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from botocore.exceptions import ClientError
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.claims import Evidence, EvidenceKind
from app.models.system import OutboxJob
from app.services.settings import get_setting

# mime -> (size setting, magic-bytes check)
ALLOWED_MIME = {
    "image/jpeg": "evidence_max_image_mb",
    "image/png": "evidence_max_image_mb",
    "image/webp": "evidence_max_image_mb",
    "image/heic": "evidence_max_image_mb",
    "video/mp4": "evidence_max_video_mb",
    "video/quicktime": "evidence_max_video_mb",
    # what a browser's camera recorder writes (Chrome, Firefox: WebM; Safari: MP4)
    "video/webm": "evidence_max_video_mb",
    "application/pdf": "evidence_max_pdf_mb",
}


def sniff_matches(mime: str, head: bytes) -> bool:
    """Does the file start like the type it claims to be?"""
    match mime:
        case "image/jpeg":
            return head.startswith(b"\xff\xd8\xff")
        case "image/png":
            return head.startswith(b"\x89PNG\r\n\x1a\n")
        case "image/webp":
            return head[:4] == b"RIFF" and head[8:12] == b"WEBP"
        case "application/pdf":
            return head.startswith(b"%PDF-")
        case "image/heic" | "video/mp4" | "video/quicktime":
            return head[4:8] == b"ftyp"
        case "video/webm":
            return head.startswith(b"\x1a\x45\xdf\xa3")  # the EBML header (Matroska / WebM)
    return False


@dataclass
class UploadTicket:
    evidence: Evidence
    upload_url: str
    headers: dict[str, str]
    expires_in: int


class EvidenceService:
    def __init__(self, session: AsyncSession, redis: Redis, s3, s3_public, bucket: str):
        self.s = session
        self.redis = redis
        self.s3 = s3
        self.s3_public = s3_public
        self.bucket = bucket

    async def create_upload(
        self, user_id: uuid.UUID, kind: str, mime: str, size_bytes: int
    ) -> UploadTicket:
        kind_row = await self.s.get(EvidenceKind, kind)
        if kind_row is None or not kind_row.active:
            raise ValidationFailedError(f"unknown evidence kind: {kind}", code="invalid_kind")
        size_key = ALLOWED_MIME.get(mime)
        if size_key is None:
            raise ValidationFailedError("file type not allowed", code="invalid_file_type")
        max_bytes = int(await get_setting(self.s, size_key)) * 1024 * 1024
        if not 0 < size_bytes <= max_bytes:
            raise ValidationFailedError(
                f"file too large (max {max_bytes // 1024 // 1024} MB)", code="file_too_large"
            )
        daily = await get_setting(self.s, "evidence_per_user_per_day")
        await hit(self.redis, f"evidence:{user_id}", daily, 86_400)

        evidence_id = uuid.uuid4()
        ev = Evidence(
            id=evidence_id,
            uploader_user_id=user_id,
            kind_code=kind,
            storage_key=f"raw/{user_id}/{evidence_id}",
            mime=mime,
            size_bytes=size_bytes,
        )
        self.s.add(ev)
        await self.s.flush()

        ttl = int(await get_setting(self.s, "evidence_upload_url_ttl_seconds"))
        url = await asyncio.to_thread(
            self.s3_public.generate_presigned_url,
            "put_object",
            Params={
                "Bucket": self.bucket,
                "Key": ev.storage_key,
                "ContentType": mime,
                "ContentLength": size_bytes,
            },
            ExpiresIn=ttl,
        )
        return UploadTicket(ev, url, {"Content-Type": mime}, ttl)

    async def complete(self, user_id: uuid.UUID, evidence_id: uuid.UUID) -> Evidence:
        ev = await self.s.get(Evidence, evidence_id, with_for_update=True)
        if ev is None or ev.uploader_user_id != user_id:
            raise NotFoundError("evidence not found")
        if ev.status == "uploaded":
            return ev
        if ev.status != "pending_upload":
            raise AppError("evidence was rejected", code="evidence_rejected")

        # Freeze the bytes: copy them to a key no upload URL points to, and only ever
        # read that copy (the presigned PUT stays valid a while after this call).
        raw_key, frozen_key = ev.storage_key, f"evidence/{ev.id}"
        try:
            await asyncio.to_thread(
                self.s3.copy_object,
                Bucket=self.bucket,
                Key=frozen_key,
                CopySource={"Bucket": self.bucket, "Key": raw_key},
            )
        except ClientError as exc:
            raise AppError("file not uploaded yet", code="upload_missing") from exc
        head = await asyncio.to_thread(self.s3.head_object, Bucket=self.bucket, Key=frozen_key)
        if head["ContentLength"] != ev.size_bytes:
            await self._reject(ev, raw_key, frozen_key)
            raise ValidationFailedError("uploaded size doesn't match", code="upload_mismatch")

        digest, first_bytes = await asyncio.to_thread(self._hash_object, frozen_key)
        if not sniff_matches(ev.mime, first_bytes):
            await self._reject(ev, raw_key, frozen_key)
            raise ValidationFailedError(
                "file content doesn't match its type", code="invalid_file_type"
            )

        ev.storage_key = frozen_key  # allowed while the row is still pending_upload
        ev.sha256 = digest
        ev.duplicate_of_id = await self.s.scalar(
            select(Evidence.id)
            .where(
                Evidence.sha256 == digest,
                Evidence.status == "uploaded",
                Evidence.uploader_user_id != user_id,
            )
            .order_by(Evidence.created_at)
            .limit(1)
        )
        ev.status = "uploaded"
        ev.uploaded_at = datetime.now(UTC)
        # Metadata, fingerprint, blur suggestions: in the worker, same transaction.
        self.s.add(OutboxJob(job_type="evidence.uploaded", payload={"evidence_id": str(ev.id)}))
        await self.s.flush()
        await asyncio.to_thread(self._discard, raw_key)
        return ev

    def _discard(self, *keys: str) -> None:
        for key in keys:
            # A stray object is harmless; never fail the request for it.
            with contextlib.suppress(ClientError):
                self.s3.delete_object(Bucket=self.bucket, Key=key)

    def _hash_object(self, key: str) -> tuple[bytes, bytes]:
        body = self.s3.get_object(Bucket=self.bucket, Key=key)["Body"]
        sha = hashlib.sha256()
        first = b""
        for chunk in body.iter_chunks(chunk_size=1024 * 1024):
            if not first:
                first = chunk[:16]
            sha.update(chunk)
        return sha.digest(), first

    async def _reject(self, ev: Evidence, *keys: str) -> None:
        ev.status = "rejected"
        await self.s.flush()
        await self.s.commit()
        await asyncio.to_thread(self._discard, *keys)
