"""The settings page's "Comptes que vous ne voulez plus voir" (ACC-7): who she hides, hide one by
nickname, show one again.

A member is found by nickname (with or without "@", any case). A store's account is a member like
another one: the list names its store when it has a verified one (its public name), nothing more.
Hiding twice is fine (the first row stays); showing again keeps the row with `removed_at` (history
kept). An account that was deleted has no nickname any more and is not listed.

Errors: `404 not_found` (no member with this nickname), `422 cannot_hide_self`, `409
too_many_hidden` (over `hidden_accounts_max`).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User, UserHide
from app.services.claims import ConflictError
from app.services.nicknames import normalize_nickname
from app.services.settings import get_setting


class CannotHideSelfError(ValidationFailedError):
    code = "cannot_hide_self"


class TooManyHiddenError(ConflictError):
    code = "too_many_hidden"


@dataclass
class HiddenAccount:
    nickname: str
    name: str | None  # a store's public name, else None
    since: datetime


def clean_nickname(raw: str) -> str:
    """The nickname as stored: lowercase, trimmed, without a leading "@"."""
    return normalize_nickname(raw).removeprefix("@").strip()


class HiddenAccountsService:
    def __init__(self, session: AsyncSession):
        self.s = session

    # ---------- reading ----------

    async def limit(self) -> int:
        return int(await get_setting(self.s, "hidden_accounts_max"))

    @staticmethod
    def _live(user_id: uuid.UUID) -> tuple:
        """The conditions of her live hides of accounts that still exist (a deleted one has no
        nickname)."""
        return (
            UserHide.user_id == user_id,
            UserHide.removed_at.is_(None),
            User.status != "deleted",
            User.nickname.is_not(None),
        )

    async def listing(self, user: User) -> list[HiddenAccount]:
        """The accounts she hides, the latest first."""
        rows = list(
            (
                await self.s.execute(
                    select(UserHide, User)
                    .join(User, User.id == UserHide.hidden_user_id)
                    .where(*self._live(user.id))
                    .order_by(UserHide.created_at.desc(), UserHide.id.desc())
                )
            ).all()
        )
        names = await self._store_names([hidden.id for _, hidden in rows])
        return [
            HiddenAccount(
                nickname=hidden.nickname or "", name=names.get(hidden.id), since=hide.created_at
            )
            for hide, hidden in rows
        ]

    async def _store_names(self, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
        """The public name of the (oldest) verified store each of these accounts runs."""
        if not user_ids:
            return {}
        rows = await self.s.execute(
            select(OwnershipPeriod.user_id, StoreDetails.name)
            .join(StoreDetails, StoreDetails.profile_id == OwnershipPeriod.profile_id)
            .where(
                OwnershipPeriod.user_id.in_(user_ids),
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > func.now(),
                StoreDetails.name.is_not(None),
            )
            .order_by(OwnershipPeriod.started_at.desc())
        )
        names: dict[uuid.UUID, str] = {}
        for owner_id, name in rows:  # newest first: the oldest store overwrites, so it wins
            names[owner_id] = name
        return names

    async def _member(self, raw: str) -> User:
        nickname = clean_nickname(raw)
        member = await self.s.scalar(
            select(User).where(User.nickname == nickname, User.status != "deleted")
        )
        if member is None:
            raise NotFoundError("no member with this nickname")
        return member

    # ---------- writing (the caller commits) ----------

    async def hide(self, user: User, raw_nickname: str) -> HiddenAccount:
        """Hides a member (idempotent). Returns the entry as the list shows it."""
        member = await self._member(raw_nickname)
        if member.id == user.id:
            raise CannotHideSelfError("you cannot hide your own account")
        live = await self.s.scalar(
            select(UserHide).where(
                UserHide.user_id == user.id,
                UserHide.hidden_user_id == member.id,
                UserHide.removed_at.is_(None),
            )
        )
        if live is None:
            count = await self.s.scalar(
                select(func.count(UserHide.id))
                .join(User, User.id == UserHide.hidden_user_id)
                .where(*self._live(user.id))
            )
            if (count or 0) >= await self.limit():
                raise TooManyHiddenError("you hide as many accounts as you can: show one again")
            live = UserHide(user_id=user.id, hidden_user_id=member.id)
            self.s.add(live)
            await self.s.flush()
            await self.s.refresh(live)
        names = await self._store_names([member.id])
        return HiddenAccount(
            nickname=member.nickname or "", name=names.get(member.id), since=live.created_at
        )

    async def show_again(self, user: User, raw_nickname: str) -> None:
        """Takes the hide off (nothing happens when she was not hiding this member)."""
        member = await self._member(raw_nickname)
        await self.s.execute(
            update(UserHide)
            .where(
                UserHide.user_id == user.id,
                UserHide.hidden_user_id == member.id,
                UserHide.removed_at.is_(None),
            )
            .values(removed_at=datetime.now(UTC))
        )
