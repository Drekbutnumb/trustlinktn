"""Reactions (upvote, helpful, save, share) on posts and comments.

One per user, target and kind. A reaction is always kept (your saves, your upvote
highlight) but only COUNTS in the counters and the ranking when:
- it isn't on your own content (a store's owner on the store's posts included),
- your account is at least `community_vote_min_account_days` old,
- no other counted reaction of the same kind on the same target came from the same
  device (the device of your current session).
Counters, score and hot score change in the same transaction. Reactions only sort
content: they never touch trust tiers, store facts or ratings.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.community import Comment, Post, Reaction, ReactionKind
from app.models.ownership import OwnershipPeriod
from app.models.users import Device, Session, User
from app.services.community import limits
from app.services.community.ranking import (
    COMMENT_COUNTERS,
    POST_COUNTERS,
    Weights,
    load_weights,
    rescore_comment,
    rescore_post,
)
from app.services.settings import get_setting

TargetType = Literal["post", "comment"]
_MODELS = {"post": Post, "comment": Comment}
_COUNTERS = {"post": POST_COUNTERS, "comment": COMMENT_COUNTERS}


@dataclass
class ReactionResult:
    target: Post | Comment
    active: bool  # the viewer now has this reaction
    counted: bool  # it counts in the counters / ranking


async def device_hash_for_session(
    session: AsyncSession, session_id: uuid.UUID | None
) -> bytes | None:
    """The device key hash of the signed-in session (None: unknown device)."""
    if session_id is None:
        return None
    return await session.scalar(
        select(Device.device_key_hash)
        .join(Session, Session.device_id == Device.id)
        .where(Session.id == session_id)
    )


def _rescore(target: Post | Comment, weights: Weights) -> None:
    if isinstance(target, Post):
        rescore_post(target, weights)
    else:
        rescore_comment(target, weights)


class ReactionService:
    def __init__(self, session: AsyncSession, redis: Redis | None):
        self.s = session
        self.redis = redis

    async def _allowed_kind(self, target_type: TargetType, kind: str) -> None:
        targets = dict(await get_setting(self.s, "community_reaction_targets"))
        row = await self.s.get(ReactionKind, kind)
        if row is None or not row.active or kind not in targets.get(target_type, []):
            raise ValidationFailedError(
                f"'{kind}' isn't a reaction for a {target_type}", code="invalid_reaction"
            )

    async def _target(self, target_type: TargetType, target_id: uuid.UUID) -> Post | Comment:
        model = _MODELS[target_type]
        target = await self.s.get(model, target_id, with_for_update=True, populate_existing=True)
        if target is None or target.status != "visible":
            raise NotFoundError(f"{target_type} not found", code=f"{target_type}_not_found")
        if isinstance(target, Comment):
            post_status = await self.s.scalar(select(Post.status).where(Post.id == target.post_id))
            if post_status != "visible":
                raise NotFoundError("comment not found", code="comment_not_found")
        return target

    async def _is_own(self, user: User, target: Post | Comment) -> bool:
        if target.author_user_id == user.id:
            return True
        if target.store_profile_id is None:
            return False
        owner = await self.s.scalar(
            select(OwnershipPeriod.id).where(
                OwnershipPeriod.profile_id == target.store_profile_id,
                OwnershipPeriod.user_id == user.id,
                OwnershipPeriod.ended_at.is_(None),
            )
        )
        return owner is not None

    async def _counts(
        self,
        user: User,
        target_type: TargetType,
        target: Post | Comment,
        kind: str,
        device_hash: bytes | None,
    ) -> bool:
        if await self._is_own(user, target):
            return False
        min_days = int(await get_setting(self.s, "community_vote_min_account_days"))
        if user.created_at > datetime.now(UTC) - timedelta(days=min_days):
            return False
        if device_hash is not None:
            same_device = await self.s.scalar(
                select(Reaction.id).where(
                    Reaction.target_type == target_type,
                    Reaction.target_id == target.id,
                    Reaction.kind == kind,
                    Reaction.counted.is_(True),
                    Reaction.device_key_hash == device_hash,
                    Reaction.user_id != user.id,
                )
            )
            if same_device is not None:
                return False
        return True

    async def counts_toward(
        self,
        user: User,
        target_type: str,
        target: Post | Comment,
        kind: str,
        device_hash: bytes | None,
    ) -> bool:
        """Whether this reaction counts (the rules above), for content that is not a post or a
        reply: a product's comment (CAT-8) has the same author / store fields, its own counter."""
        return await self._counts(user, target_type, target, kind, device_hash)  # type: ignore

    async def react(
        self,
        user: User,
        target_type: TargetType,
        target_id: uuid.UUID,
        kind: str,
        *,
        session_id: uuid.UUID | None = None,
    ) -> ReactionResult:
        """Add a reaction (idempotent: reacting twice changes nothing)."""
        await self._allowed_kind(target_type, kind)
        target = await self._target(target_type, target_id)
        existing = await self.s.scalar(
            select(Reaction).where(
                Reaction.user_id == user.id,
                Reaction.target_type == target_type,
                Reaction.target_id == target.id,
                Reaction.kind == kind,
            )
        )
        if existing is not None:
            return ReactionResult(target, True, existing.counted)
        if self.redis is not None:
            await limits.check_posting(self.s, self.redis, user, "reaction")
        device_hash = await device_hash_for_session(self.s, session_id)
        counted = await self._counts(user, target_type, target, kind, device_hash)
        self.s.add(
            Reaction(
                user_id=user.id,
                target_type=target_type,
                target_id=target.id,
                kind=kind,
                counted=counted,
                device_key_hash=device_hash,
            )
        )
        if counted:
            column = _COUNTERS[target_type][kind]
            setattr(target, column, (getattr(target, column) or 0) + 1)
            _rescore(target, await load_weights(self.s))
        await self.s.flush()
        return ReactionResult(target, True, counted)

    async def unreact(
        self, user: User, target_type: TargetType, target_id: uuid.UUID, kind: str
    ) -> ReactionResult:
        """Remove a reaction (idempotent)."""
        await self._allowed_kind(target_type, kind)
        target = await self._target(target_type, target_id)
        counted = await self.s.scalar(
            delete(Reaction)
            .where(
                Reaction.user_id == user.id,
                Reaction.target_type == target_type,
                Reaction.target_id == target.id,
                Reaction.kind == kind,
            )
            .returning(Reaction.counted)
        )
        if counted:
            column = _COUNTERS[target_type][kind]
            setattr(target, column, max(0, (getattr(target, column) or 0) - 1))
            _rescore(target, await load_weights(self.s))
        await self.s.flush()
        return ReactionResult(target, False, bool(counted))


async def recount(
    session: AsyncSession, target_type: TargetType, target_ids: list[uuid.UUID]
) -> int:
    """Recompute reaction counters + scores from the counted reactions (e.g. after the
    watcher set counted=false on a vote ring). Returns how many targets changed."""
    if not target_ids:
        return 0
    counters = _COUNTERS[target_type]
    rows = await session.execute(
        select(Reaction.target_id, Reaction.kind, func.count())
        .where(
            Reaction.target_type == target_type,
            Reaction.target_id.in_(target_ids),
            Reaction.counted.is_(True),
        )
        .group_by(Reaction.target_id, Reaction.kind)
    )
    counts: dict[uuid.UUID, dict[str, int]] = {}
    for target_id, kind, n in rows:
        counts.setdefault(target_id, {})[kind] = n
    weights = await load_weights(session)
    model = _MODELS[target_type]
    changed = 0
    for target in await session.scalars(
        select(model).where(model.id.in_(target_ids)).with_for_update()
    ):
        before = target.score
        for kind, column in counters.items():
            if kind in ("comment", "reply", "view"):
                continue  # not reactions
            setattr(target, column, counts.get(target.id, {}).get(kind, 0))
        _rescore(target, weights)
        changed += int(target.score != before)
    await session.flush()
    return changed
