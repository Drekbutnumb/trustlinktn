"""Original photo registry: a verified store registers its own product photos.

- Upload like evidence (kind "original_photo"), wait for processing (seconds), register.
- Registration time = proof of who had the photo first on the platform.
- A photo already registered by another store can't be registered again.
- If the photo already appears on other stores, the owner is told right away; later
  copies trigger an alert when those stores are checked (image_index).
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence
from app.models.images import Image
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.image_index import ImageIndexService
from app.services.image_match import find_matches
from app.services.ownership import OwnershipService


@dataclass
class Registration:
    image: Image
    seen_on_other_stores: int


class OriginalsService:
    def __init__(self, session: AsyncSession, s3, bucket: str, crypto: IdentifierCrypto):
        self.s = session
        self.s3 = s3
        self.bucket = bucket
        self.crypto = crypto

    async def register(
        self, user: User, evidence_id: uuid.UUID, store_url: str | None
    ) -> Registration:
        stores = await OwnershipService(self.s, self.crypto).my_stores(user)
        if not stores:
            raise ForbiddenError("verify your store first", code="store_required")
        store = stores[0].profile
        if store_url:
            wanted = [v.profile for v in stores if v.profile.url == store_url]
            if not wanted:
                raise ValidationFailedError("that store isn't one of yours", code="not_your_store")
            store = wanted[0]

        ev = await self.s.get(Evidence, evidence_id)
        if (
            ev is None
            or ev.uploader_user_id != user.id
            or ev.status != "uploaded"
            or ev.kind_code != "original_photo"
            or ev.entry_id is not None
        ):
            raise ValidationFailedError(
                "upload the photo as kind original_photo first", code="evidence_invalid"
            )
        image = await self.s.scalar(
            select(Image).where(Image.evidence_id == ev.id).with_for_update()
        )
        if image is None or image.status != "indexed":
            raise AppError("still processing, try again in a few seconds", code="not_processed")
        if image.source == "original":
            raise ConflictError("already registered", code="already_registered")

        matches = await find_matches(self.s, image, public=True)
        taken = [
            m for m in matches if m.image.source == "original" and m.image.owner_user_id != user.id
        ]
        if taken:
            raise ConflictError(
                "this photo is already registered by another store",
                code="photo_already_registered",
            )
        image.source, image.profile_id, image.owner_user_id = "original", store.id, user.id
        await self.s.flush()
        seen = {
            m.image.profile_id
            for m in matches
            if m.image.source == "store_photo" and m.image.profile_id != store.id
        }
        await ImageIndexService(self.s, self.s3, self.bucket, self.crypto)._react_to_matches(image)
        return Registration(image, len(seen))

    async def mine(self, user: User) -> list[Image]:
        return list(
            await self.s.scalars(
                select(Image)
                .where(Image.owner_user_id == user.id, Image.source == "original")
                .order_by(Image.created_at.desc())
            )
        )

    async def get_owned(self, user: User, image_id: uuid.UUID) -> Image:
        image = await self.s.get(Image, image_id)
        if image is None or image.owner_user_id != user.id or image.source != "original":
            raise NotFoundError("photo not found")
        return image
