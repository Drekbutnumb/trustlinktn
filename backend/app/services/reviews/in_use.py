"""A picture on a review stays on it (REV-1, part I3).

A buyer's photo on a review is public once a moderator checked it. The same picture must not also
join a post, a comment or a product afterwards: the check was made for the review only, and a
second place would need its own. A review keeps its media ids in `store_ratings.photos`, so the
lookup is made there (no model change). Read by every place a picture is attached.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import StoreRating
from app.services.claims import ConflictError


async def media_in_reviews(session: AsyncSession, media_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
    """Which of these pictures are on a review (any status, any photo state)."""
    wanted = {str(m): m for m in media_ids}
    if not wanted:
        return set()
    rows = await session.scalars(
        select(StoreRating.photos).where(
            or_(*[StoreRating.photos.contains([{"media_id": key}]) for key in wanted])
        )
    )
    used = {str(p.get("media_id")) for photos in rows for p in photos or []}
    return {wanted[key] for key in used if key in wanted}


async def ensure_not_on_a_review(session: AsyncSession, media_ids: Sequence[uuid.UUID]) -> None:
    """`409 media_in_use` when one of these pictures is on a review."""
    if await media_in_reviews(session, media_ids):
        raise ConflictError(
            "this picture is on a review and can't be used again", code="media_in_use"
        )
