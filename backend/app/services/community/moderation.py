"""Community safety: content reports and the moderators' content queue.

- Members report a post or comment (one report per member and target, never their own
  content). When `community_reports_to_hide` different accounts (each at least
  `community_report_min_account_days` old, not the author) have open reports on it, the
  content is hidden until a moderator decides (auto-hidden: status hidden, removed_by
  null). The AI files reports too (source "ai", report_from_ai): they never hide anything.
- An animateur (animateurs.py) hides content the same way, until a moderator decides: status
  hidden, removed_by null, and an open report with source "animateur". Dismiss and restore
  bring it back, remove / hide are the moderator's own decisions.
- Moderators work a queue of reported content (one item per target, oldest first) and
  decide: remove | hide | restore | dismiss. Every decision closes the open reports,
  is audited, notifies the author (codes only) and the reporters.
- Conflict of interest: nobody decides on their own content.

- The Marché (CAT-8): a product's comment (`pcomment`) is reported and auto-hidden the same way;
  a product (`product`) is reported too, but reports never hide it: a moderator decides (the
  staff queue of those is catalogue/market_moderation.py).

Reports and removals never touch trust tiers, store facts or ratings.
"""

import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from redis.asyncio import Redis
from sqlalchemy import func, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.community import (
    Comment,
    Community,
    ContentReport,
    ContentReportReason,
    Media,
    Post,
)
from app.models.identity import Profile
from app.models.system import AuditLog
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.community.comments import apply_comment_status
from app.services.community.posts import apply_post_status
from app.services.community.present import paginate
from app.services.inbox import notify_user
from app.services.permissions import is_staff
from app.services.settings import get_setting

TargetType = Literal["post", "comment"]
ReportTargetType = Literal["post", "comment", "pcomment", "product"]
DecisionAction = Literal["remove", "hide", "restore", "dismiss"]
QueueStatus = Literal["open", "actioned", "dismissed"]
TARGET_TYPES = ("post", "comment")
REPORT_TARGET_TYPES = ("post", "comment", "pcomment", "product")  # what a member can report
AUTO_HIDDEN_REASON = "Hidden after several reports, waiting for a moderator."
_NOTE_MIN = 5  # written reason for remove / hide ("other" reports need a note too)

# Inbox kinds written here (payloads: ids and codes only):
#   content.removed          your post/comment was removed (target_type, target_id, post_id,
#                            reason_code)
#   content.hidden           your post/comment was hidden (same + auto: true when hidden
#                            by reports, waiting for a moderator)
#   content.restored         your post/comment is visible again
#   content.report_decided   a report you filed was decided (outcome actioned|dismissed)


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


@dataclass
class ReportResult:
    report: ContentReport
    content_hidden: bool  # the content is hidden now (this report reached the threshold)


@dataclass
class ReasonCount:
    code: str
    label: str
    count: int


@dataclass
class QueueItem:
    """One reported post or comment with everything a moderator needs to decide."""

    target_type: str
    target: Post | Comment
    post: Post  # the post itself, or the post a comment belongs to
    community: Community
    author: User | None
    store: Profile | None  # posted as a store
    reports: list[ContentReport]  # the reports shown (queue status), oldest first
    reasons: list[ReasonCount]
    media: list[Media] = field(default_factory=list)
    author_recent_removals: int = 0  # removed by moderators within the removal window
    can_decide: bool = True
    cannot_decide_reason: str | None = None  # own_content
    # The author deleted it, even if a moderator's removal took it over since: never restored.
    author_deleted: bool = False

    @property
    def removed_by(self) -> Literal["author", "moderator"] | None:
        """author | moderator, for removed content (the author: a delete, or the account's
        deletion); None when it is not removed."""
        if self.target.status != "removed":
            return None
        return "author" if self.target.removed_by == self.target.author_user_id else "moderator"

    @property
    def auto_hidden(self) -> bool:
        """Hidden and waiting for a moderator (by member reports or by an animateur)."""
        return self.target.status == "hidden" and self.target.removed_by is None

    @property
    def hidden_by(self) -> str | None:
        """reports | animateur | moderator, for hidden content; None when it is not hidden."""
        if self.target.status != "hidden":
            return None
        if self.target.removed_by is not None:
            return "moderator"
        animateur = any(r.source == "animateur" and r.status == "open" for r in self.reports)
        return "animateur" if animateur else "reports"

    @property
    def user_report_count(self) -> int:
        return sum(1 for r in self.reports if r.source == "user")

    @property
    def first_reported_at(self) -> datetime | None:
        return min((r.created_at for r in self.reports), default=None)

    @property
    def last_reported_at(self) -> datetime | None:
        return max((r.created_at for r in self.reports), default=None)

    @property
    def decided_at(self) -> datetime | None:
        return max((r.decided_at for r in self.reports if r.decided_at), default=None)


@dataclass
class DecisionResult:
    target_type: str
    target: Post | Comment
    action: str
    previous_status: str
    reports_closed: int
    reason_code: str | None


@dataclass
class QueueStats:
    open_items: int
    open_user_items: int
    open_ai_items: int
    auto_hidden: int


async def load_target(
    session: AsyncSession,
    target_type: str,
    target_id: uuid.UUID,
    *,
    lock: bool = False,
    reportable: bool = False,
) -> Post | Comment:
    """A post or a comment (what the staff queue decides on); with `reportable`, also what a member
    can report: a product's comment (`pcomment`) or a product (`product`) of the Marché."""
    models: dict[str, Any] = {"post": Post, "comment": Comment}
    if reportable:
        from app.models.catalogue import Product, ProductComment  # (a shared table: no cycle)

        models |= {"pcomment": ProductComment, "product": Product}
    model = models.get(target_type)
    if model is None:
        raise ValidationFailedError(
            "target_type must be post or comment" + (", pcomment or product" if reportable else ""),
            code="invalid_target",
        )
    row = await session.get(
        model, target_id, with_for_update=True if lock else None, populate_existing=lock
    )
    if row is None:
        raise NotFoundError(f"{target_type} not found")
    return row


async def reported_by(
    session: AsyncSession, user_id: uuid.UUID | None, target_type: str, ids: list[uuid.UUID]
) -> set[uuid.UUID]:
    """Targets among `ids` the user already reported (viewer flag "reported")."""
    if user_id is None or not ids:
        return set()
    return set(
        await session.scalars(
            select(ContentReport.target_id).where(
                ContentReport.reporter_user_id == user_id,
                ContentReport.target_type == target_type,
                ContentReport.target_id.in_(ids),
            )
        )
    )


async def report_from_ai(
    session: AsyncSession,
    target_type: str,
    target_id: uuid.UUID,
    reason_code: str,
    note: str | None = None,
) -> ContentReport | None:
    """An AI flag as a report in the moderators' queue (source "ai"). Never hides the
    content. One open AI report per target and reason (None when it already exists).
    Unknown reason codes are filed as "other"."""
    reason = await session.get(ContentReportReason, reason_code)
    code = reason.code if reason is not None and reason.active else "other"
    exists = await session.scalar(
        select(ContentReport.id).where(
            ContentReport.target_type == target_type,
            ContentReport.target_id == target_id,
            ContentReport.source == "ai",
            ContentReport.reason_code == code,
            ContentReport.status == "open",
        )
    )
    if exists is not None:
        return None
    report = ContentReport(
        reporter_user_id=None,
        target_type=target_type,
        target_id=target_id,
        reason_code=code,
        note=(note or "")[:2000] or None,
        source="ai",
    )
    session.add(report)
    await session.flush()
    return report


def _post_id(target: Post | Comment) -> uuid.UUID:
    return target.id if isinstance(target, Post) else target.post_id


def _author_id(target: Any) -> uuid.UUID:
    """Who wrote it (a comment, a post) or whose it is (a product of a store's owner)."""
    return target.owner_user_id if hasattr(target, "owner_user_id") else target.author_user_id


class ContentModerationService:
    def __init__(self, session: AsyncSession, redis: Redis | None = None):
        self.s = session
        self.redis = redis

    # ---------- reasons ----------

    async def reasons(self) -> list[ContentReportReason]:
        return list(
            await self.s.scalars(
                select(ContentReportReason)
                .where(ContentReportReason.active)
                .order_by(ContentReportReason.code == "other", ContentReportReason.code)
            )
        )

    async def _reason(self, code: str) -> ContentReportReason:
        reason = await self.s.get(ContentReportReason, code)
        if reason is None or not reason.active:
            raise ValidationFailedError("unknown report reason", code="invalid_reason")
        return reason

    # ---------- members: report ----------

    async def report(
        self,
        user: User,
        target_type: str,
        target_id: uuid.UUID,
        reason_code: str,
        note: str | None = None,
    ) -> ReportResult:
        target = await load_target(self.s, target_type, target_id, lock=True, reportable=True)
        if target.status == "removed" or (
            target_type == "product" and target.status != "published"
        ):
            raise NotFoundError(f"{target_type} not found")
        if _author_id(target) == user.id:
            raise ForbiddenError("you can't report your own content", code="own_content")
        await self._reason(reason_code)
        note = (note or "").strip() or None
        if reason_code == "other" and (note is None or len(note) < _NOTE_MIN):
            raise ValidationFailedError(
                "tell the moderators what is wrong (a few words)", code="note_required"
            )
        already = await self.s.scalar(
            select(ContentReport.id).where(
                ContentReport.reporter_user_id == user.id,
                ContentReport.target_type == target_type,
                ContentReport.target_id == target_id,
            )
        )
        if already is not None:
            raise ConflictError("you already reported this", code="already_reported")
        if self.redis is not None and not is_staff(user):
            limit = int(await get_setting(self.s, "community_reports_per_user_per_day"))
            await hit(self.redis, f"community:reports:{user.id}", limit, 86_400)

        report = ContentReport(
            reporter_user_id=user.id,
            target_type=target_type,
            target_id=target_id,
            reason_code=reason_code,
            note=note,
            source="user",
        )
        self.s.add(report)
        await self.s.flush()
        hidden = await self._auto_hide(target_type, target)
        return ReportResult(report, hidden)

    async def hide_if_reports_pile_up(self, target_type: str, target: Post | Comment) -> bool:
        """Hides the content when enough member reports are already open on it (used when an
        animateur takes back a hide: reports that came in meanwhile still count)."""
        return await self._auto_hide(target_type, target)

    async def _auto_hide(self, target_type: str, target: Any) -> bool:
        if target.status != "visible" or target_type == "product":  # a product: a moderator decides
            return False
        needed = int(await get_setting(self.s, "community_reports_to_hide"))
        if needed <= 0:
            return False
        min_days = int(await get_setting(self.s, "community_report_min_account_days"))
        count = await self.s.scalar(
            select(func.count(func.distinct(ContentReport.reporter_user_id)))
            .join(User, User.id == ContentReport.reporter_user_id)
            .where(
                ContentReport.target_type == target_type,
                ContentReport.target_id == target.id,
                ContentReport.status == "open",
                ContentReport.source == "user",
                User.id != _author_id(target),
                User.created_at <= datetime.now(UTC) - timedelta(days=min_days),
            )
        )
        if (count or 0) < needed:
            return False
        await self._set_status(target_type, target, "hidden", None, AUTO_HIDDEN_REASON)
        audit(self.s, None, "content.auto_hidden", target_type, target.id, {"reports": count})
        await notify_user(
            self.s,
            _author_id(target),
            "content.hidden",
            {**self._ref(target_type, target), "reason_code": None, "auto": True},
        )
        await self.s.flush()
        return True

    # ---------- moderators: queue ----------

    async def stats(self) -> QueueStats:
        r = ContentReport
        rows = (
            await self.s.execute(
                select(r.target_type, r.target_id, func.array_agg(func.distinct(r.source)))
                .where(r.status == "open", r.target_type.in_(TARGET_TYPES))
                .group_by(r.target_type, r.target_id)
            )
        ).all()
        # Auto-hidden content always waits for a moderator (a decision un-hides it or
        # sets removed_by), so this is also "hidden and waiting".
        auto = 0
        for model in (Post, Comment):
            auto += (
                await self.s.scalar(
                    select(func.count())
                    .select_from(model)
                    .where(model.status == "hidden", model.removed_by.is_(None))
                )
                or 0
            )
        return QueueStats(
            open_items=len(rows),
            open_user_items=sum(1 for *_, sources in rows if "user" in sources),
            open_ai_items=sum(1 for *_, sources in rows if "ai" in sources),
            auto_hidden=auto,
        )

    async def queue(
        self,
        viewer: User,
        *,
        status: QueueStatus = "open",
        source: str | None = None,
        target_type: str | None = None,
        cursor: str | None = None,
        limit: int = 20,
    ) -> tuple[list[QueueItem], str | None]:
        """Reported content, one item per target. Open: oldest report first (FIFO).
        Actioned / dismissed (history): latest decision first."""
        self._staff(viewer)
        r = ContentReport
        where = [r.status == status, r.target_type.in_(TARGET_TYPES)]  # the Marché has its own
        if source:
            where.append(r.source == source)
        if target_type:
            where.append(r.target_type == target_type)
        groups = (
            select(
                r.target_type.label("target_type"),
                r.target_id.label("target_id"),
                func.min(r.created_at).label("first_at"),
                func.max(r.decided_at).label("decided_at"),
            )
            .where(*where)
            .group_by(r.target_type, r.target_id)
            .subquery()
        )
        if status == "open":
            order = [(groups.c.first_at, False), (groups.c.target_id, False)]
            key = lambda row: [row.first_at, row.target_id]  # noqa: E731
        else:
            order = [(groups.c.decided_at, True), (groups.c.target_id, True)]
            key = lambda row: [row.decided_at, row.target_id]  # noqa: E731
        rows, next_cursor = await paginate(
            self.s, select(groups), order, cursor=cursor, limit=limit, key=key, scalars=False
        )
        items = await self._items(
            viewer, [(row.target_type, row.target_id) for row in rows], report_status=status
        )
        return items, next_cursor

    async def item(self, viewer: User, target_type: str, target_id: uuid.UUID) -> QueueItem:
        """One target with ALL its reports (any status): the moderator's case view."""
        self._staff(viewer)
        await load_target(self.s, target_type, target_id)
        items = await self._items(viewer, [(target_type, target_id)], report_status=None)
        return items[0]

    async def _items(
        self,
        viewer: User,
        keys: list[tuple[str, uuid.UUID]],
        report_status: str | None,
    ) -> list[QueueItem]:
        """Batch-loads everything for these targets (a fixed number of queries)."""
        if not keys:
            return []
        post_target_ids = [tid for tt, tid in keys if tt == "post"]
        comment_ids = [tid for tt, tid in keys if tt == "comment"]
        comments = (
            {
                c.id: c
                for c in await self.s.scalars(select(Comment).where(Comment.id.in_(comment_ids)))
            }
            if comment_ids
            else {}
        )
        post_ids = set(post_target_ids) | {c.post_id for c in comments.values()}
        posts = (
            {p.id: p for p in await self.s.scalars(select(Post).where(Post.id.in_(post_ids)))}
            if post_ids
            else {}
        )
        communities = {
            c.id: c
            for c in await self.s.scalars(
                select(Community).where(Community.id.in_({p.community_id for p in posts.values()}))
            )
        }
        targets: dict[tuple[str, uuid.UUID], Post | Comment] = {}
        for tt, tid in keys:
            row = posts.get(tid) if tt == "post" else comments.get(tid)
            if row is not None:
                targets[(tt, tid)] = row

        author_ids = {t.author_user_id for t in targets.values()}
        users = {u.id: u for u in await self.s.scalars(select(User).where(User.id.in_(author_ids)))}
        store_ids = {t.store_profile_id for t in targets.values() if t.store_profile_id}
        stores = (
            {
                p.id: p
                for p in await self.s.scalars(select(Profile).where(Profile.id.in_(store_ids)))
            }
            if store_ids
            else {}
        )
        removals = await self._recent_removals(author_ids)
        # Removals a moderator took over from the author's own delete (the audit keeps that).
        taken = [
            str(t.id)
            for t in targets.values()
            if t.status == "removed" and t.removed_by not in (None, t.author_user_id)
        ]
        taken_over: set[str] = set()
        if taken:
            taken_over = set(
                await self.s.scalars(
                    select(AuditLog.target_id).where(
                        AuditLog.action == "content.remove",
                        AuditLog.target_type.in_(TARGET_TYPES),
                        AuditLog.target_id.in_(taken),
                        AuditLog.detail["author_deleted"].as_boolean().is_(True),
                    )
                )
            )

        rq = select(ContentReport).where(ContentReport.target_id.in_([tid for _, tid in targets]))
        if report_status:
            rq = rq.where(ContentReport.status == report_status)
        reports: dict[tuple[str, uuid.UUID], list[ContentReport]] = defaultdict(list)
        for rep in await self.s.scalars(rq.order_by(ContentReport.created_at)):
            reports[(rep.target_type, rep.target_id)].append(rep)
        labels = {
            reason.code: reason.label
            for reason in await self.s.scalars(select(ContentReportReason))
        }

        media: dict[tuple[str, uuid.UUID], list[Media]] = defaultdict(list)
        media_where = []
        if post_target_ids:
            media_where.append(Media.post_id.in_(post_target_ids))
        if comment_ids:
            media_where.append(Media.comment_id.in_(comment_ids))
        if media_where:
            for m in await self.s.scalars(
                select(Media)
                .where(or_(*media_where), Media.status == "ready")
                .order_by(Media.position, Media.created_at)
            ):
                if m.comment_id is not None:
                    media[("comment", m.comment_id)].append(m)
                elif m.post_id is not None:
                    media[("post", m.post_id)].append(m)

        items = []
        for key in keys:
            target = targets.get(key)
            if target is None:
                continue
            tt = key[0]
            post = target if isinstance(target, Post) else posts[target.post_id]
            reps = reports.get(key, [])
            counts = Counter(rep.reason_code for rep in reps)
            own = target.author_user_id == viewer.id
            items.append(
                QueueItem(
                    target_type=tt,
                    target=target,
                    post=post,
                    community=communities[post.community_id],
                    author=users.get(target.author_user_id),
                    store=stores.get(target.store_profile_id) if target.store_profile_id else None,
                    reports=reps,
                    reasons=[
                        ReasonCount(code, labels.get(code, code), n)
                        for code, n in counts.most_common()
                    ],
                    media=media.get(key, []),
                    author_recent_removals=removals.get(target.author_user_id, 0),
                    can_decide=not own,
                    cannot_decide_reason="own_content" if own else None,
                    author_deleted=target.status == "removed"
                    and (
                        target.removed_by == target.author_user_id or str(target.id) in taken_over
                    ),
                )
            )
        return items

    async def _recent_removals(self, author_ids: set[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not author_ids:
            return {}
        days = int(await get_setting(self.s, "community_removal_window_days"))
        since = datetime.now(UTC) - timedelta(days=days)

        def removed(model):
            return select(model.author_user_id.label("uid")).where(
                model.author_user_id.in_(author_ids),
                model.status == "removed",
                model.removed_by.is_not(None),
                model.removed_by != model.author_user_id,
                model.removed_at >= since,
            )

        both = union_all(removed(Post), removed(Comment)).subquery()
        rows = await self.s.execute(select(both.c.uid, func.count()).group_by(both.c.uid))
        return {uid: n for uid, n in rows}

    # ---------- moderators: decide ----------

    async def decide(
        self,
        moderator: User,
        target_type: str,
        target_id: uuid.UUID,
        action: DecisionAction,
        reason: str | None,
        reason_code: str | None = None,
    ) -> DecisionResult:
        self._staff(moderator)
        target = await load_target(self.s, target_type, target_id, lock=True)
        if target.author_user_id == moderator.id:
            raise ForbiddenError(
                "you can't decide on your own content: another moderator will", code="own_content"
            )
        reason = (reason or "").strip() or None
        if action in ("remove", "hide") and (reason is None or len(reason) < _NOTE_MIN):
            raise ValidationFailedError(
                "write the reason for this decision (the author is told)", code="reason_required"
            )
        open_reports = list(
            await self.s.scalars(
                select(ContentReport)
                .where(
                    ContentReport.target_type == target_type,
                    ContentReport.target_id == target_id,
                    ContentReport.status == "open",
                )
                .with_for_update()
            )
        )
        if reason_code is not None:
            await self._reason(reason_code)
        elif open_reports:
            reason_code = Counter(r.reason_code for r in open_reports).most_common(1)[0][0]

        previous = target.status
        by_author = previous == "removed" and target.removed_by == target.author_user_id
        ref = self._ref(target_type, target)
        outcome = "actioned"
        match action:
            case "remove":
                # The author's own delete doesn't escape a removal: the moderator takes it
                # over (who/why), so it is told and counts toward the posting pause.
                if previous != "removed" or by_author:
                    await self._set_status(target_type, target, "removed", moderator.id, reason)
                    await notify_user(
                        self.s,
                        target.author_user_id,
                        "content.removed",
                        {**ref, "reason_code": reason_code},
                    )
            case "hide":
                if previous == "removed":
                    raise ConflictError("this content is already removed", code="not_visible")
                await self._set_status(target_type, target, "hidden", moderator.id, reason)
                await notify_user(
                    self.s,
                    target.author_user_id,
                    "content.hidden",
                    {**ref, "reason_code": reason_code, "auto": False},
                )
            case "restore":
                if previous == "visible" or by_author or await self._author_deleted(ref):
                    raise ConflictError(
                        "only hidden content or content removed by a moderator can be restored",
                        code="not_restorable",
                    )
                await self._set_status(target_type, target, "visible", None, None)
                await notify_user(self.s, target.author_user_id, "content.restored", ref)
                outcome = "dismissed"
            case "dismiss":
                if not open_reports:
                    raise ConflictError("no open reports on this content", code="no_open_reports")
                if previous == "hidden" and target.removed_by is None:  # auto-hidden
                    await self._set_status(target_type, target, "visible", None, None)
                    await notify_user(self.s, target.author_user_id, "content.restored", ref)
                outcome = "dismissed"
            case _:
                raise ValidationFailedError("unknown action", code="invalid_action")

        now = datetime.now(UTC)
        notified: set[uuid.UUID] = set()
        for rep in open_reports:
            rep.status, rep.decided_by, rep.decided_at = outcome, moderator.id, now
            rep.decision_note = reason
            if rep.reporter_user_id and rep.reporter_user_id not in notified:
                notified.add(rep.reporter_user_id)
                await notify_user(
                    self.s,
                    rep.reporter_user_id,
                    "content.report_decided",
                    {**ref, "outcome": outcome},
                )
        audit(
            self.s,
            moderator.id,
            f"content.{action}",
            target_type,
            target.id,
            {
                "reason": reason,
                "reason_code": reason_code,
                "previous_status": previous,
                "status": target.status,
                "reports_closed": len(open_reports),
                **({"author_deleted": True} if action == "remove" and by_author else {}),
            },
        )
        await self.s.flush()
        return DecisionResult(target_type, target, action, previous, len(open_reports), reason_code)

    # ---------- helpers ----------

    @staticmethod
    def _staff(user: User) -> None:
        if not is_staff(user):
            raise ForbiddenError("moderators only")

    async def _author_deleted(self, ref: dict[str, str]) -> bool:
        """The author had deleted it before a moderator's removal took it over: restoring
        would publish what the author deleted."""
        return bool(
            await self.s.scalar(
                select(AuditLog.id)
                .where(
                    AuditLog.action == "content.remove",
                    AuditLog.target_type == ref["target_type"],
                    AuditLog.target_id == ref["target_id"],
                    AuditLog.detail["author_deleted"].as_boolean().is_(True),
                )
                .limit(1)
            )
        )

    @staticmethod
    def _ref(target_type: str, target: Any) -> dict[str, str]:
        if target_type in ("pcomment", "product"):  # the Marché: the product, not a post
            product_id = target.product_id if target_type == "pcomment" else target.id
            return {
                "target_type": target_type,
                "target_id": str(target.id),
                "product_id": str(product_id),
            }
        return {
            "target_type": target_type,
            "target_id": str(target.id),
            "post_id": str(_post_id(target)),
        }

    async def _set_status(
        self,
        target_type: str,
        target: Post | Comment,
        status: str,
        by: uuid.UUID | None,
        reason: str | None,
    ) -> None:
        """Status change through the core's own function, which keeps the counters of
        visible content right (community post_count, post comment_count...). Same
        status (e.g. a moderator hides auto-hidden content): only who/why/when change."""
        if target_type == "pcomment":  # a product's comment: its own counters (CAT-8)
            from app.services.catalogue.comments import set_comment_status  # (import cycle)

            await set_comment_status(self.s, target, status)
            return
        if target.status == status:
            if status != "visible":
                target.removed_at, target.removed_by = datetime.now(UTC), by
                target.removal_reason = reason
                await self.s.flush()
            return
        if target_type == "post":
            await apply_post_status(self.s, target, status, actor_id=by, reason=reason)
        else:
            await apply_comment_status(self.s, target, status, actor_id=by, reason=reason)
