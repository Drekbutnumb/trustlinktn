"""Pictures in posts and comments: presigned upload (like evidence), then a clean copy.

1. create_upload: validate type/size, `pending_upload` row, presigned PUT to
   media/{user}/{id} (the client uploads straight to storage).
2. complete: the file really is the declared type (magic bytes), the size matches, then
   a re-encoded copy is stored (media/{id}.jpg, max 2048 px) plus a thumbnail
   (media/thumbs/{id}.jpg, max 480 px). Re-encoding drops EXIF/GPS (public content must
   not leak where a photo was taken), freezes the bytes (the upload URL can't swap them
   later) and makes HEIC viewable in browsers. sha256 and pHash are kept for matching.
3. attach: only your own ready, unattached media, when you create a post/comment.
4. store-post photos go into the image index as the store's photos; if a photo is a
   registered original of another store (or was seen earlier on another store), the
   media gets that fact (media.facts), shown on the post. Facts, never verdicts.
"""

import asyncio
import contextlib
import hashlib
import io
import logging
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from botocore.exceptions import ClientError
from PIL import Image as PILImage
from PIL import ImageOps
from redis.asyncio import Redis
from sqlalchemy import and_, delete, func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.community import Media, Post
from app.models.identity import IdentifierLink, Profile
from app.models.images import Image
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.system import OutboxJob
from app.models.users import User
from app.services import embeddings, imaging
from app.services.evidence import sniff_matches
from app.services.image_index import ImageIndexService
from app.services.image_match import cluster_profile_ids, find_matches
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

DISPLAY_MAX_PX = 2048
THUMB_MAX_PX = 480
JPEG_QUALITY = 85
# media.facts key of a "seen earlier" match on a profile that isn't public (staff only,
# never shown on the post).
STAFF_SEEN_EARLIER = "seen_earlier_on_staff"


@dataclass
class MediaTicket:
    media: Media
    upload_url: str
    headers: dict[str, str]
    expires_in: int


@dataclass
class _Rendered:
    sha256: bytes
    phash: int
    display: bytes
    thumb: bytes
    width: int
    height: int


def render(data: bytes) -> _Rendered:
    """Decode, orient, fingerprint and re-encode an uploaded picture (CPU, no I/O).
    Raises ValueError/OSError if it isn't a readable image."""
    img = imaging.open_image(data)
    phash = imaging.phash64(img)
    shown = ImageOps.exif_transpose(img)
    if shown.mode in ("RGBA", "LA", "P"):
        rgba = shown.convert("RGBA")
        flat = PILImage.new("RGB", rgba.size, (255, 255, 255))
        flat.paste(rgba, mask=rgba.getchannel("A"))
        shown = flat
    else:
        shown = shown.convert("RGB")

    def encode(max_px: int) -> tuple[bytes, int, int]:
        copy = shown.copy()
        copy.thumbnail((max_px, max_px))
        buf = io.BytesIO()
        copy.save(buf, format="JPEG", quality=JPEG_QUALITY, optimize=True)
        return buf.getvalue(), copy.width, copy.height

    display, width, height = encode(DISPLAY_MAX_PX)
    thumb, _, _ = encode(THUMB_MAX_PX)
    return _Rendered(hashlib.sha256(data).digest(), phash, display, thumb, width, height)


class MediaService:
    def __init__(self, session: AsyncSession, redis: Redis | None, s3, s3_public, bucket: str):
        self.s = session
        self.redis = redis
        self.s3 = s3
        self.s3_public = s3_public
        self.bucket = bucket

    # ---------- upload ----------

    async def create_upload(self, user: User, mime: str, size_bytes: int) -> MediaTicket:
        allowed = list(await get_setting(self.s, "community_media_mimes"))
        if mime not in allowed:
            raise ValidationFailedError(
                f"file type not allowed (allowed: {', '.join(allowed)})", code="invalid_file_type"
            )
        max_mb = int(await get_setting(self.s, "community_media_max_mb"))
        if not 0 < size_bytes <= max_mb * 1024 * 1024:
            raise ValidationFailedError(f"file too large (max {max_mb} MB)", code="file_too_large")
        if self.redis is not None:
            daily = int(await get_setting(self.s, "community_media_uploads_per_day"))
            await hit(self.redis, f"community:media:{user.id}", daily, 86_400)

        media_id = uuid.uuid4()
        media = Media(
            id=media_id,
            uploader_user_id=user.id,
            storage_key=f"media/{user.id}/{media_id}",
            mime=mime,
            size_bytes=size_bytes,
            status="pending_upload",
        )
        self.s.add(media)
        await self.s.flush()
        await self.s.refresh(media)
        ttl = int(await get_setting(self.s, "community_media_upload_url_ttl_seconds"))
        url = await asyncio.to_thread(
            self.s3_public.generate_presigned_url,
            "put_object",
            Params={
                "Bucket": self.bucket,
                "Key": media.storage_key,
                "ContentType": mime,
                "ContentLength": size_bytes,
            },
            ExpiresIn=ttl,
        )
        return MediaTicket(media, url, {"Content-Type": mime}, ttl)

    async def complete(self, user: User, media_id: uuid.UUID) -> Media:
        media = await self.s.get(Media, media_id, with_for_update=True, populate_existing=True)
        if media is None or media.uploader_user_id != user.id:
            raise NotFoundError("picture not found", code="media_not_found")
        if media.status == "ready":
            return media
        if media.status != "pending_upload":
            raise AppError("this picture was refused, upload it again", code="media_rejected")
        raw_key = media.storage_key
        try:
            data = await asyncio.to_thread(self._read, raw_key, media.size_bytes)
        except ClientError as exc:
            raise AppError("file not uploaded yet", code="upload_missing") from exc
        if data is None or len(data) != media.size_bytes:
            await self._reject(media, raw_key)
            raise ValidationFailedError("uploaded size doesn't match", code="upload_mismatch")
        if not sniff_matches(media.mime, data[:16]):
            await self._reject(media, raw_key)
            raise ValidationFailedError(
                "file content doesn't match its type", code="invalid_file_type"
            )
        try:
            out = await asyncio.to_thread(render, data)
        except (OSError, ValueError, SyntaxError, PILImage.DecompressionBombError) as exc:
            await self._reject(media, raw_key)
            raise ValidationFailedError("this picture can't be read", code="invalid_image") from exc

        display_key, thumb_key = f"media/{media.id}.jpg", f"media/thumbs/{media.id}.jpg"
        await asyncio.to_thread(self._put, display_key, out.display)
        await asyncio.to_thread(self._put, thumb_key, out.thumb)
        media.storage_key, media.thumb_key = display_key, thumb_key
        media.mime = "image/jpeg"
        media.sha256, media.phash = out.sha256, out.phash
        media.width, media.height = out.width, out.height
        media.status = "ready"
        await self.s.flush()
        await asyncio.to_thread(self._discard, raw_key)
        return media

    def _read(self, key: str, expected: int) -> bytes | None:
        head = self.s3.head_object(Bucket=self.bucket, Key=key)
        if head["ContentLength"] != expected:
            return None
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def _put(self, key: str, body: bytes) -> None:
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=body, ContentType="image/jpeg")

    def _discard(self, *keys: str) -> None:
        for key in keys:
            with contextlib.suppress(ClientError):  # a stray object is harmless
                self.s3.delete_object(Bucket=self.bucket, Key=key)

    async def _reject(self, media: Media, raw_key: str) -> None:
        media.status = "rejected"
        await self.s.flush()
        await self.s.commit()  # keep the refusal even though the request fails
        await asyncio.to_thread(self._discard, raw_key)

    # ---------- attach ----------

    async def attachable(
        self, user: User, media_ids: Sequence[uuid.UUID], max_count: int
    ) -> list[Media]:
        """The user's own ready, unattached media, in the given order (validated before
        the post/comment is created)."""
        ids = list(dict.fromkeys(media_ids))
        if not ids:
            return []
        if len(ids) > max_count:
            raise ValidationFailedError(
                f"too many pictures (max {max_count})", code="too_many_media"
            )
        rows = {
            m.id: m
            for m in await self.s.scalars(select(Media).where(Media.id.in_(ids)).with_for_update())
        }
        for media_id in ids:
            m = rows.get(media_id)
            if (
                m is None
                or m.uploader_user_id != user.id
                or m.status != "ready"
                or m.post_id is not None
                or m.comment_id is not None
            ):
                raise ValidationFailedError(
                    "upload the pictures first (POST /media/uploads, then complete)",
                    code="media_invalid",
                )
        return [rows[i] for i in ids]

    @staticmethod
    def attach(rows: Sequence[Media], *, post_id: uuid.UUID | None = None, comment_id=None) -> None:
        for position, m in enumerate(rows):
            m.post_id, m.comment_id, m.position = post_id, comment_id, position

    # ---------- store-post photos: image index + stolen-photo fact ----------

    async def index_store_photos(self, rows: Sequence[Media], store: Profile, user: User) -> None:
        """Adds the photos to the image index as this store's photos and records the
        public fact when another store registered (or showed earlier) the same photo.
        pHash + sha256 matching (fast, in the request); a community.media_ready job per
        photo lets the AI module add more (flags, embeddings)."""
        if not rows:
            return
        own_profiles = await self._own_profiles(store, user)
        seen_earlier = bool(await get_setting(self.s, "community_photo_fact_seen_earlier"))
        indexer = ImageIndexService(self.s, self.s3, self.bucket, get_crypto())
        for m in rows:
            image = await self._store_image(m, store)
            m.image_id = image.id
            m.facts = await self._photo_fact(image, user, own_profiles, seen_earlier)
            # Tell the owner of a registered original + suggest the store link (as the
            # store crawler does).
            await indexer._react_to_matches(image)
            self.s.add(OutboxJob(job_type="community.media_ready", payload={"media_id": str(m.id)}))
        await self.s.flush()

    async def embed_store_photo(self, media_id: uuid.UUID) -> str:
        """Worker (community.media_ready): adds the image embedding (CLIP) to a store-post
        photo's index entry, then matches it again, so cropped or filtered copies are
        found too (the request matched sha256 + pHash only; the model is too heavy for
        the API process). A new fact is recorded only while the photo has none, and the
        owner of a registered original is told (once) like with the store crawler.
        -> embedded | skipped | unavailable"""
        media = await self.s.get(Media, media_id, with_for_update=True)
        if media is None or media.image_id is None or media.post_id is None:
            return "skipped"
        image = await self.s.get(Image, media.image_id, with_for_update=True)
        if image is None or image.embedding is not None or not embeddings.enabled():
            return "skipped"
        key = media.thumb_key or media.storage_key
        try:
            data = await asyncio.to_thread(
                lambda: self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()
            )
            img = await asyncio.to_thread(imaging.open_image, data)
        except (ClientError, OSError, ValueError) as exc:
            logger.warning("store photo %s: can't read %s: %r", media.id, key, exc)
            return "unavailable"
        vector = await asyncio.to_thread(embeddings.embed, img)
        if vector is None:
            return "unavailable"
        image.embedding, image.embedding_model = vector, embeddings.model_name()
        await self.s.flush()
        store = await self.s.get(Profile, image.profile_id) if image.profile_id else None
        user = await self.s.get(User, media.uploader_user_id)
        public_fact = bool((media.facts or {}).keys() - {STAFF_SEEN_EARLIER})
        if not public_fact and store is not None and user is not None:
            own_profiles = await self._own_profiles(store, user)
            seen_earlier = bool(await get_setting(self.s, "community_photo_fact_seen_earlier"))
            media.facts = await self._photo_fact(image, user, own_profiles, seen_earlier)
        await ImageIndexService(self.s, self.s3, self.bucket, get_crypto())._react_to_matches(image)
        await self.s.flush()
        return "embedded"

    async def _own_profiles(self, store: Profile, user: User) -> set[uuid.UUID]:
        """The store, its linked profiles (same cluster) and every store the user owns
        or owned: a photo seen there is theirs, not someone else's."""
        own = {store.id}
        cluster_id = await self.s.scalar(
            select(IdentifierLink.cluster_id).where(
                IdentifierLink.identifier_id == store.identifier_id,
                IdentifierLink.removed_at.is_(None),
            )
        )
        if cluster_id is not None:
            own |= set(await cluster_profile_ids(self.s, cluster_id))
        own |= set(
            await self.s.scalars(
                select(OwnershipPeriod.profile_id).where(OwnershipPeriod.user_id == user.id)
            )
        )
        return own

    async def _store_image(self, m: Media, store: Profile) -> Image:
        """The store's index entry for this photo (one per store and sha256). Insert or
        keep the existing row in one statement: the same photo posted twice at the same
        moment (two tabs) must not fail on the unique index."""
        await self.s.execute(
            insert(Image)
            .values(
                source="store_photo",
                status="indexed",
                profile_id=store.id,
                storage_key=m.thumb_key,
                sha256=m.sha256,
                phash=m.phash,
                width=m.width,
                height=m.height,
                indexed_at=datetime.now(UTC),
            )
            .on_conflict_do_nothing(
                index_elements=["profile_id", "sha256"],
                index_where=text("source = 'store_photo'"),
            )
        )
        return await self.s.scalar(
            select(Image).where(
                Image.profile_id == store.id,
                Image.source == "store_photo",
                Image.sha256 == m.sha256,
            )
        )

    async def _photo_fact(
        self, image: Image, user: User, own_profiles: set[uuid.UUID], seen_earlier: bool
    ) -> dict[str, Any] | None:
        matches = await find_matches(self.s, image, public=True)

        def own(m) -> bool:
            return m.image.profile_id in own_profiles or m.image.owner_user_id == user.id

        # Registration proves who had the photo first: the store's own registered
        # original means the photo is theirs, whoever showed it elsewhere (the victim of
        # a copy is never flagged).
        if any(m.image.source == "original" and own(m) for m in matches):
            return None
        others = [m for m in matches if m.image.profile_id is not None and not own(m)]
        registered = next((m for m in others if m.image.source == "original"), None)
        if registered is not None:
            return {"registered_original_of": await self._fact(registered)}
        if seen_earlier:
            earlier = [
                m
                for m in others
                if m.image.source == "store_photo" and m.image.created_at < image.created_at
            ]
            # Only a store that is public on the site is named: a profile we only
            # crawled (looked up or reported) must not be confirmed as "in our records".
            # Otherwise the match is kept for staff only (never shown on the post).
            public = await self._public_profiles({m.image.profile_id for m in earlier})
            shown = next((m for m in earlier if m.image.profile_id in public), None)
            if shown is not None:
                return {"seen_earlier_on": await self._fact(shown)}
            if earlier:
                return {STAFF_SEEN_EARLIER: await self._fact(earlier[0])}
        return None

    async def _public_profiles(self, profile_ids: set[uuid.UUID]) -> set[uuid.UUID]:
        """Profiles public on the site: verified by an owner now, or posting as a store."""
        if not profile_ids:
            return set()
        verified = await self.s.scalars(
            select(OwnershipPeriod.profile_id).where(
                OwnershipPeriod.profile_id.in_(profile_ids),
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > func.now(),
            )
        )
        posting = await self.s.scalars(
            select(Post.store_profile_id).where(
                Post.store_profile_id.in_(profile_ids), Post.status == "visible"
            )
        )
        return set(verified) | set(posting)

    async def _fact(self, match) -> dict[str, Any]:
        store = await self.s.get_one(Profile, match.image.profile_id)
        return {
            "profile_id": str(store.id),
            "platform": store.platform_code,
            "handle": store.current_handle,
            "url": store.url,
            "first_seen": match.image.created_at.date().isoformat(),
            "match": match.kind,
        }


# ---------- cleanup (daily cron, community/jobs.py) ----------

CLEANUP_BATCH = 500


def media_keys(m: Media) -> set[str]:
    """Every storage object a picture may have: the raw upload, the clean copy and
    the thumbnail."""
    keys = {
        f"media/{m.uploader_user_id}/{m.id}",
        f"media/{m.id}.jpg",
        f"media/thumbs/{m.id}.jpg",
        m.storage_key,
    }
    if m.thumb_key:
        keys.add(m.thumb_key)
    return keys


async def cleanup_orphans(session: AsyncSession, s3, bucket: str) -> int:
    """Deletes pictures nobody will use: never uploaded or refused after
    community_media_orphan_hours, ready but never attached to a post or comment after
    community_media_unattached_days. Storage objects first, then the rows (a missing
    object is fine). Attached pictures, indexed store photos and a store's logo or cover
    (`store_details`) are never touched.
    The caller commits; returns how many rows were deleted."""
    now = datetime.now(UTC)
    orphan_cutoff = now - timedelta(
        hours=int(await get_setting(session, "community_media_orphan_hours"))
    )
    unattached_cutoff = now - timedelta(
        days=int(await get_setting(session, "community_media_unattached_days"))
    )
    rows = list(
        await session.scalars(
            select(Media)
            .where(
                Media.post_id.is_(None),
                Media.comment_id.is_(None),
                Media.image_id.is_(None),
                # a store's logo or cover is a picture in use, never attached to a post
                Media.id.not_in(
                    select(StoreDetails.logo_media_id).where(
                        StoreDetails.logo_media_id.is_not(None)
                    )
                ),
                Media.id.not_in(
                    select(StoreDetails.cover_media_id).where(
                        StoreDetails.cover_media_id.is_not(None)
                    )
                ),
                or_(
                    and_(
                        Media.status.in_(("pending_upload", "rejected")),
                        Media.created_at < orphan_cutoff,
                    ),
                    and_(Media.status == "ready", Media.created_at < unattached_cutoff),
                ),
            )
            .order_by(Media.created_at)
            .limit(CLEANUP_BATCH)
            .with_for_update(skip_locked=True)
        )
    )
    if not rows:
        return 0

    def _delete_objects() -> None:
        for m in rows:
            for key in media_keys(m):
                with contextlib.suppress(ClientError):
                    s3.delete_object(Bucket=bucket, Key=key)

    await asyncio.to_thread(_delete_objects)
    await session.execute(delete(Media).where(Media.id.in_([m.id for m in rows])))
    return len(rows)
