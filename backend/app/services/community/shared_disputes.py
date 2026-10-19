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
from app.services.parties import party_role, party_user_ids, respondent_user_ids_many
from app.services.public_disputes import PublicDisputes, listed_sql
from app.services.settings import get_setting

SHARED_KIND = "shared_dispute"
ROLE_OF = {"claimant": "reporter", "respondent": "store"}


@dataclass
class Shareable:
    claim: Claim
    poster_role: str
    title: str


async def claim_to_share(
    session: AsyncSession, user: User, community: Community, case_number: str
) -> Shareable:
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
            Post.removed_at.is_(None),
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


@dataclass
class Sides:
    claim_id: uuid.UUID
    poster_role: str | None
    store_profile_id: uuid.UUID | None = None
    company_user_ids: set[uuid.UUID] = field(default_factory=set)


async def sides_of(session: AsyncSession, posts: Sequence[Post]) -> dict[uuid.UUID, Sides]:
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
    respondents = await respondent_user_ids_many(session, list(claims.values()))
    out: dict[uuid.UUID, Sides] = {}
    for post in shared:
        claim = claims.get(post.shared_claim_id)
        if claim is None:
            continue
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
