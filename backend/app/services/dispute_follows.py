"""Following a public dispute (THR-5, build map section 5).

Anyone with an account who is not a party may follow a public dispute (a dispute against a store or
a delivery company with a case number): it goes into their "Suivis" list and they hear when it
moves. Never a person, a number, a buyer or an agent: those are not public disputes, so they
cannot be followed (`PublicDisputes._listed` is the one door).

A move is told in-app (`dispute.moved`, payload case_number + move) at most once per dispute and
follower in `dispute_moved_notice_hours` hours (setting): a busy thread never floods anyone. The
list shows what moved since the reader's last look (claim_views.py) either way. The notice carries
no text of the thread: the follower reads it on the public page, masked.

Unfollowing keeps the row (`removed_at`): the history stays, and following again starts fresh.
"""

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
    """A public dispute card + what is the reader's own: since when they follow it, when they last
    looked, and whether it moved since."""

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
        """Idempotent. A party reads the thread anyway: it is theirs, not something to follow."""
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
        """Idempotent. Works on a dispute that left the public list too (pulled back): you can
        always stop following something."""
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
        """The reader looked at a dispute they follow (no commit)."""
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
        """The public disputes I follow (only the ones still public), newest activity first."""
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
