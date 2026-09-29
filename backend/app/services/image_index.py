"""Indexing images (worker side) and what happens when a match is found.

- evidence: the uploaded file (already in our storage)
- store_photo: downloaded from the public page (URL from a snapshot); a small copy is
  kept in our storage because the store may delete it later
- original: a store's registered photo (uploaded like evidence)
After indexing a store photo: if it matches a photo *registered* by another store,
that owner gets a notification and both stores are linked as a suggestion
(edge "phash_match", never auto-merged: stock photos are shared by unrelated stores).
"""

import asyncio
import hashlib
import io
import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

import httpx
from PIL import ImageOps
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Evidence
from app.models.identity import Profile
from app.models.images import Image, Notification
from app.models.system import Snapshot
from app.services import embeddings, imaging
from app.services.identity.service import IdentityService
from app.services.image_match import find_matches
from app.services.settings import get_setting

logger = logging.getLogger(__name__)
MAX_DOWNLOAD = 8 * 1024 * 1024
THUMB_SIZE = 640

Downloader = Callable[[str], Awaitable[bytes]]


async def http_download(url: str) -> bytes:
    async with (
        httpx.AsyncClient(timeout=15, follow_redirects=True) as client,
        client.stream("GET", url, headers={"User-Agent": "Mozilla/5.0"}) as r,
    ):
        r.raise_for_status()
        if not r.headers.get("content-type", "").startswith("image/"):
            raise ValueError("not an image")
        data = bytearray()
        async for chunk in r.aiter_bytes():
            data += chunk
            if len(data) > MAX_DOWNLOAD:
                raise ValueError("image too large")
        return bytes(data)


class ImageIndexService:
    def __init__(
        self,
        session: AsyncSession,
        s3,
        bucket: str,
        crypto: IdentifierCrypto,
        download: Downloader = http_download,
    ):
        self.s = session
        self.s3 = s3
        self.bucket = bucket
        self.crypto = crypto
        self.download = download

    # ---------- queueing store photos from a snapshot ----------

    async def queue_snapshot_photos(self, snapshot: Snapshot) -> list[Image]:
        """One pending image per new photo URL of this store (indexed by the worker)."""
        if not snapshot.image_urls or snapshot.target_type != "profile":
            return []
        limit = int(await get_setting(self.s, "store_photos_per_snapshot"))
        known = set(
            await self.s.scalars(
                select(Image.source_url).where(
                    Image.profile_id == snapshot.target_id, Image.source == "store_photo"
                )
            )
        )
        created = []
        for url in snapshot.image_urls[:limit]:
            if url in known:
                continue
            image = Image(
                source="store_photo",
                profile_id=snapshot.target_id,
                snapshot_id=snapshot.id,
                source_url=url,
            )
            self.s.add(image)
            created.append(image)
        await self.s.flush()
        return created

    # ---------- indexing ----------

    async def index(self, image_id: uuid.UUID) -> str:
        image = await self.s.get(Image, image_id, with_for_update=True)
        if image is None or image.status != "pending":
            return "ignored"
        try:
            data = await self._bytes(image)
            img = await asyncio.to_thread(imaging.open_image, data)
            shown = ImageOps.exif_transpose(img)
            sha = hashlib.sha256(data).digest()
            if image.source == "store_photo":
                duplicate = await self.s.scalar(
                    select(Image.id).where(
                        Image.profile_id == image.profile_id,
                        Image.source == "store_photo",
                        Image.sha256 == sha,
                        Image.id != image.id,
                    )
                )
                if duplicate:  # same file under another URL (CDN resize params...)
                    await self.s.delete(image)
                    await self.s.flush()
                    return "duplicate"
                image.storage_key = await asyncio.to_thread(self._store_thumbnail, image.id, shown)
            image.sha256 = sha
            image.width, image.height = shown.width, shown.height
            image.phash = await asyncio.to_thread(imaging.phash64, img)
            vector = await asyncio.to_thread(embeddings.embed, img)
            if vector is not None:
                image.embedding, image.embedding_model = vector, embeddings.model_name()
            image.status, image.indexed_at = "indexed", datetime.now(UTC)
            await self.s.flush()
        except Exception as exc:
            logger.warning("indexing image %s failed: %r", image_id, exc)
            image.status = "failed"
            await self.s.flush()
            return "failed"
        await self._react_to_matches(image)
        return "indexed"

    async def _bytes(self, image: Image) -> bytes:
        if image.source == "store_photo":
            return await self.download(image.source_url)
        ev = await self.s.get_one(Evidence, image.evidence_id)
        return await asyncio.to_thread(
            lambda: self.s3.get_object(Bucket=self.bucket, Key=ev.storage_key)["Body"].read()
        )

    def _store_thumbnail(self, image_id: uuid.UUID, img, prefix: str = "store-photos") -> str:
        thumb = img.convert("RGB")
        thumb.thumbnail((THUMB_SIZE, THUMB_SIZE))
        buf = io.BytesIO()
        thumb.save(buf, format="JPEG", quality=85)  # re-encode: no metadata kept
        key = f"{prefix}/{image_id}.jpg"
        self.s3.put_object(
            Bucket=self.bucket, Key=key, Body=buf.getvalue(), ContentType="image/jpeg"
        )
        return key

    # ---------- matches ----------

    async def _react_to_matches(self, image: Image) -> None:
        if image.source not in ("store_photo", "original") or image.profile_id is None:
            return
        for match in await find_matches(self.s, image, public=True):
            other = match.image
            if other.profile_id in (None, image.profile_id):
                continue
            pair = {image.source, other.source}
            if pair == {"store_photo", "original"}:
                original, copy = (other, image) if other.source == "original" else (image, other)
                await self._alert_owner(original, copy, match.kind)
            if pair <= {"store_photo", "original"}:
                await self._suggest_link(image.profile_id, other.profile_id, image.id)

    async def _alert_owner(self, original: Image, copy: Image, kind: str) -> None:
        if original.owner_user_id is None:
            return
        store = await self.s.get(Profile, copy.profile_id)
        exists = await self.s.scalar(
            select(Notification.id).where(
                Notification.user_id == original.owner_user_id,
                Notification.kind == "photo_used_elsewhere",
                Notification.payload["copy_image_id"].astext == str(copy.id),
            )
        )
        if exists or store is None:
            return
        self.s.add(
            Notification(
                user_id=original.owner_user_id,
                kind="photo_used_elsewhere",
                payload={
                    "original_image_id": str(original.id),
                    "copy_image_id": str(copy.id),
                    "match": kind,
                    "store": {
                        "platform": store.platform_code,
                        "handle": store.current_handle,
                        "url": store.url,
                    },
                },
            )
        )
        await self.s.flush()

    async def _suggest_link(self, a_profile: uuid.UUID, b_profile: uuid.UUID, image_id) -> None:
        a = await self.s.get(Profile, a_profile)
        b = await self.s.get(Profile, b_profile)
        if a is None or b is None:
            return
        await IdentityService(self.s, self.crypto).add_edge(
            a.identifier_id,
            b.identifier_id,
            "phash_match",
            source_type="image",
            source_id=str(image_id),
        )
