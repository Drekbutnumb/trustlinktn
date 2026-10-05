"""The pieces every reader uses to leave a hidden account out (ACC-7, "Comptes que vous ne voulez
plus voir").

Hiding changes only what she READS: the community feed and a community's posts, the search, a
post's comments and answers, the questions and comments under a product, and the community
notices whose actor she hid. It never touches a report, a sanction, a tier, a fact, a dispute, an
order or a message around an order. Staff are not filtered (a moderator reads everything).

Light on purpose (models only): the feed, the comment code and `notify_user` import it.
"""

import uuid

from sqlalchemy import ColumnElement, Select, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.users import User, UserHide


def live_hides(user_id: uuid.UUID) -> Select:
    """`SELECT hidden_user_id`: the accounts this member hides now."""
    return select(UserHide.hidden_user_id).where(
        UserHide.user_id == user_id, UserHide.removed_at.is_(None)
    )


def not_hidden(author_column, viewer: User | None) -> ColumnElement[bool]:
    """SQL condition on an author column: the author is not an account the viewer hides. True
    for a reader without an account."""
    if viewer is None:
        return true()
    return author_column.not_in(live_hides(viewer.id))


async def hidden_user_ids(session: AsyncSession, viewer: User | None) -> set[uuid.UUID]:
    """The accounts the viewer hides (empty without a viewer)."""
    if viewer is None:
        return set()
    return set(await session.scalars(live_hides(viewer.id)))


async def hid_account(session: AsyncSession, user_id: uuid.UUID, other_id: uuid.UUID) -> bool:
    """`user_id` hides `other_id` now: a notice about what `other_id` did is not written."""
    if user_id == other_id:
        return False
    found = await session.scalar(
        live_hides(user_id).where(UserHide.hidden_user_id == other_id).limit(1)
    )
    return found is not None
