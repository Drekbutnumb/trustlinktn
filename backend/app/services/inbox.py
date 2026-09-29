"""In-app notifications (the bell): one helper so every feature writes them the same way.

Payloads carry ids and codes only; the app words the message (neutral wording, no labels).
"""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.images import Notification

# Kinds in use (the frontend words each one):
#   claim.approved         a claim you filed / a claim about you is now open for replies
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


async def notify_user(
    s: AsyncSession, user_id: uuid.UUID | None, kind: str, payload: dict[str, Any]
) -> None:
    """Adds a notification in the caller's transaction (no commit). No-op without a user."""
    if user_id is None:
        return
    s.add(Notification(user_id=user_id, kind=kind, payload=payload))
