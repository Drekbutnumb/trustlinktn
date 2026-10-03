"""In-app notifications (the bell): one helper so every feature writes them the same way.

Payloads carry ids and codes only; the app words the message (neutral wording, no labels).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.images import Notification
from app.services.paging import cut, decode_cursor, older_than

# Kinds in use (the frontend words each one):
#   claim.approved         a claim you filed / a claim about you is now open for replies
#                          (payload claim_id; fast_tracked=true when the automatic
#                          evidence checks published it and a moderator's final review
#                          is still to come)
#   claim.pulled_back      a moderator's final review took a fast-tracked claim back
#                          (payload claim_id; the reason is the claim's outcome_reason,
#                          visible to the parties). Not a dismissal.
#   claim.response         the other party replied
#   claim.proposal         the other party proposed a settlement
#   claim.outcome          the claim got an outcome
#   claim.reopened         the claim was reopened (late reply, appeal)
#   claim.deadline_soon    your reply deadline is close
#   claim.evidence_requested  a moderator asked you for more evidence
#   appeal.decided         your appeal was decided
#   photo_used_elsewhere   your registered photo appears on another store (image index)
#   order.received         the buyer said they received the order (payload order_id)
#   order.not_received     the buyer said they did not receive it (payload order_id)
#   rating.new             a rating of your store was published (payload rating_id)
#   rating.replied         the store replied to your rating (payload rating_id)
#   rating.decided         your rating was published or refused (payload rating_id, status)
#   sanction.imposed       a restriction on your account (payload sanction_id, kind):
#                          GET /me/sanctions, appeal it with POST /appeals
#   store.verified         your store is verified: a moderator approved the screenshot, or
#                          the e-mail of a store born here was confirmed (payload profile_id,
#                          challenge_id when a moderator decided)
#   store.refused          a moderator refused the screenshot (payload profile_id,
#                          challenge_id; the reason: GET /me/store refused_reason)
# Communities (payload ids + codes; the app words them neutrally):
#   community.comment      someone commented on your post (payload post_id, comment_id)
#   community.reply        someone replied to your comment (payload post_id, comment_id)
#   community.answer_accepted  your answer was accepted (payload post_id, comment_id)
#   content.removed        a moderator removed your post/comment
#                          (payload target_type, target_id, post_id, reason_code)
#   content.hidden         your post/comment is hidden until a moderator decides
#                          (payload target_type, target_id, post_id, reason_code, auto:
#                          true = hidden by several reports, not by a moderator)
#   content.restored       your post/comment is visible again
#                          (payload target_type, target_id, post_id)
#   content.report_decided a report you sent was decided
#                          (payload target_type, target_id, post_id,
#                          outcome: actioned | dismissed)


async def notify_user(
    s: AsyncSession, user_id: uuid.UUID | None, kind: str, payload: dict[str, Any]
) -> None:
    """Adds a notification in the caller's transaction (no commit). No-op without a user."""
    if user_id is None:
        return
    s.add(Notification(user_id=user_id, kind=kind, payload=payload))


# ---------- reading (the bell) ----------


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
    """A page of the user's notifications, newest first (keyset: services/paging.py)."""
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
    """Marks every unread notification of the user as read (no commit); how many."""
    result = await s.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    return result.rowcount or 0
