import uuid
from collections.abc import Sequence

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import StoreRating
from app.services.claims import ConflictError


async def media_in_reviews(session: AsyncSession, media_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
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
    if await media_in_reviews(session, media_ids):
        raise ConflictError(
            "this picture is on a review and can't be used again", code="media_in_use"
        )
