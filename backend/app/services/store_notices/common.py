"""What the store's notices share: who owns a verified store now."""

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ownership import OwnershipPeriod
from app.models.users import User


async def verified_owner(
    session: AsyncSession, profile_id: uuid.UUID, now: datetime
) -> uuid.UUID | None:
    """The active account that owns this store with a verification still valid at `now`, or
    None (a store that is not verified any more is told nothing about its stock or cash)."""
    owner = await session.scalar(
        select(OwnershipPeriod.user_id)
        .where(
            OwnershipPeriod.profile_id == profile_id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > now,
        )
        .order_by(OwnershipPeriod.started_at.desc())
        .limit(1)
    )
    if owner is None:
        return None
    user = await session.get(User, owner)
    return owner if user is not None and user.status == "active" else None
