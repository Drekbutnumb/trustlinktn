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
    name: str | None
    since: datetime


def clean_nickname(raw: str) -> str:
    return normalize_nickname(raw).removeprefix("@").strip()


class HiddenAccountsService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def limit(self) -> int:
        return int(await get_setting(self.s, "hidden_accounts_max"))

    @staticmethod
    def _live(user_id: uuid.UUID) -> tuple:
        return (
            UserHide.user_id == user_id,
            UserHide.removed_at.is_(None),
            User.status != "deleted",
            User.nickname.is_not(None),
        )

    async def listing(self, user: User) -> list[HiddenAccount]:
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
        for owner_id, name in rows:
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

    async def hide(self, user: User, raw_nickname: str) -> HiddenAccount:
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
