"""Community proposals (COM-1): "a community is missing?" Members propose, an admin decides.

- Any active member proposes a name, what it is about and (optionally) why it is missing. Every
  text goes through the community text rules (no phone number, no label word) and a store link or
  @handle is refused in the name and the description (they become the community's public text).
  A setting caps proposals per member per week. A name that is already a community, or that this
  member already proposed and is still waiting, is refused.
- An admin accepts (the community is created through the communities service, the proposal is
  linked to it) or refuses, always with a written reason. Nobody decides on their own proposal.
- The proposer is told: inbox kind `community.proposal_decided` (payload proposal_id, decision
  accepted | refused, community_id and slug when accepted); the reason is read in
  GET /me/community-proposals.
"""

import re
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.core.rate_limit import RateLimitedError
from app.models.community import Community, CommunityProposal
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.community import filters
from app.services.community.communities import CommunityService
from app.services.community.present import paginate
from app.services.inbox import notify_user
from app.services.settings import get_setting

Decision = Literal["accept", "refuse"]
StatusFilter = Literal["pending", "accepted", "refused", "all"]
NAME_MAX, DESCRIPTION_MAX, REASON_MAX = 80, 2000, 1000
REASON_MIN = 5  # the written reason of a decision (like the moderators' decisions)
WEEK = timedelta(days=7)


def slugify(name: str) -> str:
    """A slug from a name: lowercase letters, digits and dashes ("Électroménager" ->
    "electromenager"). Empty when the name has no Latin letter or digit (an Arabic name: the admin
    gives the slug)."""
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")[:48].strip("-")


@dataclass
class ProposalRow:
    proposal: CommunityProposal
    proposer: User
    community: Community | None


class ProposalService:
    def __init__(self, session: AsyncSession):
        self.s = session

    # ---------- members ----------

    async def propose(
        self, user: User, name: str, description: str, reason: str = ""
    ) -> CommunityProposal:
        name, description, reason = name.strip(), description.strip(), (reason or "").strip()
        min_name = int(await get_setting(self.s, "community_proposal_name_min_chars"))
        min_description = int(await get_setting(self.s, "community_proposal_description_min_chars"))
        if not min_name <= len(name) <= NAME_MAX:
            raise ValidationFailedError(
                f"the name needs {min_name} to {NAME_MAX} characters", code="invalid_name"
            )
        if not min_description <= len(description) <= DESCRIPTION_MAX:
            raise ValidationFailedError(
                f"say what it is about ({min_description} to {DESCRIPTION_MAX} characters)",
                code="invalid_description",
            )
        if len(reason) > REASON_MAX:
            raise ValidationFailedError(
                f"the reason is too long (max {REASON_MAX} characters)", code="invalid_reason"
            )
        # The text rules of the communities: no phone number, no label word.
        await filters.ensure_allowed(self.s, name=name, description=description, reason=reason)
        # The name and the description become public: they name no store.
        if await filters.resolve_mentions(self.s, f"{name}\n{description}"):
            raise ValidationFailedError(
                "a community's name and description don't name a store", code="mention_not_allowed"
            )
        await self._not_a_duplicate(user, name)
        await self._within_weekly_cap(user)

        proposal = CommunityProposal(
            proposer_user_id=user.id, name=name, description=description, reason=reason
        )
        self.s.add(proposal)
        await self.s.flush()
        await self.s.refresh(proposal)
        audit(
            self.s, user.id, "community.proposed", "community_proposal", proposal.id, {"name": name}
        )
        return proposal

    async def _not_a_duplicate(self, user: User, name: str) -> None:
        wanted, slug = filters.normalize(name), slugify(name)
        for community in await CommunityService(self.s).list_all(include_archived=True):
            if filters.normalize(community.name) == wanted or (slug and community.slug == slug):
                error = ConflictError("this community already exists", code="community_exists")
                error.extra = {"slug": community.slug}  # type: ignore[attr-defined]
                raise error
        waiting = await self.s.scalars(
            select(CommunityProposal.name).where(
                CommunityProposal.proposer_user_id == user.id,
                CommunityProposal.status == "pending",
            )
        )
        if any(filters.normalize(n) == wanted for n in waiting):
            raise ConflictError("you already proposed this one", code="proposal_exists")

    async def _within_weekly_cap(self, user: User) -> None:
        cap = int(await get_setting(self.s, "community_proposals_per_week"))
        since = datetime.now(UTC) - WEEK
        times = list(
            await self.s.scalars(
                select(CommunityProposal.created_at)
                .where(
                    CommunityProposal.proposer_user_id == user.id,
                    CommunityProposal.created_at >= since,
                )
                .order_by(CommunityProposal.created_at)
            )
        )
        if len(times) >= max(cap, 0):
            # Room again when the oldest proposal of the week leaves the window.
            retry = int((times[0] + WEEK - datetime.now(UTC)).total_seconds()) if times else 0
            error = RateLimitedError(
                f"at most {cap} proposals a week, try again later", max(retry, 1)
            )
            error.extra.update({"action": "community_proposal", "window": "week", "limit": cap})
            raise error

    async def mine(self, user: User, limit: int = 50) -> list[ProposalRow]:
        """The member's own proposals, newest first, each with its decision and reason."""
        proposals = list(
            await self.s.scalars(
                select(CommunityProposal)
                .where(CommunityProposal.proposer_user_id == user.id)
                .order_by(CommunityProposal.created_at.desc(), CommunityProposal.id.desc())
                .limit(limit)
            )
        )
        return await self._rows(proposals, {user.id: user})

    # ---------- admin ----------

    async def queue(
        self, status: StatusFilter, cursor: str | None, limit: int
    ) -> tuple[list[ProposalRow], str | None]:
        """Pending: oldest first (the one waiting longest). Decided / all: newest first."""
        stmt = select(CommunityProposal)
        if status != "all":
            stmt = stmt.where(CommunityProposal.status == status)
        newest_first = status != "pending"
        proposals, next_cursor = await paginate(
            self.s,
            stmt,
            [(CommunityProposal.created_at, newest_first), (CommunityProposal.id, newest_first)],
            cursor=cursor,
            limit=limit,
            key=lambda p: [p.created_at, p.id],
        )
        return await self._rows(proposals, {}), next_cursor

    async def _rows(
        self, proposals: list[CommunityProposal], known: dict[uuid.UUID, User]
    ) -> list[ProposalRow]:
        missing = {p.proposer_user_id for p in proposals} - set(known)
        users = dict(known)
        if missing:
            users.update(
                {u.id: u for u in await self.s.scalars(select(User).where(User.id.in_(missing)))}
            )
        wanted = {p.community_id for p in proposals if p.community_id}
        communities = (
            {
                c.id: c
                for c in await self.s.scalars(select(Community).where(Community.id.in_(wanted)))
            }
            if wanted
            else {}
        )
        return [
            ProposalRow(p, users[p.proposer_user_id], communities.get(p.community_id))
            for p in proposals
        ]

    async def one(self, proposal_id: uuid.UUID) -> ProposalRow:
        proposal = await self.s.get(CommunityProposal, proposal_id)
        if proposal is None:
            raise NotFoundError("proposal not found", code="proposal_not_found")
        return (await self._rows([proposal], {}))[0]

    async def decide(
        self,
        admin: User,
        proposal_id: uuid.UUID,
        decision: Decision,
        reason: str,
        slug: str | None = None,
        category: str | None = None,
    ) -> ProposalRow:
        proposal = await self.s.get(
            CommunityProposal, proposal_id, with_for_update=True, populate_existing=True
        )
        if proposal is None:
            raise NotFoundError("proposal not found", code="proposal_not_found")
        if proposal.proposer_user_id == admin.id:
            raise ForbiddenError(
                "you can't decide on your own proposal: another admin will", code="own_proposal"
            )
        if proposal.status != "pending":
            raise ConflictError("this proposal is already decided", code="already_decided")
        reason = (reason or "").strip()
        if len(reason) < REASON_MIN:
            raise ValidationFailedError(
                "write the reason for this decision (the member is told)", code="reason_required"
            )
        community = None
        if decision == "accept":
            wanted = (slug or "").strip() or slugify(proposal.name)
            if not wanted:
                raise ValidationFailedError(
                    "this name has no letter a slug can be made of: give a slug",
                    code="slug_needed",
                )
            community = await CommunityService(self.s).create(
                admin, wanted, proposal.name, description=proposal.description, category=category
            )
            proposal.community_id = community.id
            proposal.status = "accepted"
        else:
            proposal.status = "refused"
        proposal.decided_by, proposal.decided_at = admin.id, datetime.now(UTC)
        proposal.decision_reason = reason
        await self.s.flush()
        audit(
            self.s,
            admin.id,
            f"community.proposal_{proposal.status}",
            "community_proposal",
            proposal.id,
            {"reason": reason, "community_id": str(community.id) if community else None},
        )
        await notify_user(
            self.s,
            proposal.proposer_user_id,
            "community.proposal_decided",
            {
                "proposal_id": str(proposal.id),
                "decision": proposal.status,
                **(
                    {"community_id": str(community.id), "slug": community.slug} if community else {}
                ),
            },
        )
        await self.s.flush()
        return (await self._rows([proposal], {}))[0]
