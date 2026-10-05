"""Sharing a public dispute in a community (COM-3).

A post of kind `shared_dispute` carries one public dispute (a claim against a store or a delivery
company that has a case number and is public). What the post shows of it is the live public
projection (`PublicDisputes.cards_of`: the buyer as "Acheteur", masked texts, masked copies of the
proofs a moderator confirmed): never anything else, so the post can't leak what the dispute hides.

Rules:
- only a party may share it (the reporter, or the reported store / company), under their own
  nickname, with no choice (the composer says so); one post per dispute per community;
- a private claim (a person, a buyer, a number, a delivery agent, a seller->buyer claim), a claim
  pulled back or dismissed, can never be shared: the answer is 404 `dispute_not_found`;
- the post's title is the dispute's public title (masked) unless the member wrote one; no photo
  goes in the post (the proofs are in the card: an original must never come out here);
- the other side is told (`community.dispute_shared`);
- in the post's replies, the reported store's own replies (written as the store; for a company,
  its official representatives') come first.
Comments and reactions on the post never touch a store's level, facts or ratings.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.errors import NotFoundError
from app.models.claims import Claim
from app.models.community import Community, Post
from app.models.identity import Profile
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.inbox import notify_user
from app.services.parties import party_role, party_user_ids, respondent_user_ids
from app.services.public_disputes import PublicDisputes, listed_sql
from app.services.settings import get_setting

SHARED_KIND = "shared_dispute"
ROLE_OF = {"claimant": "reporter", "respondent": "store"}  # a party's name in the community


@dataclass
class Shareable:
    claim: Claim
    poster_role: str  # reporter | store
    title: str  # the dispute's public title (masked), or its case number


async def claim_to_share(
    session: AsyncSession, user: User, community: Community, case_number: str
) -> Shareable:
    """The public dispute `user` may share in `community`, or the error that says why not:
    404 dispute_not_found (unknown, private, pulled back), 403 not_a_party, 409 already_shared."""
    case = (case_number or "").strip().upper()
    claim = await session.scalar(select(Claim).where(Claim.case_number == case, listed_sql()))
    if claim is None:
        raise NotFoundError("dispute not found", code="dispute_not_found")
    role = await party_role(session, user, claim)
    if role is None:
        raise ForbiddenError("only a party to this dispute can share it", code="not_a_party")
    existing = await session.scalar(
        select(Post.id).where(
            Post.community_id == community.id,
            Post.shared_claim_id == claim.id,
            Post.removed_at.is_(None),  # the unique index's condition (uq_posts_shared_once)
        )
    )
    if existing is not None:
        raise already_shared(existing)
    card = (await PublicDisputes(session, get_crypto()).cards_of([claim.id]))[claim.id]
    shown = card.title.text if card.title.text and not card.title.withheld else None
    max_chars = int(await get_setting(session, "community_title_max_chars"))
    return Shareable(claim, ROLE_OF[role], (shown or claim.case_number or "")[:max_chars])


def already_shared(post_id: uuid.UUID) -> ConflictError:
    err = ConflictError("this dispute is already shared in this community", code="already_shared")
    err.extra = {"post_id": str(post_id)}
    return err


async def tell_other_side(
    session: AsyncSession, claim: Claim, post: Post, poster: User, poster_role: str, slug: str
) -> None:
    """The other party is told the dispute was shared (ids and codes: the app words it)."""
    sides = await party_user_ids(session, claim)
    others = sides["respondent"] if poster_role == "reporter" else sides["claimant"]
    for user_id in dict.fromkeys(others):
        if user_id != poster.id:
            await notify_user(
                session,
                user_id,
                "community.dispute_shared",
                {"post_id": str(post.id), "case_number": claim.case_number, "community": slug},
            )


# ---------- who is who in a post that shares a dispute ----------


@dataclass
class Sides:
    """The two sides of the shared dispute, for one post: who posted (reporter | store | None when
    the poster is no longer a party), the reported store (its profile) or the reported company's
    official representatives."""

    claim_id: uuid.UUID
    poster_role: str | None
    store_profile_id: uuid.UUID | None = None
    company_user_ids: set[uuid.UUID] = field(default_factory=set)


async def sides_of(session: AsyncSession, posts: Sequence[Post]) -> dict[uuid.UUID, Sides]:
    """By post id, for the posts that share a dispute (the others are not in the answer)."""
    shared = [p for p in posts if p.shared_claim_id is not None]
    if not shared:
        return {}
    claims = {
        c.id: c
        for c in await session.scalars(
            select(Claim).where(Claim.id.in_({p.shared_claim_id for p in shared}))
        )
    }
    profiles = {
        identifier_id: profile_id
        for identifier_id, profile_id in (
            await session.execute(
                select(Profile.identifier_id, Profile.id).where(
                    Profile.identifier_id.in_(
                        {
                            c.target_identifier_id
                            for c in claims.values()
                            if c.direction != "to_delivery"
                        }
                    )
                )
            )
        ).all()
    }
    respondents: dict[uuid.UUID, list[uuid.UUID]] = {}
    out: dict[uuid.UUID, Sides] = {}
    for post in shared:
        claim = claims.get(post.shared_claim_id)
        if claim is None:
            continue
        if claim.id not in respondents:
            respondents[claim.id] = await respondent_user_ids(session, claim)
        role = None
        if post.author_user_id == claim.claimant_user_id:
            role = "reporter"
        elif post.author_user_id in respondents[claim.id]:
            role = "store"
        sides = Sides(claim.id, role)
        if claim.direction == "to_delivery":
            sides.company_user_ids = set(respondents[claim.id])
        else:
            sides.store_profile_id = profiles.get(claim.target_identifier_id)
        out[post.id] = sides
    return out
