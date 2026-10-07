"""Reviews marked "Utile" (REV-1): one vote per reader on a published review.

Signed in, not the review's author, not the store's owner. Voting and taking the vote back are
idempotent. The count only tells the next reader what others found useful (it may order a list of
reviews): it never touches a store's tier, facts or ratings."""

import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError
from app.models.commerce import StoreRating, StoreRatingVote
from app.models.identity import Profile
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.ownership import OwnershipService
from app.services.ratings import RatingService


class ReviewVotes:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    async def _review(self, user: User, rating_id: uuid.UUID) -> StoreRating:
        rating = await self.s.get(
            StoreRating, rating_id, with_for_update=True, populate_existing=True
        )
        if rating is None or rating.status != "published":
            raise NotFoundError("review not found", code="review_not_found")
        if rating.rater_user_id == user.id:
            raise ForbiddenError("you can't vote on your own review", code="own_review")
        profile = await self.s.get_one(Profile, rating.profile_id)
        ratings = RatingService(self.s, self.crypto)
        store_ids = set(await ratings.store_profile_ids(profile))
        owned = {
            v.profile.id
            for v in await OwnershipService(self.s, self.crypto).my_stores(user, active_only=False)
        }
        if owned & store_ids:
            raise ForbiddenError("a store can't vote on its own reviews", code="own_store")
        return rating

    async def vote(self, user: User, rating_id: uuid.UUID, on: bool) -> tuple[int, bool]:
        """Adds or takes back the reader's vote; (how many found it useful, whether she did)."""
        rating = await self._review(user, rating_id)
        if on:
            await self.s.execute(
                insert(StoreRatingVote)
                .values(rating_id=rating.id, user_id=user.id)
                .on_conflict_do_nothing()
            )
        else:
            await self.s.execute(
                delete(StoreRatingVote).where(
                    StoreRatingVote.rating_id == rating.id, StoreRatingVote.user_id == user.id
                )
            )
        rating.useful_count = int(
            await self.s.scalar(
                select(func.count())
                .select_from(StoreRatingVote)
                .where(StoreRatingVote.rating_id == rating.id)
            )
            or 0
        )
        await self.s.flush()
        return rating.useful_count, on
