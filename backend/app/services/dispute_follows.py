from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError
from app.models.claims import Claim, DisputeFollow
from app.models.users import User
from app.services.claim_views import Seen, followed_states, mark_followed_seen
from app.services.claims import ConflictError
from app.services.parties import party_role
from app.services.public_disputes import DisputeCard, PublicDisputes


@dataclass
class FollowedDispute(DisputeCard):
    followed_at: datetime
    seen_at: datetime | None
    moved: bool


@dataclass
class FollowedPage:
    items: list[FollowedDispute]
    next_cursor: str | None


class DisputeFollowService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto
        self.public = PublicDisputes(session, crypto)

    async def follow(self, user: User, case_number: str) -> None:
        claim = await self.public._listed(case_number)
        if await party_role(self.s, user, claim) is not None:
            raise ConflictError(
                "you are a party to this dispute: it is already in your disputes",
                code="party_cannot_follow",
            )
        await self.s.execute(
            insert(DisputeFollow)
            .values(user_id=user.id, claim_id=claim.id)
            .on_conflict_do_nothing(
                index_elements=["user_id", "claim_id"], index_where=text("removed_at IS NULL")
            )
        )
        await self.s.flush()

    async def unfollow(self, user: User, case_number: str) -> None:
        claim = await self.s.scalar(
            select(Claim).where(Claim.case_number == case_number.strip().upper())
        )
        if claim is None:
            raise NotFoundError("dispute not found")
        live = await self.s.scalars(
            select(DisputeFollow).where(
                DisputeFollow.user_id == user.id,
                DisputeFollow.claim_id == claim.id,
                DisputeFollow.removed_at.is_(None),
            )
        )
        for row in live:
            row.removed_at = datetime.now(UTC)
        await self.s.flush()

    async def mark_seen(self, user: User, case_number: str) -> datetime:
        claim = await self.public._listed(case_number)
        follows = await self.s.scalar(
            select(DisputeFollow.id).where(
                DisputeFollow.user_id == user.id,
                DisputeFollow.claim_id == claim.id,
                DisputeFollow.removed_at.is_(None),
            )
        )
        if follows is None:
            raise NotFoundError("you don't follow this dispute")
        return await mark_followed_seen(self.s, user, claim.id)

    async def followed(self, user: User, cursor: str | None, limit: int) -> FollowedPage:
        mine = (
            select(DisputeFollow.claim_id)
            .where(DisputeFollow.user_id == user.id, DisputeFollow.removed_at.is_(None))
            .scalar_subquery()
        )
        page = await self.public._page([Claim.id.in_(mine)], cursor, limit, user)
        ids = dict(
            (
                await self.s.execute(
                    select(Claim.case_number, Claim.id).where(
                        Claim.case_number.in_([c.case_number for c in page.items])
                    )
                )
            ).all()
        )
        states = await followed_states(self.s, user, list(ids.values()))
        since = dict(
            (
                await self.s.execute(
                    select(DisputeFollow.claim_id, DisputeFollow.created_at).where(
                        DisputeFollow.user_id == user.id,
                        DisputeFollow.removed_at.is_(None),
                        DisputeFollow.claim_id.in_(list(ids.values())),
                    )
                )
            ).all()
        )
        items = []
        for card in page.items:
            claim_id = ids[card.case_number]
            state: Seen = states[claim_id]
            items.append(
                FollowedDispute(
                    **vars(card),
                    followed_at=since[claim_id],
                    seen_at=state.seen_at,
                    moved=state.moved,
                )
            )
        return FollowedPage(items, page.next_cursor)
