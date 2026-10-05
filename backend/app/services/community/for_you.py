"""What moved for a member in the communities (COM-5): the "for you here" lines of the home.

Counts and the ids needed to open the feed there; the app writes the words.
- answers_to_my_posts / replies_to_my_comments / accepted: the member's unread notifications of
  the kinds community.comment, community.reply and community.answer_accepted, grouped by post (the
  bell and these lines agree: once the notifications are read, the lines are gone).
- new_in_my_communities: new posts since the last visit in the communities the member follows,
  and the questions there still without a reply (not their own).
- animated: for an animateur, the content of their communities that members or the AI reported and
  no moderator has decided yet: only a count, never the content.

Nothing here lists or ranks a person.
"""

import uuid
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import (
    Comment,
    Community,
    CommunityAnimateur,
    CommunityFollow,
    ContentReport,
    Post,
)
from app.models.images import Notification
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.community.feed import has_visible_comment
from app.services.settings import get_setting

KIND_COMMENT = "community.comment"
KIND_REPLY = "community.reply"
KIND_ACCEPTED = "community.answer_accepted"
UNREAD_SCAN_MAX = 500  # newest unread notifications read to build the lines


@dataclass
class PostCount:
    post: Post
    community: Community
    count: int  # new comments (or replies) on it
    last_at: datetime


@dataclass
class Counted:
    count: int = 0
    posts: list[PostCount] = field(default_factory=list)  # newest first, capped


@dataclass
class AcceptedItem:
    post: Post
    community: Community
    comment_id: uuid.UUID | None
    at: datetime


@dataclass
class CommunityNew:
    community: Community
    posts: int
    unanswered: int


@dataclass
class Animated:
    community: Community
    open_reports: int


@dataclass
class ForYou:
    answers_to_my_posts: Counted
    replies_to_my_comments: Counted
    accepted: list[AcceptedItem]
    accepted_count: int
    new_posts: int
    unanswered_questions: int
    new_in_my_communities: list[CommunityNew]
    animated: list[Animated]


def _post_id(payload: dict) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(payload.get("post_id")))
    except ValueError:
        return None


class ForYouService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def for_you(self, user: User) -> ForYou:
        cap = int(await get_setting(self.s, "community_for_you_max_items"))
        notes = (
            await self.s.execute(
                select(Notification.kind, Notification.payload, Notification.created_at)
                .where(
                    Notification.user_id == user.id,
                    Notification.read_at.is_(None),
                    Notification.kind.in_((KIND_COMMENT, KIND_REPLY, KIND_ACCEPTED)),
                )
                .order_by(Notification.created_at.desc())
                .limit(UNREAD_SCAN_MAX)
            )
        ).all()
        post_ids = {pid for _, payload, _ in notes if (pid := _post_id(payload)) is not None}
        posts = (
            {p.id: p for p in await self.s.scalars(select(Post).where(Post.id.in_(post_ids)))}
            if post_ids
            else {}
        )
        communities = await self._communities({p.community_id for p in posts.values()})

        def usable(pid: uuid.UUID | None) -> Post | None:
            post = posts.get(pid) if pid else None
            return post if post is not None and post.status == "visible" else None

        answers, replies = Counted(), Counted()
        accepted: list[AcceptedItem] = []
        for kind, payload, at in notes:  # newest first
            post = usable(_post_id(payload))
            if post is None:
                continue
            if kind == KIND_ACCEPTED:
                comment_id = _uuid(payload.get("comment_id"))
                accepted.append(AcceptedItem(post, communities[post.community_id], comment_id, at))
                continue
            counted = answers if kind == KIND_COMMENT else replies
            counted.count += 1
            line = next((x for x in counted.posts if x.post.id == post.id), None)
            if line is not None:
                line.count += 1
            elif len(counted.posts) < cap:
                counted.posts.append(PostCount(post, communities[post.community_id], 1, at))

        new_in, new_posts, unanswered = await self._new_in_my_communities(user)
        return ForYou(
            answers_to_my_posts=answers,
            replies_to_my_comments=replies,
            accepted=accepted[:cap],
            accepted_count=len(accepted),
            new_posts=new_posts,
            unanswered_questions=unanswered,
            new_in_my_communities=new_in,
            animated=await self._animated(user),
        )

    async def _communities(self, ids: set[uuid.UUID]) -> dict[uuid.UUID, Community]:
        if not ids:
            return {}
        return {
            c.id: c for c in await self.s.scalars(select(Community).where(Community.id.in_(ids)))
        }

    async def _new_in_my_communities(self, user: User) -> tuple[list[CommunityNew], int, int]:
        followed = list(
            await self.s.scalars(
                select(Community)
                .join(CommunityFollow, CommunityFollow.community_id == Community.id)
                .where(CommunityFollow.user_id == user.id, Community.archived_at.is_(None))
                .order_by(Community.name)
            )
        )
        if not followed:
            return [], 0, 0
        ids = [c.id for c in followed]
        fresh = dict(
            (
                await self.s.execute(
                    select(Post.community_id, func.count())
                    .join(
                        CommunityFollow,
                        and_(
                            CommunityFollow.community_id == Post.community_id,
                            CommunityFollow.user_id == user.id,
                        ),
                    )
                    .where(
                        Post.community_id.in_(ids),
                        Post.status == "visible",
                        Post.author_user_id != user.id,
                        not_hidden(Post.author_user_id, user),  # ACC-7
                        Post.created_at
                        > func.coalesce(CommunityFollow.last_visit_at, CommunityFollow.created_at),
                    )
                    .group_by(Post.community_id)
                )
            ).all()
        )
        kinds = [str(k) for k in await get_setting(self.s, "community_answerable_kinds")]
        open_questions = dict(
            (
                await self.s.execute(
                    select(Post.community_id, func.count())
                    .where(
                        Post.community_id.in_(ids),
                        Post.status == "visible",
                        Post.kind.in_(kinds),
                        Post.author_user_id != user.id,
                        not_hidden(Post.author_user_id, user),  # ACC-7
                        ~has_visible_comment(),
                    )
                    .group_by(Post.community_id)
                )
            ).all()
        )
        lines = [
            CommunityNew(c, fresh.get(c.id, 0), open_questions.get(c.id, 0))
            for c in followed
            if fresh.get(c.id, 0) or open_questions.get(c.id, 0)
        ]
        lines.sort(key=lambda x: (-x.posts, -x.unanswered, x.community.name))
        return lines, sum(fresh.values()), sum(open_questions.values())

    async def _animated(self, user: User) -> list[Animated]:
        mine = list(
            await self.s.scalars(
                select(Community)
                .join(CommunityAnimateur, CommunityAnimateur.community_id == Community.id)
                .where(
                    CommunityAnimateur.user_id == user.id,
                    CommunityAnimateur.removed_at.is_(None),
                    Community.archived_at.is_(None),
                )
                .order_by(Community.name)
            )
        )
        if not mine:
            return []
        ids = [c.id for c in mine]
        open_reports: dict[uuid.UUID, int] = {}
        # Reports of members and of the AI (an animateur's own hide is not "to look at").
        for model, target_type, join_post in (
            (Post, "post", Post.id),
            (Comment, "comment", Comment.id),
        ):
            stmt = (
                select(Post.community_id, func.count(func.distinct(ContentReport.target_id)))
                .select_from(ContentReport)
                .join(model, join_post == ContentReport.target_id)
            )
            if model is Comment:
                stmt = stmt.join(Post, Post.id == Comment.post_id)
            rows = await self.s.execute(
                stmt.where(
                    ContentReport.target_type == target_type,
                    ContentReport.status == "open",
                    ContentReport.source.in_(("user", "ai")),
                    Post.community_id.in_(ids),
                ).group_by(Post.community_id)
            )
            for cid, n in rows:
                open_reports[cid] = open_reports.get(cid, 0) + n
        return [Animated(c, open_reports.get(c.id, 0)) for c in mine]


def _uuid(value: object) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None
