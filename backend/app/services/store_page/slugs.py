"""The short name of a store page (`/stores/<slug>`): given once, kept for good, so a shared link or
a printed QR code keeps working.

A store gets one when it opens (store_setup), a store born here already holds its handle, and a
verified store that has none yet gets one the first time it saves its details. A short name is
lowercase ascii and dashes, from the store's name ("Chic Côrner!" -> "chic-corner"), and never one
of the words that are routes next to `/public/stores/{slug}`.
"""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.stores import StoreDetails
from app.services.claims import ConflictError
from app.services.native_store import slug_for

# Routes next to `/public/stores/{slug}`: a store can't take them as its short name.
RESERVED = frozenset({"ratings", "by-profile", "disputes", "products", "reviews"})
_TRIES = 1000


async def free_slug(session: AsyncSession, name: str | None) -> str:
    """A short name from the store's name that no other store holds: "chic-store", else
    "chic-store-2", "-3"..."""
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
    """Gives the store a short name when it has none (from its name, else `fallback`: its handle).
    True when one was given. The caller flushes."""
    if details.slug is not None:
        return False
    details.slug = await free_slug(session, details.name or fallback)
    return True
