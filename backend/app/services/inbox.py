import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.images import Notification
from app.services.account_data.hides import hid_account
from app.services.paging import cut, decode_cursor, older_than
from app.services.preferences.delivery import enqueue_external, plan_for, sentence_numbers
from app.services.push.links import notification_path

KINDS = (
    "claim.approved",
    "claim.pulled_back",
    "claim.response",
    "claim.proposal",
    "claim.outcome",
    "claim.reopened",
    "claim.deadline_soon",
    "claim.turn_overdue",
    "claim.evidence_requested",
    "dispute.moved",
    "appeal.decided",
    "photo_used_elsewhere",
    "order.received",
    "order.not_received",
    "order.placed",
    "order.cancelled",
    "order.contested",
    "rating.new",
    "rating.replied",
    "rating.decided",
    "review.photo_hidden",
    "sanction.imposed",
    "store.verified",
    "store.refused",
    "community.comment",
    "community.reply",
    "community.answer_accepted",
    "community.followed_reply",
    "community.mention",
    "community.dispute_shared",
    "content.removed",
    "content.hidden",
    "content.restored",
    "content.report_decided",
    "community.proposal_decided",
    "community.animateur_named",
    "community.animateur_removed",
    "product.approved",
    "product.refused",
    "product.removed",
    "product.back_in_stock",
    "store.new_product",
    "product.comment",
    "product.reply",
    "saved.price_drop",
    "saved.search_new",
    "order.confirmed",
    "order.declined",
    "order.shipped",
    "order.delivered",
    "order.returned",
    "order.not_picked_up",
    "order.cancelled_by_store",
    "order.refused",
    "order.another_day",
    "order.expected_changed",
    "order.expired",
    "order.auto_received",
    "order.not_picked_up",
    "order.outcome_shown",
    "message.new",
    "ticket.answered",
    "ticket.status",
    "store.daily_summary",
    "store.weekly_summary",
    "market.close_cheaper",
    "account.new_sign_in",
    "account.data_export_ready",
    "product.low_stock",
    "store.cash_waiting",
    "store.verification_ending",
    "store.verification_lapsed",
    "store.lookalike_checked",
)


async def notify_user(
    s: AsyncSession,
    user_id: uuid.UUID | None,
    kind: str,
    payload: dict[str, Any],
    *,
    actor_id: uuid.UUID | None = None,
) -> None:
    if user_id is None:
        return
    if actor_id is not None and await hid_account(s, user_id, actor_id):
        return
    plan = await plan_for(s, user_id, kind)
    if plan.app:
        s.add(Notification(user_id=user_id, kind=kind, payload=payload))
    enqueue_external(
        s,
        user_id,
        kind,
        plan,
        numbers=sentence_numbers(plan, kind, payload),
        url=notification_path(payload, kind) if "push" in plan.external else None,
    )


async def unread_count(s: AsyncSession, user_id: uuid.UUID) -> int:
    return (
        await s.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        )
        or 0
    )


async def page_for(
    s: AsyncSession, user_id: uuid.UUID, cursor: str | None, limit: int
) -> tuple[list[Notification], str | None]:
    stmt = (
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit + 1)
    )
    after = decode_cursor(cursor)
    if after is not None:
        stmt = stmt.where(older_than(Notification.created_at, Notification.id, after))
    return cut(list(await s.scalars(stmt)), limit)


async def mark_all_read(s: AsyncSession, user_id: uuid.UUID) -> int:
    result = await s.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    return result.rowcount or 0
