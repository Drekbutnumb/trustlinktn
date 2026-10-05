"""A member's lists on the saved page ("Cadeaux", "Pour la maison").

Private to the member. A list holds saved things of any kind; a thing is in one list or none.
Deleting a list is soft (`removed_at`) and its things go back to "no list": nothing saved is ever
lost with it. At most `saved_lists_max` lists.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.saved import SavedDetail, SavedList
from app.models.users import User
from app.services.claims import ConflictError
from app.services.saved.common import LIST_NAME_MAX
from app.services.saved.refs import live_lists, load_refs
from app.services.settings import get_setting


def clean_name(name: str) -> str:
    """One line, spaces squeezed; `422 invalid_name` when nothing is left or it is too long."""
    cleaned = " ".join((name or "").split())
    if not cleaned or len(cleaned) > LIST_NAME_MAX:
        raise ValidationFailedError(
            f"a list name has 1 to {LIST_NAME_MAX} characters", code="invalid_name"
        )
    return cleaned


class SavedListService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def mine(self, user: User) -> list[SavedList]:
        return await live_lists(self.s, user.id)

    async def get(self, user: User, list_id: uuid.UUID) -> SavedList:
        """One of the member's own lists, else `404 list_not_found`."""
        row = await self.s.scalar(
            select(SavedList).where(
                SavedList.id == list_id,
                SavedList.user_id == user.id,
                SavedList.removed_at.is_(None),
            )
        )
        if row is None:
            raise NotFoundError("list not found", code="list_not_found")
        return row

    async def _taken(self, user: User, name: str, *, except_id: uuid.UUID | None = None) -> bool:
        return any(
            row.name.casefold() == name.casefold() and row.id != except_id
            for row in await live_lists(self.s, user.id)
        )

    async def create(self, user: User, name: str) -> SavedList:
        """`422 invalid_name`, `409 list_name_taken` (same name, any case), `409 too_many_lists`."""
        name = clean_name(name)
        limit = int(await get_setting(self.s, "saved_lists_max"))
        existing = await live_lists(self.s, user.id)
        if len(existing) >= limit:
            raise ConflictError(f"you can keep {limit} lists at most", code="too_many_lists")
        if any(row.name.casefold() == name.casefold() for row in existing):
            raise ConflictError("you already have a list with this name", code="list_name_taken")
        row = SavedList(
            user_id=user.id, name=name, sort=max((r.sort for r in existing), default=-1) + 1
        )
        self.s.add(row)
        await self.s.flush()
        return row

    async def update(
        self, user: User, list_id: uuid.UUID, *, name: str | None = None, sort: int | None = None
    ) -> SavedList:
        """Rename and / or move a list. `404 list_not_found`, `422 invalid_name`, `409
        list_name_taken`."""
        row = await self.get(user, list_id)
        if name is not None:
            name = clean_name(name)
            if await self._taken(user, name, except_id=row.id):
                raise ConflictError(
                    "you already have a list with this name", code="list_name_taken"
                )
            row.name = name
        if sort is not None:
            row.sort = sort
        await self.s.flush()
        return row

    async def remove(self, user: User, list_id: uuid.UUID) -> int:
        """Soft delete; its things go back to no list. Returns how many. `404 list_not_found`."""
        row = await self.get(user, list_id)
        released = sum(1 for ref in await load_refs(self.s, user.id) if ref.list_id == row.id)
        row.removed_at = datetime.now(UTC)
        await self.s.execute(
            update(SavedDetail)
            .where(SavedDetail.user_id == user.id, SavedDetail.list_id == row.id)
            .values(list_id=None)
        )
        await self.s.flush()
        return released
