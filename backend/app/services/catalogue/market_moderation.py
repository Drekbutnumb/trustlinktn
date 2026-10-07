"""Moderators' queue of reported Marché content (CAT-8): comments under a product (`pcomment`) and
products (`product`), the same rules as the community's content queue.

- One item per target, oldest report first (open) or latest decision first (history); the reporter
  is never shown. Reports (and removals) never touch a store's level, facts or ratings.
- A comment can be removed, hidden, restored or its reports dismissed: a written reason for remove
  and hide, every decision closes the open reports, is audited, tells the author (`content.removed`,
  `content.hidden`, `content.restored`) and the reporters (`content.report_decided`).
- A comment its author deleted (`removed_by` author, catalogue/comments.py) is never restored; a
  moderator's removal takes it over (the author is told), as in the communities.
- A product's reports can be dismissed here. Taking a product down is the catalogue's own tool
  (`POST /admin/products/{id}/remove`: reason, event, the store told): `409 use_product_removal`
  here. That tool closes the reports with `close_reports`.
- Nobody decides on their own content.
"""

import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.models.catalogue import Product, ProductComment
from app.models.community import ContentReport, ContentReportReason
from app.models.identity import Profile
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.catalogue.comments import (
    author_deleted,
    removed_by,
    set_comment_status,
    take_over_removal,
)
from app.services.claims import ConflictError
from app.services.community.moderation import ReasonCount, load_target
from app.services.community.present import paginate
from app.services.inbox import notify_user
from app.services.permissions import is_staff

TARGETS = ("pcomment", "product")
Action = Literal["remove", "hide", "restore", "dismiss"]
_NOTE_MIN = 5


@dataclass
class MarketReportItem:
    target_type: str
    target: Any  # ProductComment | Product
    product: Product
    store_name: str
    author: User | None  # who wrote the comment (a product: its owner)
    reports: list[ContentReport]
    reasons: list[ReasonCount]
    can_decide: bool = True
    cannot_decide_reason: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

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


def _owner(target: Any) -> uuid.UUID:
    return target.owner_user_id if isinstance(target, Product) else target.author_user_id


async def close_reports(
    session: AsyncSession,
    target_type: str,
    target_id: uuid.UUID,
    moderator: User,
    outcome: Literal["actioned", "dismissed"],
    reason: str | None,
    ref: dict[str, str],
) -> int:
    """Closes the open reports on a target (a decision was made) and tells the reporters, once each.
    How many reports were closed."""
    open_reports = list(
        await session.scalars(
            select(ContentReport)
            .where(
                ContentReport.target_type == target_type,
                ContentReport.target_id == target_id,
                ContentReport.status == "open",
            )
            .with_for_update()
        )
    )
    now = datetime.now(UTC)
    told: set[uuid.UUID] = set()
    for report in open_reports:
        report.status, report.decided_by, report.decided_at = outcome, moderator.id, now
        report.decision_note = reason
        if report.reporter_user_id and report.reporter_user_id not in told:
            told.add(report.reporter_user_id)
            await notify_user(
                session,
                report.reporter_user_id,
                "content.report_decided",
                {**ref, "outcome": outcome},
            )
    await session.flush()
    return len(open_reports)


class MarketReportsService:
    def __init__(self, session: AsyncSession):
        self.s = session

    @staticmethod
    def _staff(user: User) -> None:
        if not is_staff(user):
            raise ForbiddenError("moderators only")

    # ---------- the queue ----------

    async def queue(
        self,
        viewer: User,
        *,
        status: str = "open",
        target_type: str | None = None,
        cursor: str | None = None,
        limit: int = 20,
    ) -> tuple[list[MarketReportItem], str | None]:
        self._staff(viewer)
        r = ContentReport
        where = [r.status == status, r.target_type.in_([target_type] if target_type else TARGETS)]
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
        return await self._items(viewer, [(x.target_type, x.target_id) for x in rows]), next_cursor

    async def item(self, viewer: User, target_type: str, target_id: uuid.UUID) -> MarketReportItem:
        """One target with all its reports (any status): the moderator's case view."""
        self._staff(viewer)
        await self._load(target_type, target_id)
        return (await self._items(viewer, [(target_type, target_id)], any_status=True))[0]

    async def _load(self, target_type: str, target_id: uuid.UUID, *, lock: bool = False) -> Any:
        if target_type not in TARGETS:
            raise ValidationFailedError(
                "target_type must be pcomment or product", code="invalid_target"
            )
        return await load_target(self.s, target_type, target_id, lock=lock, reportable=True)

    async def _items(
        self, viewer: User, keys: list[tuple[str, uuid.UUID]], *, any_status: bool = False
    ) -> list[MarketReportItem]:
        if not keys:
            return []
        comment_ids = [i for t, i in keys if t == "pcomment"]
        comments = {
            c.id: c
            for c in await self.s.scalars(
                select(ProductComment).where(ProductComment.id.in_(comment_ids))
            )
        }
        product_ids = {i for t, i in keys if t == "product"} | {
            c.product_id for c in comments.values()
        }
        products = {
            p.id: p
            for p in await self.s.scalars(select(Product).where(Product.id.in_(product_ids)))
        }
        targets = {
            (t, i): (comments.get(i) if t == "pcomment" else products.get(i)) for t, i in keys
        }
        profile_ids = {p.profile_id for p in products.values()}
        names = {
            pid: name or handle or url
            for pid, name, handle, url in await self.s.execute(
                select(Profile.id, StoreDetails.name, Profile.current_handle, Profile.url)
                .outerjoin(StoreDetails, StoreDetails.profile_id == Profile.id)
                .where(Profile.id.in_(profile_ids))
            )
        }
        authors = {
            u.id: u
            for u in await self.s.scalars(
                select(User).where(
                    User.id.in_({_owner(t) for t in targets.values() if t is not None})
                )
            )
        }
        reports: dict[tuple[str, uuid.UUID], list[ContentReport]] = defaultdict(list)
        stmt = select(ContentReport).where(
            ContentReport.target_id.in_([i for _, i in keys]),
            ContentReport.target_type.in_(TARGETS),
        )
        for rep in await self.s.scalars(stmt.order_by(ContentReport.created_at)):
            reports[(rep.target_type, rep.target_id)].append(rep)
        labels = {x.code: x.label for x in await self.s.scalars(select(ContentReportReason))}
        items = []
        for key in keys:
            target = targets.get(key)
            if target is None:
                continue
            product = products[target.product_id if key[0] == "pcomment" else target.id]
            shown = reports.get(key, [])
            counts = Counter(rep.reason_code for rep in shown)
            own = _owner(target) == viewer.id
            items.append(
                MarketReportItem(
                    target_type=key[0],
                    target=target,
                    product=product,
                    store_name=names.get(product.profile_id, ""),
                    author=authors.get(_owner(target)),
                    reports=shown,
                    reasons=[
                        ReasonCount(code, labels.get(code, code), n)
                        for code, n in counts.most_common()
                    ],
                    can_decide=not own,
                    cannot_decide_reason="own_content" if own else None,
                )
            )
        return items

    # ---------- deciding ----------

    async def decide(
        self,
        moderator: User,
        target_type: str,
        target_id: uuid.UUID,
        action: Action,
        reason: str | None,
    ) -> tuple[Any, str, int]:
        """(the target, its status before, reports closed)."""
        self._staff(moderator)
        target = await self._load(target_type, target_id, lock=True)
        if _owner(target) == moderator.id:
            raise ForbiddenError(
                "you can't decide on your own content: another moderator will", code="own_content"
            )
        reason = (reason or "").strip() or None
        if action in ("remove", "hide") and (reason is None or len(reason) < _NOTE_MIN):
            raise ValidationFailedError(
                "write the reason for this decision (the author is told)", code="reason_required"
            )
        ref = {
            "target_type": target_type,
            "target_id": str(target.id),
            "product_id": str(target.product_id if target_type == "pcomment" else target.id),
        }
        previous = target.status
        by_author = target_type == "pcomment" and removed_by(target) == "author"
        outcome: Literal["actioned", "dismissed"] = "actioned"
        if action == "dismiss" and not await self.s.scalar(
            select(func.count()).where(
                ContentReport.target_type == target_type,
                ContentReport.target_id == target.id,
                ContentReport.status == "open",
            )
        ):
            raise ConflictError("no open reports on this content", code="no_open_reports")
        if target_type == "product":
            if action != "dismiss":
                raise ConflictError(
                    "take a product down with POST /admin/products/{id}/remove",
                    code="use_product_removal",
                )
            outcome = "dismissed"
        else:
            match action:
                case "remove" | "hide":
                    status = "removed" if action == "remove" else "hidden"
                    # The author's own delete doesn't escape a removal: the moderator takes it
                    # over (who/why), and the author is told, as in the communities.
                    if previous == "removed" and not (action == "remove" and by_author):
                        raise ConflictError("this comment is already removed", code="not_visible")
                    if by_author:
                        take_over_removal(target)
                    else:
                        await set_comment_status(self.s, target, status, by="moderator")
                    await notify_user(
                        self.s,
                        target.author_user_id,
                        "content.removed" if action == "remove" else "content.hidden",
                        {
                            **ref,
                            "reason_code": None,
                            **({} if action == "remove" else {"auto": False}),
                        },
                    )
                case "restore":
                    if previous == "visible" or author_deleted(target):
                        raise ConflictError(
                            "only a hidden comment or one removed by a moderator can be restored",
                            code="not_restorable",
                        )
                    await set_comment_status(self.s, target, "visible")
                    await notify_user(self.s, target.author_user_id, "content.restored", ref)
                    outcome = "dismissed"
                case "dismiss":
                    if previous == "hidden":  # hidden by reports: back, the reports were wrong
                        await set_comment_status(self.s, target, "visible")
                        await notify_user(self.s, target.author_user_id, "content.restored", ref)
                    outcome = "dismissed"
                case _:
                    raise ValidationFailedError("unknown action", code="invalid_action")
        closed = await close_reports(
            self.s, target_type, target.id, moderator, outcome, reason, ref
        )
        audit(
            self.s,
            moderator.id,
            f"content.{action}",
            target_type,
            target.id,
            {
                "reason": reason,
                "previous_status": previous,
                "status": target.status,
                "reports_closed": closed,
                **({"author_deleted": True} if action == "remove" and by_author else {}),
            },
        )
        await self.s.flush()
        return target, previous, closed
