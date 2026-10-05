"""The week of a community (COM-5): numbers, "new since your last visit", my communities' pulse.

- `week`: the last 7 Tunis days of one community: posts, replies (visible comments), new members,
  per day, and how its questions went. For a member of it: what is new since their last visit.
- `visit`: a member opens the community: their `last_visit_at` moves to now.
- `my_stats`: for the communities a member follows, in four queries whatever their number: new
  posts since the last visit, questions still without an answer, the week's posts per day.

"Since the last visit" starts at the member's last visit, or at the day they joined when they never
opened it. Their own posts and replies never count as new. Counts are of visible content only;
nothing here ranks or lists a person.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import Date, and_, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TIMEZONE, TUNIS, tunis_today
from app.models.community import Comment, Community, CommunityFollow, Post
from app.models.users import User
from app.services.community.feed import has_visible_comment
from app.services.settings import get_setting

WEEK_DAYS = 7


def week_start(days: int = WEEK_DAYS) -> tuple[date, datetime]:
    """The first of the last `days` Tunis days (today included) and the instant it starts."""
    first = tunis_today() - timedelta(days=days - 1)
    return first, datetime.combine(first, time.min, tzinfo=TUNIS)


def tunis_day(column):
    """SQL: the Tunis calendar day of a timestamp."""
    return cast(func.timezone(TIMEZONE, column), Date)


@dataclass
class DayCount:
    date: date
    posts: int = 0
    replies: int = 0


@dataclass
class Counts:
    posts: int = 0
    replies: int = 0


@dataclass
class QuestionCounts:
    posted: int  # questions written this week
    answered: int  # of those, with at least one visible reply
    open: int  # every question without a visible reply now, whatever its age


@dataclass
class Week:
    posts: int
    replies: int
    new_members: int
    days: list[DayCount]
    questions: QuestionCounts
    since_last_visit: Counts | None  # null: signed out or not a member


@dataclass
class Visit:
    following: bool
    last_visit_at: datetime | None
    new_since: datetime | None  # what was written after this was new to the member


@dataclass
class MyStats:
    new_since_visit: int = 0  # new posts since the last visit
    unanswered: int = 0  # questions without a visible reply
    last_visit_at: datetime | None = None
    pulse: list[DayCount] = field(default_factory=list)  # posts per day, oldest first


class WeekService:
    def __init__(self, session: AsyncSession):
        self.s = session

    # ---------- one community ----------

    async def week(self, community: Community, viewer: User | None) -> Week:
        first, start = week_start()
        posts_day = tunis_day(Post.created_at)
        posts = dict(
            (
                await self.s.execute(
                    select(posts_day, func.count())
                    .where(
                        Post.community_id == community.id,
                        Post.status == "visible",
                        Post.created_at >= start,
                    )
                    .group_by(posts_day)
                )
            ).all()
        )
        replies_day = tunis_day(Comment.created_at)
        replies = dict(
            (
                await self.s.execute(
                    select(replies_day, func.count())
                    .select_from(Comment)
                    .join(Post, Post.id == Comment.post_id)
                    .where(
                        Post.community_id == community.id,
                        Post.status == "visible",
                        Comment.status == "visible",
                        Comment.created_at >= start,
                    )
                    .group_by(replies_day)
                )
            ).all()
        )
        members = await self.s.scalar(
            select(func.count())
            .select_from(CommunityFollow)
            .where(
                CommunityFollow.community_id == community.id, CommunityFollow.created_at >= start
            )
        )
        days = [
            DayCount(d, posts.get(d, 0), replies.get(d, 0))
            for d in (first + timedelta(days=i) for i in range(WEEK_DAYS))
        ]
        return Week(
            posts=sum(d.posts for d in days),
            replies=sum(d.replies for d in days),
            new_members=int(members or 0),
            days=days,
            questions=await self._questions(community.id, start),
            since_last_visit=await self._since(community.id, viewer),
        )

    async def _questions(self, community_id: uuid.UUID, start: datetime) -> QuestionCounts:
        kinds = [str(k) for k in await get_setting(self.s, "community_answerable_kinds")]
        answered = has_visible_comment()
        posted, done, open_ = (
            await self.s.execute(
                select(
                    func.count().filter(Post.created_at >= start),
                    func.count().filter(and_(Post.created_at >= start, answered)),
                    func.count().filter(~answered),
                ).where(
                    Post.community_id == community_id,
                    Post.status == "visible",
                    Post.kind.in_(kinds),
                )
            )
        ).one()
        return QuestionCounts(posted=posted, answered=done, open=open_)

    async def _since(self, community_id: uuid.UUID, viewer: User | None) -> Counts | None:
        if viewer is None:
            return None
        follow = (
            await self.s.execute(
                select(CommunityFollow.last_visit_at, CommunityFollow.created_at).where(
                    CommunityFollow.user_id == viewer.id,
                    CommunityFollow.community_id == community_id,
                )
            )
        ).one_or_none()
        if follow is None:
            return None
        since = follow.last_visit_at or follow.created_at
        posts = await self.s.scalar(
            select(func.count())
            .select_from(Post)
            .where(
                Post.community_id == community_id,
                Post.status == "visible",
                Post.created_at > since,
                Post.author_user_id != viewer.id,
            )
        )
        replies = await self.s.scalar(
            select(func.count())
            .select_from(Comment)
            .join(Post, Post.id == Comment.post_id)
            .where(
                Post.community_id == community_id,
                Post.status == "visible",
                Comment.status == "visible",
                Comment.created_at > since,
                Comment.author_user_id != viewer.id,
            )
        )
        return Counts(posts=int(posts or 0), replies=int(replies or 0))

    async def visit(self, user: User, community: Community) -> Visit:
        """The member opens the community. Not a member: nothing is kept."""
        follow = await self.s.scalar(
            select(CommunityFollow)
            .where(CommunityFollow.user_id == user.id, CommunityFollow.community_id == community.id)
            .with_for_update()
        )
        if follow is None:
            return Visit(following=False, last_visit_at=None, new_since=None)
        new_since = follow.last_visit_at or follow.created_at
        follow.last_visit_at = datetime.now(UTC)
        await self.s.flush()
        return Visit(following=True, last_visit_at=follow.last_visit_at, new_since=new_since)

    # ---------- my communities ----------

    async def my_stats(self, user: User, communities: list[Community]) -> dict[uuid.UUID, MyStats]:
        ids = [c.id for c in communities]
        stats = {cid: MyStats() for cid in ids}
        if not ids:
            return stats
        first, start = week_start()
        days = [first + timedelta(days=i) for i in range(WEEK_DAYS)]
        for cid in ids:
            stats[cid].pulse = [DayCount(d) for d in days]

        follows = await self.s.execute(
            select(CommunityFollow.community_id, CommunityFollow.last_visit_at).where(
                CommunityFollow.user_id == user.id, CommunityFollow.community_id.in_(ids)
            )
        )
        for cid, last_visit in follows:
            stats[cid].last_visit_at = last_visit

        fresh = await self.s.execute(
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
                Post.created_at
                > func.coalesce(CommunityFollow.last_visit_at, CommunityFollow.created_at),
            )
            .group_by(Post.community_id)
        )
        for cid, n in fresh:
            stats[cid].new_since_visit = n

        kinds = [str(k) for k in await get_setting(self.s, "community_answerable_kinds")]
        open_questions = await self.s.execute(
            select(Post.community_id, func.count())
            .where(
                Post.community_id.in_(ids),
                Post.status == "visible",
                Post.kind.in_(kinds),
                ~has_visible_comment(),
            )
            .group_by(Post.community_id)
        )
        for cid, n in open_questions:
            stats[cid].unanswered = n

        per_day = tunis_day(Post.created_at)
        pulse = await self.s.execute(
            select(Post.community_id, per_day, func.count())
            .where(Post.community_id.in_(ids), Post.status == "visible", Post.created_at >= start)
            .group_by(Post.community_id, per_day)
        )
        for cid, day, n in pulse:
            for entry in stats[cid].pulse:
                if entry.date == day:
                    entry.posts = n
        return stats
