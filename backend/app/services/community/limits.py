"""Who may post, comment and react right now, and how often.

- Suspended accounts can't do anything here.
- Posting pause: content removed by moderators `community_removals_to_pause` times
  within `community_removal_window_days` pauses posting and commenting for
  `community_pause_days` after the last removal (reactions stay allowed). Computed from
  the content itself: nothing to store, lifts itself, restoring content lifts it too.
- Rate limits per hour and per day for each action (settings), stricter for accounts
  younger than `community_new_account_days`. Staff have no rate limits.

Counters live in Redis (fixed windows); a refused attempt is not counted.
"""

import math
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Literal

from redis.asyncio import Redis
from sqlalchemy import func, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import RateLimitedError
from app.models.community import Comment, Post
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.permissions import is_staff
from app.services.sanctions import active_kinds
from app.services.settings import get_setting

Action = Literal["post", "comment", "reaction"]
ACTIONS: tuple[Action, ...] = ("post", "comment", "reaction")
_PLURAL = {"post": "posts", "comment": "comments", "reaction": "reactions"}
_WINDOWS = {"hour": 3600, "day": 86_400}
# Actions a posting pause stops (reacting stays allowed).
PAUSED_ACTIONS = {"post", "comment"}


class AccountSuspendedError(ForbiddenError):
    code = "account_suspended"


class PostingPausedError(ForbiddenError):
    code = "posting_paused"

    def __init__(self, until: datetime):
        super().__init__(
            "several of your posts or comments were removed by moderators: posting is "
            "paused for a few days"
        )
        self.extra = {"until": until.isoformat()}


class CommunityRateLimitedError(RateLimitedError):
    def __init__(self, action: str, window: str, limit: int, retry_after: int):
        super().__init__(
            f"you reached the limit of {limit} {_PLURAL[action]} per {window}",
            retry_after_seconds=retry_after,
        )
        self.extra = {
            "action": action,
            "window": window,
            "limit": limit,
            "retry_after_seconds": retry_after,
        }


@dataclass
class ActionLimits:
    action: str
    per_hour: int | None  # None = no limit (staff)
    per_day: int | None
    used_hour: int = 0
    used_day: int = 0
    retry_after_seconds: int | None = None  # set when a limit is reached

    @property
    def allowed(self) -> bool:
        return self.retry_after_seconds is None


@dataclass
class PostingStatus:
    can_post: bool
    can_comment: bool
    can_react: bool
    # Why posting is refused: account_suspended | posting_paused | rate_limited
    reason: str | None
    paused_until: datetime | None
    new_account: bool
    new_account_until: datetime | None
    actions: list[ActionLimits] = field(default_factory=list)


def _key(action: str, window: str, user: User) -> str:
    return f"community:limit:{action}:{window}:{user.id}"


async def _suspended(session: AsyncSession, user: User) -> bool:
    return user.status != "active" or "account_suspended" in await active_kinds(session, user.id)


async def paused_until(session: AsyncSession, user: User) -> datetime | None:
    """End of the current posting pause, or None."""
    needed = int(await get_setting(session, "community_removals_to_pause"))
    if needed <= 0:
        return None
    now = datetime.now(UTC)
    since = now - timedelta(days=int(await get_setting(session, "community_removal_window_days")))

    def removed(model):
        return select(model.removed_at.label("at")).where(
            model.author_user_id == user.id,
            model.status == "removed",
            model.removed_by.is_not(None),
            model.removed_by != model.author_user_id,  # not deleted by the author
            model.removed_at >= since,
        )

    both = union_all(removed(Post), removed(Comment)).subquery()
    count, last = (
        await session.execute(select(func.count(), func.max(both.c.at)).select_from(both))
    ).one()
    if count < needed or last is None:
        return None
    until = last + timedelta(days=int(await get_setting(session, "community_pause_days")))
    return until if until > now else None


async def _new_account_until(session: AsyncSession, user: User) -> datetime | None:
    days = int(await get_setting(session, "community_new_account_days"))
    until = user.created_at + timedelta(days=days)
    return until if until > datetime.now(UTC) else None


async def _limits(session: AsyncSession, user: User, action: str) -> tuple[int, int] | None:
    """(per hour, per day) for this user, None for staff."""
    if is_staff(user):
        return None
    hour = int(await get_setting(session, f"community_{_PLURAL[action]}_per_hour"))
    day = int(await get_setting(session, f"community_{_PLURAL[action]}_per_day"))
    if await _new_account_until(session, user):
        factor = float(await get_setting(session, "community_new_account_limit_factor"))
        hour, day = (max(1, math.floor(v * factor)) for v in (hour, day))
    return hour, day


async def check_posting(session: AsyncSession, redis: Redis, user: User, action: Action) -> None:
    """Raises AccountSuspendedError, PostingPausedError or CommunityRateLimitedError
    (429 with retry_after_seconds); otherwise counts the action."""
    if action not in ACTIONS:
        raise ValueError(f"unknown action: {action}")
    if await _suspended(session, user):
        raise AccountSuspendedError("your account is suspended")
    if action in PAUSED_ACTIONS and (until := await paused_until(session, user)):
        raise PostingPausedError(until)
    limits = await _limits(session, user, action)
    if limits is None:
        return
    keys = [_key(action, w, user) for w in _WINDOWS]
    async with redis.pipeline(transaction=True) as pipe:
        for key, seconds in zip(keys, _WINDOWS.values(), strict=True):
            pipe.incr(key)
            pipe.expire(key, seconds, nx=True)
        results = await pipe.execute()
    counts = results[0::2]
    for key, window, count, limit in zip(keys, _WINDOWS, counts, limits, strict=True):
        if count > limit:
            async with redis.pipeline(transaction=True) as pipe:  # refused: not counted
                for k in keys:
                    pipe.decr(k)
                await pipe.execute()
            ttl = await redis.ttl(key)
            raise CommunityRateLimitedError(action, window, limit, max(int(ttl), 1))


async def posting_status(session: AsyncSession, redis: Redis, user: User) -> PostingStatus:
    """What the composer shows: can I post now, until when paused, limits left.
    Read-only (counts nothing)."""
    suspended = await _suspended(session, user)
    paused = None if suspended else await paused_until(session, user)
    new_until = await _new_account_until(session, user)
    actions: list[ActionLimits] = []
    for action in ACTIONS:
        limits = await _limits(session, user, action)
        if limits is None:
            actions.append(ActionLimits(action, None, None))
            continue
        keys = [_key(action, w, user) for w in _WINDOWS]
        used = [int(v or 0) for v in await redis.mget(keys)]
        item = ActionLimits(action, limits[0], limits[1], used[0], used[1])
        for key, count, limit in zip(keys, used, limits, strict=True):
            if count >= limit:
                ttl = max(int(await redis.ttl(key)), 1)
                item.retry_after_seconds = max(item.retry_after_seconds or 0, ttl)
        actions.append(item)
    by_action = {a.action: a for a in actions}
    can_post = not suspended and paused is None and by_action["post"].allowed
    reason = None
    if suspended:
        reason = "account_suspended"
    elif paused:
        reason = "posting_paused"
    elif not can_post:
        reason = "rate_limited"
    return PostingStatus(
        can_post=can_post,
        can_comment=not suspended and paused is None and by_action["comment"].allowed,
        can_react=not suspended and by_action["reaction"].allowed,
        reason=reason,
        paused_until=paused,
        new_account=new_until is not None,
        new_account_until=new_until,
        actions=actions,
    )
