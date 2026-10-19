import uuid

from sqlalchemy import ColumnElement, Select, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.users import User, UserHide


def live_hides(user_id: uuid.UUID) -> Select:
    return select(UserHide.hidden_user_id).where(
        UserHide.user_id == user_id, UserHide.removed_at.is_(None)
    )


def not_hidden(author_column, viewer: User | None) -> ColumnElement[bool]:
    if viewer is None:
        return true()
    return author_column.not_in(live_hides(viewer.id))


async def hidden_user_ids(session: AsyncSession, viewer: User | None) -> set[uuid.UUID]:
    if viewer is None:
        return set()
    return set(await session.scalars(live_hides(viewer.id)))


async def hid_account(session: AsyncSession, user_id: uuid.UUID, other_id: uuid.UUID) -> bool:
    if user_id == other_id:
        return False
    found = await session.scalar(
        live_hides(user_id).where(UserHide.hidden_user_id == other_id).limit(1)
    )
    return found is not None
