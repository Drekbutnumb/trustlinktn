"""Comments and replies (nested up to depth 8), the comment tree, accepted answers.

- Create: on a visible post of a non-archived community; a reply's parent must be a
  visible comment of the same post. Optional pictures and posting as your verified
  store (like posts). Text goes through filters; safety limits apply.
- Counters: post.comment_count = visible comments, comment.reply_count = visible direct
  replies; both kept by apply_comment_status (moderation uses it too). The post's score
  and last activity move with each comment.
- Notifications: a comment on your post, a reply to your comment, your answer accepted.
- Tree: top-level comments paginated (accepted answer pinned first), their replies
  loaded in one recursive query. Removed comments with replies stay as placeholders.
- Outbox: community.comment_created {comment_id}.
"""

import uuid
from datetime import UTC, datetime
from typing import Literal

from redis.asyncio import Redis
from sqlalchemy import Select, and_, not_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.community import Comment, Community, Post
from app.models.system import OutboxJob
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.community import filters, limits
from app.services.community.media import MediaService
from app.services.community.posts import AUTHOR_DELETED, owned_store
from app.services.community.present import paginate
from app.services.community.ranking import Weights, load_weights, rescore_comment, rescore_post
from app.services.inbox import notify_user
from app.services.permissions import is_staff
from app.services.settings import get_setting

MAX_DEPTH = 8  # also a DB check constraint
Sort = Literal["best", "new", "old"]


def _order(model, sort: Sort):
    if sort == "new":
        return [(model.created_at, True), (model.id, True)]
    if sort == "old":
        return [(model.created_at, False), (model.id, False)]
    return [(model.score, True), (model.created_at, False), (model.id, False)]


def _key(sort: Sort):
    if sort == "best":
        return lambda c: [c.score, c.created_at, c.id]
    return lambda c: [c.created_at, c.id]


async def apply_comment_status(
    session: AsyncSession,
    comment: Comment,
    status: str,
    *,
    actor_id: uuid.UUID | None,
    reason: str | None = None,
    weights: Weights | None = None,
) -> bool:
    """visible | hidden | removed, keeping post.comment_count, the parent's reply_count,
    both scores and the accepted answer right. Returns False when nothing changed."""
    if status not in ("visible", "hidden", "removed"):
        raise ValueError(f"unknown status: {status}")
    before = comment.status
    if before == status:
        return False
    comment.status = status
    if status == "visible":
        comment.removed_at = comment.removed_by = comment.removal_reason = None
    else:
        comment.removed_at = datetime.now(UTC)
        comment.removed_by = actor_id
        comment.removal_reason = reason
    post = await session.get(Post, comment.post_id, with_for_update=True, populate_existing=True)
    if (before == "visible") != (status == "visible"):
        delta = 1 if status == "visible" else -1
        weights = weights or await load_weights(session)
        post.comment_count = max(0, post.comment_count + delta)
        rescore_post(post, weights)
        if comment.parent_id is not None:
            parent = await session.get(
                Comment, comment.parent_id, with_for_update=True, populate_existing=True
            )
            if parent is not None:
                parent.reply_count = max(0, parent.reply_count + delta)
                rescore_comment(parent, weights)
    if status == "removed" and post.accepted_comment_id == comment.id:
        post.accepted_comment_id = None
    await session.flush()
    return True


class CommentService:
    def __init__(self, session: AsyncSession, redis: Redis | None, media: MediaService):
        self.s = session
        self.redis = redis
        self.media = media
        self._weights: Weights | None = None

    async def weights(self) -> Weights:
        if self._weights is None:
            self._weights = await load_weights(self.s)
        return self._weights

    # ---------- read ----------

    async def get(self, comment_id: uuid.UUID, viewer: User | None) -> Comment:
        """A comment of a post the viewer may see (non-visible comments come back as
        placeholders from the presenter)."""
        comment = await self.s.get(Comment, comment_id)
        if comment is None:
            raise NotFoundError("comment not found", code="comment_not_found")
        post = await self.s.get_one(Post, comment.post_id)
        staff_or_author = viewer is not None and (
            is_staff(viewer) or post.author_user_id == viewer.id
        )
        if post.status != "visible" and not staff_or_author:
            raise NotFoundError("comment not found", code="comment_not_found")
        return comment

    async def tree(
        self,
        post: Post,
        viewer: User | None,
        *,
        sort: Sort = "best",
        cursor: str | None = None,
        limit: int = 20,
    ) -> tuple[list[Comment], list[Comment], str | None]:
        """(top-level comments of this page, all their replies, next cursor). The
        accepted answer comes first on the first page (best sort)."""
        roots_q: Select = select(Comment).where(
            Comment.post_id == post.id, Comment.parent_id.is_(None), self._shown(viewer)
        )
        pinned: list[Comment] = []
        if sort == "best" and post.accepted_comment_id is not None:
            roots_q = roots_q.where(Comment.id != post.accepted_comment_id)
            if cursor is None:
                accepted = await self.s.get(Comment, post.accepted_comment_id)
                if accepted and accepted.parent_id is None and accepted.status == "visible":
                    pinned = [accepted]
        roots, next_cursor = await paginate(
            self.s,
            roots_q,
            _order(Comment, sort),
            cursor=cursor,
            limit=limit,
            key=_key(sort),
        )
        roots = pinned + roots
        return roots, await self.descendants([c.id for c in roots], viewer, sort), next_cursor

    async def descendants(
        self, root_ids: list[uuid.UUID], viewer: User | None, sort: Sort = "best"
    ) -> list[Comment]:
        """Every reply under these comments (one recursive query), shallow levels first,
        each level in display order; capped by community_tree_max_replies."""
        if not root_ids:
            return []
        cap = int(await get_setting(self.s, "community_tree_max_replies"))
        tree = select(Comment.id).where(Comment.parent_id.in_(root_ids)).cte("tree", recursive=True)
        child = aliased(Comment)
        tree = tree.union_all(select(child.id).where(child.parent_id == tree.c.id))
        order = [(Comment.depth, False), *_order(Comment, sort)]
        stmt = (
            select(Comment)
            .where(Comment.id.in_(select(tree.c.id)), self._shown(viewer))
            .order_by(*[c.desc() if d else c.asc() for c, d in order])
            .limit(cap)
        )
        return list(await self.s.scalars(stmt))

    @staticmethod
    def _shown(viewer: User | None):
        """Visible comments, own ones, and non-visible ones that still have replies
        (placeholders). Staff see everything."""
        if viewer is not None and is_staff(viewer):
            return Comment.id.is_not(None)
        conds = [Comment.status == "visible", Comment.reply_count > 0]
        if viewer is not None:
            conds.append(
                and_(
                    Comment.author_user_id == viewer.id,
                    not_(and_(Comment.status == "removed", Comment.removed_by == viewer.id)),
                )
            )
        return or_(*conds)

    # ---------- write ----------

    async def _open_post(self, post_id: uuid.UUID) -> Post:
        post = await self.s.get(Post, post_id, with_for_update=True, populate_existing=True)
        if post is None or post.status != "visible":
            raise NotFoundError("post not found", code="post_not_found")
        archived = await self.s.scalar(
            select(Community.archived_at).where(Community.id == post.community_id)
        )
        if archived is not None:
            raise ConflictError("this community is archived (read only)", code="community_archived")
        return post

    async def _check_length(self, body: str) -> None:
        max_chars = int(await get_setting(self.s, "community_comment_max_chars"))
        if not 1 <= len(body) <= max_chars:
            raise ValidationFailedError(
                f"a comment needs 1 to {max_chars} characters", code="invalid_body"
            )

    async def create(
        self,
        user: User,
        post_id: uuid.UUID,
        body: str,
        *,
        parent_id: uuid.UUID | None = None,
        media_ids: list[uuid.UUID] | None = None,
        store_profile_id: uuid.UUID | None = None,
    ) -> Comment:
        post = await self._open_post(post_id)
        parent = None
        if parent_id is not None:
            parent = await self.s.get(Comment, parent_id, with_for_update=True)
            if parent is None or parent.post_id != post.id or parent.status != "visible":
                raise NotFoundError("comment not found", code="comment_not_found")
            if parent.depth >= MAX_DEPTH:
                raise ValidationFailedError(
                    "this thread is too deep: reply higher up", code="thread_too_deep"
                )
        store = await owned_store(self.s, user, store_profile_id) if store_profile_id else None
        body = (body or "").strip()
        await self._check_length(body)
        max_media = int(await get_setting(self.s, "community_media_per_comment"))
        media = await self.media.attachable(user, media_ids or [], max_media)
        await filters.ensure_allowed(self.s, body=body)
        if self.redis is not None:
            await limits.check_posting(self.s, self.redis, user, "comment")

        comment = Comment(
            post_id=post.id,
            parent_id=parent.id if parent else None,
            depth=parent.depth + 1 if parent else 0,
            author_user_id=user.id,
            store_profile_id=store.id if store else None,
            body=body,
        )
        self.s.add(comment)
        await self.s.flush()
        await self.s.refresh(comment)
        self.media.attach(media, comment_id=comment.id)

        weights = await self.weights()
        post.comment_count += 1
        post.last_activity_at = datetime.now(UTC)
        rescore_post(post, weights)
        if parent is not None:
            parent.reply_count += 1
            rescore_comment(parent, weights)

        payload = {"post_id": str(post.id), "comment_id": str(comment.id)}
        if parent is not None and parent.author_user_id != user.id:
            await notify_user(self.s, parent.author_user_id, "community.reply", payload)
        if post.author_user_id != user.id and (
            parent is None or parent.author_user_id != post.author_user_id
        ):
            await notify_user(self.s, post.author_user_id, "community.comment", payload)
        self.s.add(
            OutboxJob(job_type="community.comment_created", payload={"comment_id": str(comment.id)})
        )
        await self.s.flush()
        return comment

    async def edit(self, user: User, comment_id: uuid.UUID, body: str) -> Comment:
        comment = await self.s.get(
            Comment, comment_id, with_for_update=True, populate_existing=True
        )
        if comment is None or comment.author_user_id != user.id or comment.status == "removed":
            raise NotFoundError("comment not found", code="comment_not_found")
        if comment.status != "visible":
            raise ConflictError("a hidden comment can't be edited", code="comment_not_editable")
        body = (body or "").strip()
        await self._check_length(body)
        if body != comment.body:
            await filters.ensure_allowed(self.s, body=body)
            comment.body = body
            comment.edited_at = datetime.now(UTC)
            self.s.add(
                OutboxJob(
                    job_type="community.comment_edited", payload={"comment_id": str(comment.id)}
                )
            )
            await self.s.flush()
        return comment

    async def delete(self, user: User, comment_id: uuid.UUID) -> Comment:
        """Soft delete by the author (replies stay; it becomes a placeholder)."""
        comment = await self.s.get(
            Comment, comment_id, with_for_update=True, populate_existing=True
        )
        if comment is None or comment.author_user_id != user.id:
            raise NotFoundError("comment not found", code="comment_not_found")
        if comment.status != "removed":
            await apply_comment_status(
                self.s,
                comment,
                "removed",
                actor_id=user.id,
                reason=AUTHOR_DELETED,
                weights=await self.weights(),
            )
        return comment

    # ---------- accepted answer (question posts) ----------

    async def accept(self, user: User, post_id: uuid.UUID, comment_id: uuid.UUID | None) -> Post:
        """The post's author marks the best answer (None = unmark). The commenter is
        notified."""
        post = await self.s.get(Post, post_id, with_for_update=True, populate_existing=True)
        if post is None or post.status != "visible":
            raise NotFoundError("post not found", code="post_not_found")
        if post.author_user_id != user.id:
            raise ForbiddenError("only the author of the post can do this", code="not_post_author")
        if comment_id is None:
            post.accepted_comment_id = None
            await self.s.flush()
            return post
        kinds = list(await get_setting(self.s, "community_answerable_kinds"))
        if post.kind not in kinds:
            raise ValidationFailedError(
                "only questions have an accepted answer", code="not_a_question"
            )
        comment = await self.s.get(Comment, comment_id)
        if comment is None or comment.post_id != post.id or comment.status != "visible":
            raise NotFoundError("comment not found", code="comment_not_found")
        if comment.author_user_id == user.id:
            raise ValidationFailedError("you can't accept your own answer", code="own_answer")
        if post.accepted_comment_id != comment.id:
            post.accepted_comment_id = comment.id
            await notify_user(
                self.s,
                comment.author_user_id,
                "community.answer_accepted",
                {"post_id": str(post.id), "comment_id": str(comment.id)},
            )
        await self.s.flush()
        return post

    # ---------- lists ----------

    async def mine(
        self, user: User, cursor: str | None, limit: int
    ) -> tuple[list[Comment], str | None]:
        """Your comments, newest first (the ones you deleted are left out)."""
        stmt: Select = select(Comment).where(
            Comment.author_user_id == user.id,
            not_(and_(Comment.status == "removed", Comment.removed_by == user.id)),
        )
        return await paginate(
            self.s,
            stmt,
            [(Comment.created_at, True), (Comment.id, True)],
            cursor=cursor,
            limit=limit,
            key=lambda c: [c.created_at, c.id],
        )
