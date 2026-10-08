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
5. Files in replies (COM-6): one PDF (setting community_media_file_*), kept as sent after the
   same checks (real type, size) and a frozen copy; posts never take a file.
6. The automatic check (COM-6, setting community_media_check): when a picture is complete, the
   lines of text holding a phone number (OCR) and the faces are found and kept in
   media.facts["check"] (fractions of the picture). A picture where something listed in
   community_media_check_blocks is visible ("flag") can't join a post or a reply until it is
   masked (`mask`: solid boxes, a new clean copy) or replaced. Facts for the sender, never a
   verdict; a check that can't run lets the picture through ("not_checked").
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
from sqlalchemy import Text, and_, cast, delete, exists, func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.commerce import Order, StoreRating
from app.models.community import Media, Post
from app.models.identity import IdentifierLink, Profile
from app.models.images import Image
from app.models.messaging import ConversationMessage
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.system import OutboxJob
from app.models.users import User
from app.services import embeddings, imaging
from app.services.claims import ConflictError
from app.services.evidence import sniff_matches
from app.services.faces import load_params as load_face_params
from app.services.image_index import ImageIndexService
from app.services.image_match import cluster_profile_ids, find_matches
from app.services.ocr import get_ocr_engine, phones_in_text
from app.services.reviews.in_use import ensure_not_on_a_review
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

DISPLAY_MAX_PX = 2048
THUMB_MAX_PX = 480
JPEG_QUALITY = 85
MASK_PADDING_PX = 4
# media.facts key of a "seen earlier" match on a profile that isn't public (staff only,
# never shown on the post).
STAFF_SEEN_EARLIER = "seen_earlier_on_staff"
# media.facts key of the automatic check: {"checked": bool, "phones": [[x, y, w, h]], "faces":
# [[x, y, w, h]], "masked": ["phone", "face"]} (boxes as fractions of the picture).
CHECK_KEY = "check"
CHECK_KINDS = {"phone": "phones", "face": "faces"}  # a kind -> its list in the check


class MediaFlaggedError(ValidationFailedError):
    """422 media_flagged: a phone number (or a face, by setting) is visible on a picture."""

    code = "media_flagged"

    def __init__(self, media_ids: Sequence[uuid.UUID]):
        super().__init__(
            "a phone number or a face is visible on a picture: mask it or send another one",
            code="media_flagged",
        )
        self.extra = {"media_ids": [str(i) for i in media_ids]}


def check_state(check: dict[str, Any] | None, blocks: Sequence[str]) -> str:
    """ok | flag | masked | not_checked, from media.facts["check"] and the blocking kinds."""
    if not check or not check.get("checked"):
        return "not_checked"
    masked = set(check.get("masked") or [])
    if any(check.get(CHECK_KINDS[k]) and k not in masked for k in blocks if k in CHECK_KINDS):
        return "flag"
    return "masked" if masked else "ok"


def _with_check(old: dict[str, Any] | None, facts: dict[str, Any] | None) -> dict[str, Any] | None:
    """New photo facts that keep the picture's automatic check."""
    out = dict(facts or {})
    if old and CHECK_KEY in old:
        out[CHECK_KEY] = old[CHECK_KEY]
    return out or None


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

    async def file_mimes(self) -> list[str]:
        """The file types a reply may carry (a PDF); none when replies take no file."""
        if int(await get_setting(self.s, "community_files_per_comment")) <= 0:
            return []
        return [str(m) for m in await get_setting(self.s, "community_media_file_mimes")]

    async def create_upload(self, user: User, mime: str, size_bytes: int) -> MediaTicket:
        images = list(await get_setting(self.s, "community_media_mimes"))
        files = await self.file_mimes()
        if mime not in images and mime not in files:
            raise ValidationFailedError(
                f"file type not allowed (allowed: {', '.join(images + files)})",
                code="invalid_file_type",
            )
        max_mb = int(
            await get_setting(
                self.s, "community_media_file_max_mb" if mime in files else "community_media_max_mb"
            )
        )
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
        if media.mime in await self.file_mimes():
            return await self._complete_file(media, raw_key, data)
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
        check = await self._check(out.display)
        if check is not None:
            media.facts = {**(media.facts or {}), CHECK_KEY: check}
        await self.s.flush()
        await asyncio.to_thread(self._discard, raw_key)
        return media

    async def _complete_file(self, media: Media, raw_key: str, data: bytes) -> Media:
        """A file (PDF) in a reply: kept as sent, but from a frozen copy (the upload URL can't
        swap the bytes later)."""
        key = f"media/{media.id}.pdf"
        await asyncio.to_thread(self._put, key, data, media.mime)
        media.storage_key = key
        media.sha256 = hashlib.sha256(data).digest()
        media.status = "ready"
        await self.s.flush()
        await asyncio.to_thread(self._discard, raw_key)
        return media

    # ---------- the automatic check: numbers and faces ----------

    async def _check(self, display: bytes) -> dict[str, Any] | None:
        """media.facts["check"] of a picture (its clean display copy), or None when the check
        is off. Never fails the upload: a check that can't run says `checked: false`."""
        if not bool(await get_setting(self.s, "community_media_check")):
            return None
        try:
            img = await asyncio.to_thread(imaging.open_image, display)
            words = await asyncio.to_thread(get_ocr_engine().read, img)
            faces: list[imaging.Box] = []
            if get_settings().face_detection:
                await load_face_params(self.s)  # the thresholds (settings rows)
                faces = await imaging.find_faces(img)
        except Exception:  # a help, not a requirement (like the evidence pipeline)
            logger.exception("the automatic check of a picture failed")
            return {"checked": False}
        width, height = img.size

        def fractions(box: imaging.Box) -> list[float]:
            return [
                round(max(0.0, box.x / width), 4),
                round(max(0.0, box.y / height), 4),
                round(min(1.0, box.w / width), 4),
                round(min(1.0, box.h / height), 4),
            ]

        return {
            "checked": True,
            "phones": [fractions(w.box) for w in words if phones_in_text(w.text)],
            "faces": [fractions(b) for b in faces],
            "masked": [],
        }

    async def mask(self, user: User, media_id: uuid.UUID, kinds: Sequence[str]) -> Media:
        """Covers what the check found (the lines with a phone number, the faces: `kinds`) with
        solid boxes, on a picture you sent and did not publish yet. The clean copy and its
        thumbnail are replaced (the unmasked copy is gone), the picture is fingerprinted again."""
        media = await self.s.get(Media, media_id, with_for_update=True, populate_existing=True)
        if media is None or media.uploader_user_id != user.id:
            raise NotFoundError("picture not found", code="media_not_found")
        if (
            media.post_id is not None
            or media.comment_id is not None
            or media.product_id is not None
            or media.product_comment_id is not None
        ):
            raise ConflictError("this picture is already published", code="media_attached")
        check = (media.facts or {}).get(CHECK_KEY)
        if media.status != "ready" or not (check or {}).get("checked"):
            raise ValidationFailedError("this picture can't be masked", code="not_maskable")
        done = set(check.get("masked") or [])
        todo = [
            k
            for k in dict.fromkeys(kinds)
            if k in CHECK_KINDS and k not in done and check.get(CHECK_KINDS[k])
        ]  # the kinds that have something to cover
        fractions = [box for k in todo for box in check.get(CHECK_KINDS[k]) or []]
        if not fractions:
            raise ValidationFailedError("there is nothing to mask here", code="nothing_to_mask")
        key = media.storage_key
        data = await asyncio.to_thread(
            lambda: self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        )

        def redraw() -> _Rendered:
            img = imaging.open_image(data)
            boxes = [
                imaging.Box(
                    round(x * img.width),
                    round(y * img.height),
                    round(w * img.width),
                    round(h * img.height),
                )
                for x, y, w, h in fractions
            ]
            return render(imaging.render_redacted(img, boxes, MASK_PADDING_PX))

        out = await asyncio.to_thread(redraw)
        await asyncio.to_thread(self._put, media.storage_key, out.display)
        await asyncio.to_thread(self._put, media.thumb_key, out.thumb)
        media.sha256, media.phash = out.sha256, out.phash
        media.width, media.height = out.width, out.height
        media.facts = {
            **(media.facts or {}),
            CHECK_KEY: {**check, "masked": sorted(done | set(todo))},
        }
        await self.s.flush()
        return media

    def _read(self, key: str, expected: int) -> bytes | None:
        head = self.s3.head_object(Bucket=self.bucket, Key=key)
        if head["ContentLength"] != expected:
            return None
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def _put(self, key: str, body: bytes, content_type: str = "image/jpeg") -> None:
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=body, ContentType=content_type)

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
        self,
        user: User,
        media_ids: Sequence[uuid.UUID],
        max_count: int,
        *,
        max_files: int = 0,
        for_review: bool = False,
    ) -> list[Media]:
        """The user's own ready, unattached media, in the given order (validated before
        the post/comment is created). `max_count` pictures and `max_files` files (a PDF; 0 =
        none: posts take none). A picture where the automatic check found a phone number (or
        what community_media_check_blocks lists) is refused until it is masked. A picture that is
        on a review is `409 media_in_use` (a review's own photos are the caller's check:
        `for_review`)."""
        ids = list(dict.fromkeys(media_ids))
        if not ids:
            return []
        if len(ids) > max_count + max_files:
            raise ValidationFailedError(
                f"too many pictures (max {max_count})", code="too_many_media"
            )
        rows = {
            m.id: m
            for m in await self.s.scalars(select(Media).where(Media.id.in_(ids)).with_for_update())
        }
        # a photo sent in a conversation stays in that conversation (private to its two sides)
        in_messages = set(
            await self.s.scalars(
                select(ConversationMessage.media_id).where(ConversationMessage.media_id.in_(ids))
            )
        )
        for media_id in ids:
            m = rows.get(media_id)
            if (
                m is None
                or m.uploader_user_id != user.id
                or m.status != "ready"
                or m.post_id is not None
                or m.comment_id is not None
                or m.product_id is not None
                or m.product_comment_id is not None
                or media_id in in_messages
            ):
                raise ValidationFailedError(
                    "upload the pictures first (POST /media/uploads, then complete)",
                    code="media_invalid",
                )
        if not for_review:
            await ensure_not_on_a_review(self.s, ids)
        ordered = [rows[i] for i in ids]
        files = [m for m in ordered if not m.mime.startswith("image/")]
        if files and not max_files:
            raise ValidationFailedError("a file can't join this", code="file_not_allowed")
        if len(files) > max_files:
            raise ValidationFailedError(f"too many files (max {max_files})", code="too_many_files")
        if len(ordered) - len(files) > max_count:
            raise ValidationFailedError(
                f"too many pictures (max {max_count})", code="too_many_media"
            )
        blocks = [str(k) for k in await get_setting(self.s, "community_media_check_blocks")]
        flagged = [
            m.id
            for m in ordered
            if m.mime.startswith("image/")
            and check_state((m.facts or {}).get(CHECK_KEY), blocks) == "flag"
        ]
        if flagged:
            raise MediaFlaggedError(flagged)
        return ordered

    @staticmethod
    def attach(
        rows: Sequence[Media],
        *,
        post_id: uuid.UUID | None = None,
        comment_id=None,
        product_comment_id=None,
    ) -> None:
        """Puts the pictures on a post, a reply or a product's comment (CAT-8), in this order."""
        for position, m in enumerate(rows):
            m.post_id, m.comment_id, m.position = post_id, comment_id, position
            m.product_comment_id = product_comment_id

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
            m.facts = _with_check(
                m.facts, await self._photo_fact(image, user, own_profiles, seen_earlier)
            )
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
        # store-post photos and product photos (CAT-3) are a store's photos
        if (
            media is None
            or media.image_id is None
            or (media.post_id is None and media.product_id is None)
        ):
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
        public_fact = bool((media.facts or {}).keys() - {STAFF_SEEN_EARLIER, CHECK_KEY})
        if not public_fact and store is not None and user is not None:
            own_profiles = await self._own_profiles(store, user)
            seen_earlier = bool(await get_setting(self.s, "community_photo_fact_seen_earlier"))
            media.facts = _with_check(
                media.facts, await self._photo_fact(image, user, own_profiles, seen_earlier)
            )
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
        f"media/{m.id}.pdf",
        f"media/thumbs/{m.id}.jpg",
        m.storage_key,
    }
    if m.thumb_key:
        keys.add(m.thumb_key)
    return keys


async def cleanup_orphans(session: AsyncSession, s3, bucket: str) -> int:
    """Deletes pictures nobody will use: never uploaded or refused after
    community_media_orphan_hours, ready but never attached to a post, a reply, a product or a
    product's comment after community_media_unattached_days. Storage objects first, then the rows
    (a missing object is fine). Attached pictures, indexed store photos and a store's logo or cover
    (`store_details`), a photo of a conversation's message, an order's parcel or a review are never
    touched. The caller commits; returns how many rows were deleted."""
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
                Media.product_id.is_(None),
                Media.product_comment_id.is_(None),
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
                # a photo sent in a conversation, or kept as the parcel photo of an order, is in use
                Media.id.not_in(
                    select(ConversationMessage.media_id).where(
                        ConversationMessage.media_id.is_not(None)
                    )
                ),
                Media.id.not_in(
                    select(Order.as_pictured_media_id).where(
                        Order.as_pictured_media_id.is_not(None)
                    )
                ),
                # a photo on a review (REV-1) is in use: the review keeps its media ids in `photos`
                ~exists().where(
                    StoreRating.photos.contains(
                        func.jsonb_build_array(
                            func.jsonb_build_object("media_id", cast(Media.id, Text))
                        )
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
