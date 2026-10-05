"""Animateurs (COM-2): members the team names to animate one community.

- An admin names an animateur by nickname and can take the role back; history is kept
  (`removed_at`, `removed_by`). At most `community_animateurs_max` per community.
- An animateur of a community may, in that community only:
  * pin / unpin a post (at most `community_pins_per_community` visible pinned posts; pinned posts
    come first in that community's feed) and a reply (a top-level comment, one per post);
  * hide a post or a reply until a moderator decides: the content becomes `hidden` (like an
    auto-hide by reports: removed_by null) and an open report with source "animateur" goes to the
    moderators' queue. The moderator restores, dismisses or removes it, with a written reason,
    through the existing decision. The animateur can take their own hide back while no moderator
    has decided.
- Nothing here touches trust tiers, store facts or ratings. Every action is audited; the author of
  hidden content is told (`content.hidden`, auto true, by "animateur").

Inbox kinds written here (payloads: ids and codes only):
  community.animateur_named    an admin named you animateur of a community (community_id, slug)
  community.animateur_removed  an admin took the role back (community_id, slug)
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from redis.asyncio import Redis
from sqlalchemy import and_, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.errors import NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.community import (
    Comment,
    Community,
    CommunityAnimateur,
    ContentReport,
    ContentReportReason,
    Post,
)
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.community.comments import apply_comment_status
from app.services.community.moderation import ContentModerationService
from app.services.community.posts import apply_post_status
from app.services.inbox import notify_user
from app.services.settings import get_setting

ANIMATEUR_HIDDEN_REASON = "Hidden by the community's animateur, waiting for a moderator."
UNDONE_NOTE = "undone_by_animateur"
_NOTE_MIN = 5  # like a member's report: "other" needs a few words
_NOTE_MAX = 1000
SOURCE = "animateur"


@dataclass
class AnimateurRow:
    """One line of the admin's roster: a current or former animateur."""

    entry: CommunityAnimateur
    nickname: str | None


@dataclass
class HiddenLine:
    """A post hidden until a moderator decides: no text, no author, only the facts."""

    post_id: uuid.UUID
    community: Community
    created_at: datetime  # when the post was written
    hidden_at: datetime | None
    hidden_by: str  # reports | animateur
    can_restore: bool  # the viewer is the animateur who hid it (and no moderator decided yet)


def _target_ref(target_type: str, target: Post | Comment) -> dict[str, str]:
    post_id = target.id if isinstance(target, Post) else target.post_id
    return {"target_type": target_type, "target_id": str(target.id), "post_id": str(post_id)}


class AnimateurService:
    def __init__(self, session: AsyncSession, redis: Redis | None = None):
        self.s = session
        self.redis = redis

    # ---------- the roster (admin) ----------

    async def _community(self, community_id: uuid.UUID, *, lock: bool = False) -> Community:
        community = await self.s.get(
            Community, community_id, with_for_update=True if lock else None, populate_existing=lock
        )
        if community is None:
            raise NotFoundError("community not found", code="community_not_found")
        return community

    async def roster(self, community_id: uuid.UUID) -> list[AnimateurRow]:
        """Every animateur the community had, current ones first, then the history."""
        await self._community(community_id)
        rows = await self.s.execute(
            select(CommunityAnimateur, User.nickname)
            .join(User, User.id == CommunityAnimateur.user_id)
            .where(CommunityAnimateur.community_id == community_id)
            .order_by(
                CommunityAnimateur.removed_at.is_not(None),
                CommunityAnimateur.created_at,
                CommunityAnimateur.id,
            )
        )
        return [AnimateurRow(entry, nickname) for entry, nickname in rows]

    async def name(self, admin: User, community_id: uuid.UUID, nickname: str) -> AnimateurRow:
        community = await self._community(community_id, lock=True)
        if community.archived_at is not None:
            raise ConflictError("this community is archived", code="community_archived")
        # The same cleaning as sign-up (nicknames.normalize_nickname; not imported: that module
        # reads the presenter, which reads this package).
        nick = nickname.strip().lstrip("@").lower()
        user = await self.s.scalar(select(User).where(User.nickname == nick))
        if user is None:
            raise NotFoundError("no member with this nickname", code="user_not_found")
        if user.status != "active":
            raise ConflictError("this account is not active", code="user_not_active")
        live = list(
            await self.s.scalars(
                select(CommunityAnimateur.user_id).where(
                    CommunityAnimateur.community_id == community.id,
                    CommunityAnimateur.removed_at.is_(None),
                )
            )
        )
        if user.id in live:
            raise ConflictError("already an animateur of this community", code="already_animateur")
        most = int(await get_setting(self.s, "community_animateurs_max"))
        if len(live) >= most:
            error = ConflictError(
                f"a community has at most {most} animateurs", code="animateurs_full"
            )
            error.extra = {"limit": most}  # type: ignore[attr-defined]
            raise error
        entry = CommunityAnimateur(community_id=community.id, user_id=user.id, named_by=admin.id)
        self.s.add(entry)
        await self.s.flush()
        audit(
            self.s,
            admin.id,
            "community.animateur_named",
            "community",
            community.id,
            {"user_id": str(user.id), "nickname": user.nickname},
        )
        await notify_user(
            self.s,
            user.id,
            "community.animateur_named",
            {"community_id": str(community.id), "slug": community.slug},
        )
        return AnimateurRow(entry, user.nickname)

    async def remove(self, admin: User, community_id: uuid.UUID, user_id: uuid.UUID) -> None:
        community = await self._community(community_id, lock=True)
        entry = await self.s.scalar(
            select(CommunityAnimateur)
            .where(
                CommunityAnimateur.community_id == community.id,
                CommunityAnimateur.user_id == user_id,
                CommunityAnimateur.removed_at.is_(None),
            )
            .with_for_update()
        )
        if entry is None:
            raise NotFoundError("not an animateur of this community", code="animateur_not_found")
        entry.removed_at, entry.removed_by = datetime.now(UTC), admin.id
        audit(
            self.s,
            admin.id,
            "community.animateur_removed",
            "community",
            community.id,
            {"user_id": str(user_id)},
        )
        await notify_user(
            self.s,
            user_id,
            "community.animateur_removed",
            {"community_id": str(community.id), "slug": community.slug},
        )
        await self.s.flush()

    async def is_animateur(self, user: User, community_id: uuid.UUID) -> bool:
        found = await self.s.scalar(
            select(CommunityAnimateur.id).where(
                CommunityAnimateur.community_id == community_id,
                CommunityAnimateur.user_id == user.id,
                CommunityAnimateur.removed_at.is_(None),
            )
        )
        return found is not None

    async def _require(self, user: User, community_id: uuid.UUID) -> None:
        if not await self.is_animateur(user, community_id):
            raise ForbiddenError(
                "only an animateur of this community can do this", code="not_animateur"
            )

    async def _open_community(self, community_id: uuid.UUID, *, lock: bool = False) -> Community:
        community = await self._community(community_id, lock=lock)
        if community.archived_at is not None:
            raise ConflictError("this community is archived (read only)", code="community_archived")
        return community

    # ---------- pins ----------

    async def _post(self, post_id: uuid.UUID) -> Post:
        post = await self.s.get(Post, post_id, with_for_update=True, populate_existing=True)
        if post is None or post.status == "removed":
            raise NotFoundError("post not found", code="post_not_found")
        return post

    async def _comment(self, comment_id: uuid.UUID) -> tuple[Comment, Post]:
        comment = await self.s.get(
            Comment, comment_id, with_for_update=True, populate_existing=True
        )
        if comment is None or comment.status == "removed":
            raise NotFoundError("comment not found", code="comment_not_found")
        post = await self.s.get_one(Post, comment.post_id)
        if post.status == "removed":
            raise NotFoundError("comment not found", code="comment_not_found")
        return comment, post

    async def pin_post(self, user: User, post_id: uuid.UUID) -> Post:
        post = await self._post(post_id)
        # The community row serializes pins: two animateurs can't both take the last place.
        await self._open_community(post.community_id, lock=True)
        await self._require(user, post.community_id)
        if post.status != "visible":
            raise ConflictError("only a visible post can be pinned", code="not_visible")
        if post.pinned_at is not None:
            return post
        most = int(await get_setting(self.s, "community_pins_per_community"))
        pinned = await self.s.scalar(
            select(func.count())
            .select_from(Post)
            .where(
                Post.community_id == post.community_id,
                Post.status == "visible",
                Post.pinned_at.is_not(None),
            )
        )
        if (pinned or 0) >= most:
            error = ConflictError(
                f"at most {most} posts can be pinned in a community: unpin one first",
                code="pin_limit",
            )
            error.extra = {"limit": most}  # type: ignore[attr-defined]
            raise error
        post.pinned_at, post.pinned_by = datetime.now(UTC), user.id
        audit(
            self.s,
            user.id,
            "post.pinned",
            "post",
            post.id,
            {"community_id": str(post.community_id)},
        )
        await self.s.flush()
        return post

    async def unpin_post(self, user: User, post_id: uuid.UUID) -> Post:
        post = await self._post(post_id)
        await self._open_community(post.community_id)
        await self._require(user, post.community_id)
        if post.pinned_at is not None:
            post.pinned_at, post.pinned_by = None, None
            audit(
                self.s,
                user.id,
                "post.unpinned",
                "post",
                post.id,
                {"community_id": str(post.community_id)},
            )
            await self.s.flush()
        return post

    async def pin_comment(self, user: User, comment_id: uuid.UUID) -> Comment:
        comment, post = await self._comment(comment_id)
        await self._open_community(post.community_id, lock=True)
        await self._require(user, post.community_id)
        if post.status != "visible" or comment.status != "visible":
            raise ConflictError("only a visible reply can be pinned", code="not_visible")
        if comment.parent_id is not None:
            raise ValidationFailedError(
                "only a reply directly under the post can be pinned", code="not_top_level"
            )
        if comment.pinned_at is not None:
            return comment
        # One per post: the new pin takes the place of the old one.
        await self.s.execute(
            update(Comment)
            .where(
                Comment.post_id == post.id,
                Comment.pinned_at.is_not(None),
                Comment.id != comment.id,
            )
            .values(pinned_at=None, pinned_by=None)
            .execution_options(synchronize_session=False)
        )
        comment.pinned_at, comment.pinned_by = datetime.now(UTC), user.id
        audit(
            self.s,
            user.id,
            "comment.pinned",
            "comment",
            comment.id,
            {"community_id": str(post.community_id), "post_id": str(post.id)},
        )
        await self.s.flush()
        return comment

    async def unpin_comment(self, user: User, comment_id: uuid.UUID) -> Comment:
        comment, post = await self._comment(comment_id)
        await self._open_community(post.community_id)
        await self._require(user, post.community_id)
        if comment.pinned_at is not None:
            comment.pinned_at, comment.pinned_by = None, None
            audit(
                self.s,
                user.id,
                "comment.unpinned",
                "comment",
                comment.id,
                {"community_id": str(post.community_id), "post_id": str(post.id)},
            )
            await self.s.flush()
        return comment

    # ---------- hide until a moderator decides ----------

    async def _target(self, target_type: str, target_id: uuid.UUID) -> tuple[Post | Comment, Post]:
        if target_type == "post":
            post = await self._post(target_id)
            return post, post
        return await self._comment(target_id)

    async def _reason(self, reason_code: str, note: str | None) -> str | None:
        reason = await self.s.get(ContentReportReason, reason_code)
        if reason is None or not reason.active:
            raise ValidationFailedError("unknown report reason", code="invalid_reason")
        note = (note or "").strip() or None
        if note is not None and len(note) > _NOTE_MAX:
            raise ValidationFailedError(
                f"the note is too long (max {_NOTE_MAX} characters)", code="note_too_long"
            )
        if reason_code == "other" and (note is None or len(note) < _NOTE_MIN):
            raise ValidationFailedError(
                "tell the moderators what is wrong (a few words)", code="note_required"
            )
        return note

    async def hide(
        self,
        user: User,
        target_type: str,
        target_id: uuid.UUID,
        reason_code: str,
        note: str | None = None,
    ) -> Post | Comment:
        """Hides a post or reply until a moderator decides (status hidden, removed_by null) and
        files an open report with source "animateur" in the moderators' queue."""
        target, post = await self._target(target_type, target_id)
        await self._open_community(post.community_id)
        await self._require(user, post.community_id)
        if target.author_user_id == user.id:
            raise ForbiddenError("you can't hide your own content", code="own_content")
        if target.status != "visible" or (target_type == "comment" and post.status != "visible"):
            raise ConflictError("this content is not visible", code="not_visible")
        note = await self._reason(reason_code, note)
        if self.redis is not None:
            limit = int(await get_setting(self.s, "community_animateur_hides_per_day"))
            await hit(self.redis, f"community:animateur_hides:{user.id}", limit, 86_400)

        if target_type == "post":
            assert isinstance(target, Post)
            target.pinned_at, target.pinned_by = None, None  # a hidden post is no longer on top
            await apply_post_status(
                self.s, target, "hidden", actor_id=None, reason=ANIMATEUR_HIDDEN_REASON
            )
        else:
            assert isinstance(target, Comment)
            target.pinned_at, target.pinned_by = None, None
            await apply_comment_status(
                self.s, target, "hidden", actor_id=None, reason=ANIMATEUR_HIDDEN_REASON
            )

        # One report per member and target: after a taken-back hide the same line is opened again
        # (the audit log keeps every step).
        report = await self.s.scalar(
            select(ContentReport).where(
                ContentReport.reporter_user_id == user.id,
                ContentReport.target_type == target_type,
                ContentReport.target_id == target.id,
            )
        )
        if report is None:
            report = ContentReport(
                reporter_user_id=user.id, target_type=target_type, target_id=target.id
            )
            self.s.add(report)
        report.reason_code, report.note, report.source = reason_code, note, SOURCE
        report.status = "open"
        report.decided_by = report.decided_at = report.decision_note = None
        await self.s.flush()

        ref = _target_ref(target_type, target)
        await notify_user(
            self.s,
            target.author_user_id,
            "content.hidden",
            {**ref, "reason_code": reason_code, "auto": True, "by": SOURCE},
        )
        audit(
            self.s,
            user.id,
            "content.animateur_hidden",
            target_type,
            target.id,
            {"community_id": str(post.community_id), "reason_code": reason_code},
        )
        await self.s.flush()
        return target

    async def undo_hide(self, user: User, target_type: str, target_id: uuid.UUID) -> Post | Comment:
        """The animateur takes their own hide back, while no moderator has decided."""
        target, post = await self._target(target_type, target_id)
        await self._open_community(post.community_id)
        await self._require(user, post.community_id)
        report = await self.s.scalar(
            select(ContentReport)
            .where(
                ContentReport.reporter_user_id == user.id,
                ContentReport.target_type == target_type,
                ContentReport.target_id == target.id,
                ContentReport.source == SOURCE,
                ContentReport.status == "open",
            )
            .with_for_update()
        )
        if report is None or target.status != "hidden" or target.removed_by is not None:
            raise ConflictError(
                "you did not hide this, or a moderator has decided on it",
                code="not_hidden_by_you",
            )
        if target_type == "post":
            assert isinstance(target, Post)
            await apply_post_status(self.s, target, "visible", actor_id=None)
        else:
            assert isinstance(target, Comment)
            await apply_comment_status(self.s, target, "visible", actor_id=None)
        report.status, report.decided_by = "dismissed", user.id
        report.decided_at, report.decision_note = datetime.now(UTC), UNDONE_NOTE
        await notify_user(
            self.s, target.author_user_id, "content.restored", _target_ref(target_type, target)
        )
        audit(
            self.s,
            user.id,
            "content.animateur_restored",
            target_type,
            target.id,
            {"community_id": str(post.community_id)},
        )
        await self.s.flush()
        # Member reports that came in while it was hidden still count.
        await ContentModerationService(self.s).hide_if_reports_pile_up(target_type, target)
        return target


# ---------- the "waiting for a moderator" lines of the feed ----------


async def hidden_lines(
    session: AsyncSession, community: Community | None, viewer: User | None
) -> list[HiddenLine]:
    """Posts hidden until a moderator decides (by member reports or by an animateur): one line
    each in the feed, of one community or of the live ones. No text, no author. Newest hidden
    first."""
    limit = int(await get_setting(session, "community_hidden_lines_max"))
    mark = aliased(ContentReport)
    rows = await session.execute(
        select(Post, mark.reporter_user_id, Community)
        .join(Community, Community.id == Post.community_id)
        .outerjoin(
            mark,
            and_(
                mark.target_type == "post",
                mark.target_id == Post.id,
                mark.source == SOURCE,
                mark.status == "open",
            ),
        )
        .where(Post.status == "hidden", Post.removed_by.is_(None))
        .where(
            Post.community_id == community.id
            if community is not None
            else Community.archived_at.is_(None)
        )
        .order_by(Post.removed_at.desc().nulls_last(), Post.id.desc())
        .limit(limit)
    )
    viewer_id = viewer.id if viewer is not None else None
    return [
        HiddenLine(
            post_id=post.id,
            community=owner,
            created_at=post.created_at,
            hidden_at=post.removed_at,
            hidden_by="animateur" if animateur_id is not None else "reports",
            can_restore=animateur_id is not None and animateur_id == viewer_id,
        )
        for post, animateur_id, owner in rows
    ]
