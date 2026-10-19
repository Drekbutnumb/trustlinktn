import re
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import Labels
from app.api.v1.profile_schemas import (
    ConfirmedOut,
    GovernorateOut,
    ProfileCoreOut,
    ProfileCountsOut,
    ShownOut,
    SwitchesOut,
)
from app.core.errors import NotFoundError
from app.core.tz import TUNIS
from app.models.commerce import StoreRating
from app.models.community import Comment, Community, CommunityFollow, Post
from app.models.stores import Governorate, StoreDetails
from app.models.users import User
from app.services.community.feed import visible_posts
from app.services.market_orders.buyer_record import buyer_facts
from app.services.my_store import resolve_my_store
from app.services.settings import get_setting

NICKNAME = re.compile(r"^[a-z0-9._]{3,20}$")
SWITCHES = ("show_finished_orders", "show_governorate")


class ProfileNotFoundError(NotFoundError):
    code = "profile_not_found"


@dataclass
class Found:
    user: User
    store_slug: str | None = None
    is_store: bool = False


async def find_member(session: AsyncSession, nickname: str) -> Found:
    nick = (nickname or "").strip().lower()
    user = (
        await session.scalar(select(User).where(User.nickname == nick, User.status == "active"))
        if NICKNAME.fullmatch(nick)
        else None
    )
    if user is None:
        raise ProfileNotFoundError("profile not found")
    return await store_of(session, user)


async def store_of(session: AsyncSession, user: User) -> Found:
    ref = await resolve_my_store(session, user)
    if ref is None or not ref.verified:
        return Found(user)
    slug = await session.scalar(
        select(StoreDetails.slug).where(StoreDetails.profile_id == ref.profile.id)
    )
    return Found(user, store_slug=slug, is_store=True)


def profile_prefs(user: User) -> dict[str, Any]:
    value = (user.preferences or {}).get("profile")
    return dict(value) if isinstance(value, dict) else {}


async def switches_of(session: AsyncSession, user: User) -> SwitchesOut:
    defaults = await get_setting(session, "profile_switch_defaults")
    prefs = profile_prefs(user)
    return SwitchesOut(
        **{
            key: bool(prefs[key] if isinstance(prefs.get(key), bool) else defaults.get(key, False))
            for key in SWITCHES
        }
    )


async def governorate_of(session: AsyncSession, user: User) -> GovernorateOut | None:
    code = profile_prefs(user).get("governorate_code")
    row = await session.get(Governorate, code) if isinstance(code, str) else None
    if row is None or not row.active:
        return None
    return GovernorateOut(
        code=row.code, name=Labels(fr=row.name_fr, ar=row.name_ar, en=row.name_en)
    )


def public_posts(user_id: uuid.UUID):
    return visible_posts().where(
        Post.author_user_id == user_id,
        Post.store_profile_id.is_(None),
        Post.shared_claim_id.is_(None),
    )


def public_communities(user_id: uuid.UUID):
    return (
        select(Community)
        .join(CommunityFollow, CommunityFollow.community_id == Community.id)
        .where(CommunityFollow.user_id == user_id, Community.archived_at.is_(None))
    )


def published_reviews(user_id: uuid.UUID):
    return select(StoreRating).where(
        StoreRating.rater_user_id == user_id, StoreRating.status == "published"
    )


async def _count(session: AsyncSession, stmt) -> int:
    return int(await session.scalar(select(func.count()).select_from(stmt.subquery())) or 0)


async def useful_received(session: AsyncSession, user_id: uuid.UUID) -> int:
    posts = await session.scalar(
        select(func.coalesce(func.sum(Post.helpful_count), 0)).where(
            Post.author_user_id == user_id,
            Post.store_profile_id.is_(None),
            Post.shared_claim_id.is_(None),
            Post.status == "visible",
        )
    )
    comments = await session.scalar(
        select(func.coalesce(func.sum(Comment.helpful_count), 0)).where(
            and_(
                Comment.author_user_id == user_id,
                Comment.store_profile_id.is_(None),
                Comment.status == "visible",
            )
        )
    )
    return int(posts or 0) + int(comments or 0)


async def build_core(session: AsyncSession, user: User) -> ProfileCoreOut:
    switches = await switches_of(session, user)
    finished = None
    if switches.show_finished_orders:
        facts = await buyer_facts(
            session,
            identifier_id=user.phone_identifier_id,
            user_id=user.id,
            months=0,
        )
        finished = facts.finished
    return ProfileCoreOut(
        nickname=user.nickname or "",
        bio=user.bio,
        tint_code=user.profile_tint_code,
        member_since=user.created_at.astimezone(TUNIS).strftime("%Y-%m"),
        confirmed=ConfirmedOut(phone=True, email=user.email_verified_at is not None),
        counts=ProfileCountsOut(
            posts=await _count(session, public_posts(user.id)),
            reviews=await _count(session, published_reviews(user.id)),
            communities=await _count(session, public_communities(user.id)),
        ),
        useful_received=await useful_received(session, user.id),
        shown=ShownOut(
            finished_orders=finished,
            governorate=await governorate_of(session, user) if switches.show_governorate else None,
        ),
    )
