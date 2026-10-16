"""Writing a review (REV-1): after a finished Marché order, the buyer gives stars, says whether it
was "comme annoncé", writes a few facts and may add photos.

- The order is hers, placed on the Marché, and she said she received it; she writes within
  `review_window_days` of receiving; one review per order (an older four-criteria rating of the same
  order counts too: `409 already_reviewed`); never a review of her own store.
- The text is facts: the content guard of comments applies (no phone number, no label word: the
  request is refused with the spans, the person fixes it), at most `review_text_max` characters.
- Stars and text are published at once and the store is told. Each photo waits (`checked: false`)
  until a moderator checked its masking: only the buyer sees it before. Photos are her own finished
  uploads, at most `review_photos_max`, each on one review only; a picture where the automatic
  check found a phone number is refused until it is masked.
- The store answers once with the existing reply route and can never edit or hide a review.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.commerce import Order, StoreRating
from app.models.identity import Profile
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.community import filters
from app.services.community.media import MediaService
from app.services.market_orders.common import mine
from app.services.ownership import OwnershipService
from app.services.ratings import RatingService
from app.services.settings import get_setting


class ReviewWriter:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto, media: MediaService):
        self.s = session
        self.crypto = crypto
        self.media = media

    async def _order(self, user: User, order_id: uuid.UUID, *, lock: bool = False) -> Order:
        stmt = select(Order).where(Order.id == order_id, mine(user))
        order = await self.s.scalar(stmt.with_for_update() if lock else stmt)
        if order is None:
            raise NotFoundError("order not found")
        return order

    async def _text(self, text: str) -> str | None:
        text = (text or "").strip()
        limit = int(await get_setting(self.s, "review_text_max"))
        if len(text) > limit:
            raise ValidationFailedError(
                f"a review is at most {limit} characters", code="invalid_text"
            )
        if text:
            await filters.ensure_allowed(self.s, text=text)  # numbers and labels: 422, spans
        return text or None

    async def _photos(self, user: User, media_ids: list[uuid.UUID]) -> list[dict]:
        """Her own finished, unattached pictures, each on this one review only."""
        ids = list(dict.fromkeys(media_ids))
        limit = int(await get_setting(self.s, "review_photos_max"))
        if len(ids) > limit:
            raise ValidationFailedError(
                f"at most {limit} photos on a review", code="too_many_media"
            )
        if not ids:
            return []
        rows = await self.media.attachable(user, ids, limit, for_review=True)
        for m in rows:
            if not m.mime.startswith("image/"):
                raise ValidationFailedError("a review takes pictures only", code="media_invalid")
            used = await self.s.scalar(
                select(StoreRating.id)
                .where(StoreRating.photos.contains([{"media_id": str(m.id)}]))
                .limit(1)
            )
            if used is not None:
                raise ValidationFailedError(
                    "this picture is already on a review", code="media_invalid"
                )
        return [{"media_id": str(m.id), "checked": False, "hidden": False} for m in rows]

    async def write(
        self,
        user: User,
        order_id: uuid.UUID,
        *,
        stars: int,
        as_described: bool,
        text: str,
        photo_media_ids: list[uuid.UUID],
    ) -> StoreRating:
        # A Marché order and an order typed by the store (its order book, for a store with a page
        # elsewhere) get the same review: both kinds of store have the same tools (decisions,
        # "The holes product decisions").
        order = await self._order(user, order_id, lock=True)
        if order.buyer_received_at is None:
            raise ConflictError("say that you received it first", code="not_received_yet")
        days = int(await get_setting(self.s, "review_window_days"))
        if datetime.now(UTC) - order.buyer_received_at > timedelta(days=days):
            raise ConflictError(
                f"a review is written within {days} days of receiving the order",
                code="review_window_closed",
            )
        if await self.s.scalar(select(StoreRating.id).where(StoreRating.order_id == order.id)):
            raise ConflictError("you already reviewed this order", code="already_reviewed")
        profile = await self.s.get_one(Profile, order.store_profile_id)
        # Lapsed verifications count too: an owner never reviews their own store.
        owned = {
            v.profile.id
            for v in await OwnershipService(self.s, self.crypto).my_stores(user, active_only=False)
        }
        if profile.id in owned:
            raise ForbiddenError("you can't review your own store", code="own_store")
        body = await self._text(text)
        photos = await self._photos(user, photo_media_ids)
        rating = StoreRating(
            profile_id=profile.id,
            rater_user_id=user.id,
            proof_type="order",
            order_id=order.id,
            stars=stars,
            as_described=as_described,
            photos=photos,
            comment=body,
            status="published",
        )
        self.s.add(rating)
        await self.s.flush()
        await self.s.refresh(rating)
        await RatingService(self.s, self.crypto).notify_store(rating)
        return rating

    async def mine(self, user: User, order_id: uuid.UUID) -> StoreRating:
        """Her review of this order (`404 not_found` when she has not written one)."""
        order = await self._order(user, order_id)
        rating = await self.s.scalar(
            select(StoreRating).where(
                StoreRating.order_id == order.id, StoreRating.rater_user_id == user.id
            )
        )
        if rating is None:
            raise NotFoundError("no review for this order")
        return rating
