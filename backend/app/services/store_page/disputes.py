import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.services.public_disputes import DisputePage, PublicDisputes
from app.services.settings import get_setting


async def store_disputes(
    session: AsyncSession, profile_id: uuid.UUID, *, cursor: str | None, limit: int | None
) -> DisputePage:
    size = max(
        1, min(limit or int(await get_setting(session, "store_page_disputes_page_size")), 50)
    )
    return await PublicDisputes(session, get_crypto()).of_store(profile_id, cursor, size)
