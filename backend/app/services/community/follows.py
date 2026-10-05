"""Following a post (COM-6): told about its new replies.

- Any signed-in member follows any visible post (also their own, also one they commented on),
  and stops any time (history kept: `removed_at`). Toggles are rate limited per hour (setting).
- A new comment or reply on a followed post tells its followers (`community.followed_reply`,
  payload post_id + comment_id), except the writer and anyone who already gets a more specific
  notification for the same comment (the post's author, the parent's author, a mentioned member).
  One unread follow notification per post and follower: more replies wait behind it, so a busy
  post never floods the bell (read it, and the next reply tells again).
- Following changes nothing about ranking, tiers, facts or ratings.
"""

import uuid
from collections.abc import Iterable
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.core.rate_limit import hit
from app.models.community import Comment, Community, Post, PostFollow
from app.models.images import Notification
from app.models.users import User
from app.services.claims import ConflictError
from app.services.inbox import notify_user
from app.services.settings import get_setting

KIND_FOLLOWED_REPLY = "community.followed_reply"


class PostFollowService:
    def __init__(self, session: AsyncSession, redis: Redis | None):
        self.s = session
        self.redis = redis

    async def set_follow(self, user: User, post_id: uuid.UUID, follow: bool) -> bool:
        """Follow / unfollow (idempotent); returns whether the user follows now. Following needs
        a visible post of a community that is not archived; unfollowing always works."""
        post = await self.s.get(Post, post_id)
        if post is None or (follow and post.status != "visible"):
            raise NotFoundError("post not found", code="post_not_found")
        if self.redis is not None:
            limit = int(await get_setting(self.s, "community_post_follows_per_hour"))
            await hit(self.redis, f"postfollow:{user.id}", limit, 3600)
        if follow:
            archived = await self.s.scalar(
                select(Community.archived_at).where(Community.id == post.community_id)
            )
            if archived is not None:
                raise ConflictError(
                    "this community is archived (read only)", code="community_archived"
                )
            await self.s.execute(
                insert(PostFollow)
                .values(user_id=user.id, post_id=post.id)
                .on_conflict_do_nothing(
                    index_elements=["user_id", "post_id"], index_where=text("removed_at IS NULL")
                )
            )
        else:
            await self.s.execute(
                update(PostFollow)
                .where(
                    PostFollow.user_id == user.id,
                    PostFollow.post_id == post.id,
                    PostFollow.removed_at.is_(None),
                )
                .values(removed_at=datetime.now(UTC))
            )
        await self.s.flush()
        return follow

    async def followed(self, user_id: uuid.UUID, post_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
        """Which of these posts the user follows now."""
        ids = list(set(post_ids))
        if not ids:
            return set()
        return set(
            await self.s.scalars(
                select(PostFollow.post_id).where(
                    PostFollow.user_id == user_id,
                    PostFollow.post_id.in_(ids),
                    PostFollow.removed_at.is_(None),
                )
            )
        )

    async def notify_followers(
        self, post: Post, comment: Comment, skip: Iterable[uuid.UUID]
    ) -> list[uuid.UUID]:
        """Tells the followers of `post` about `comment` (no commit); who was told. `skip`: the
        writer and everyone already notified for this comment."""
        followers = set(
            await self.s.scalars(
                select(PostFollow.user_id).where(
                    PostFollow.post_id == post.id, PostFollow.removed_at.is_(None)
                )
            )
        ) - set(skip)
        if not followers:
            return []
        waiting = set(
            await self.s.scalars(
                select(Notification.user_id).where(
                    Notification.user_id.in_(followers),
                    Notification.kind == KIND_FOLLOWED_REPLY,
                    Notification.read_at.is_(None),
                    Notification.payload["post_id"].astext == str(post.id),
                )
            )
        )
        told = sorted(followers - waiting)
        for user_id in told:
            await notify_user(
                self.s,
                user_id,
                KIND_FOLLOWED_REPLY,
                {"post_id": str(post.id), "comment_id": str(comment.id)},
                actor_id=comment.author_user_id,
            )
        return told
