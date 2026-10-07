"""A product's photos (CAT-3): the pictures a store uploaded with `POST /media/uploads` + complete,
attached to a product, in order.

- Only my own finished (`ready`), unattached pictures. A picture where the automatic check found a
  phone number (or what `community_media_check_blocks` lists) is refused until it is masked.
- A photo goes into the image index as the store's photo, like the photos of a store post
  (`MediaService.index_store_photos`): when another store registered or showed the same photo, the
  photo carries that fact. The check flags, never blocks.
- At most `product_photos_max`; a product that is sent (published, scheduled, in review) keeps at
  least one.
- Removing a photo detaches it (the index keeps what the store showed: history over overwrite).
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import Product
from app.models.community import Media
from app.models.users import User
from app.services.catalogue.common import (
    LIVE_STATUSES,
    ProductFieldError,
    ProductIncompleteError,
    ensure_editable,
    owned_product,
    refresh_completeness,
    settings_limits,
)
from app.services.community.media import CHECK_KEY, MediaFlaggedError, MediaService, check_state
from app.services.my_store import require_my_verified_store
from app.services.reviews.in_use import ensure_not_on_a_review
from app.services.settings import get_setting


class ProductPhotoService:
    def __init__(self, session: AsyncSession, media: MediaService):
        self.s = session
        self.media = media

    async def _photos(self, product_id: uuid.UUID) -> list[Media]:
        return list(
            await self.s.scalars(
                select(Media)
                .where(Media.product_id == product_id)
                .order_by(Media.position, Media.id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        )

    async def add(self, user: User, product_id: uuid.UUID, media_id: uuid.UUID) -> Product:
        """Attaches one of my finished uploads as the product's last photo."""
        ref = await require_my_verified_store(self.s, user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        media = await self.s.get(Media, media_id, with_for_update=True, populate_existing=True)
        if (
            media is None
            or media.uploader_user_id != user.id
            or media.status != "ready"
            or not media.mime.startswith("image/")
            or media.post_id is not None
            or media.comment_id is not None
            or media.product_id is not None
            or media.product_comment_id is not None
        ):
            raise ValidationFailedError(
                "upload the picture first (POST /media/uploads, then complete); a picture joins "
                "one thing only",
                code="media_invalid",
            )
        await ensure_not_on_a_review(self.s, [media.id])
        blocks = [str(k) for k in await get_setting(self.s, "community_media_check_blocks")]
        if check_state((media.facts or {}).get(CHECK_KEY), blocks) == "flag":
            raise MediaFlaggedError([media.id])
        photos = await self._photos(product.id)
        limit = (await settings_limits(self.s))["photos_max"]
        if len(photos) >= limit:
            raise ProductFieldError(
                "too_many_photos", f"at most {limit} photos for a product", "photos"
            )
        media.product_id = product.id
        media.position = len(photos)
        await self.media.index_store_photos([media], ref.profile, user)
        await refresh_completeness(self.s, product)
        await self.s.flush()
        return product

    async def remove(self, user: User, product_id: uuid.UUID, media_id: uuid.UUID) -> Product:
        """Detaches a photo. A product that is sent keeps at least one."""
        ref = await require_my_verified_store(self.s, user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        photos = await self._photos(product.id)
        gone = next((m for m in photos if m.id == media_id), None)
        if gone is None:
            raise NotFoundError("this photo is not on the product", code="media_not_found")
        if len(photos) == 1 and product.status in LIVE_STATUSES:
            raise ProductIncompleteError(["photo"])
        gone.product_id = None
        gone.position = 0
        for position, m in enumerate(m for m in photos if m.id != media_id):
            m.position = position
        await self.s.flush()
        await refresh_completeness(self.s, product)
        await self.s.flush()
        return product

    async def reorder(
        self, user: User, product_id: uuid.UUID, media_ids: list[uuid.UUID]
    ) -> Product:
        """The new order: exactly the product's photos, each once."""
        ref = await require_my_verified_store(self.s, user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        photos = {m.id: m for m in await self._photos(product.id)}
        if len(media_ids) != len(set(media_ids)) or set(media_ids) != set(photos):
            raise ProductFieldError(
                "photos_invalid", "send every photo of the product, each once", "media_ids"
            )
        for position, media_id in enumerate(media_ids):
            photos[media_id].position = position
        await self.s.flush()
        return product
