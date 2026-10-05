"""The public disputes about a store, on its page (SPG-5): section 2's masked projection, nothing
else. A dispute is listed only when it is public and not removed; the buyer is the anonymous
"Acheteur", texts are masked and files are only the masked copies a moderator confirmed. Disputes
against people, buyers, delivery agents and seller-to-buyer claims are never here.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.services.public_disputes import DisputePage, PublicDisputes
from app.services.settings import get_setting


async def store_disputes(
    session: AsyncSession, profile_id: uuid.UUID, *, cursor: str | None, limit: int | None
) -> DisputePage:
    """A page of the store's public disputes (also under its earlier names), newest activity
    first. `422 invalid_cursor` for a damaged cursor."""
    size = max(
        1, min(limit or int(await get_setting(session, "store_page_disputes_page_size")), 50)
    )
    return await PublicDisputes(session, get_crypto()).of_store(profile_id, cursor, size)
