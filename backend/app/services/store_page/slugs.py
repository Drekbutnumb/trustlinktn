from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.stores import StoreDetails
from app.services.claims import ConflictError
from app.services.native_store import slug_for

RESERVED = frozenset({"ratings", "by-profile", "disputes", "products", "reviews"})
_TRIES = 1000


async def free_slug(session: AsyncSession, name: str | None) -> str:
    base = slug_for(name or "")
    for n in range(1, _TRIES):
        slug = base if n == 1 else f"{base}-{n}"
        if slug in RESERVED:
            continue
        taken = await session.scalar(
            select(StoreDetails.profile_id).where(StoreDetails.slug == slug)
        )
        if taken is None:
            return slug
    raise ConflictError("no free short name for this store")


async def ensure_slug(session: AsyncSession, details: StoreDetails, fallback: str | None) -> bool:
    if details.slug is not None:
        return False
    details.slug = await free_slug(session, details.name or fallback)
    return True
