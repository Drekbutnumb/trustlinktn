"""Telling the followers of a public dispute that it moved (THR-5).

Kept apart from the follow / unfollow service (dispute_follows.py) so the services where a dispute
moves (thread entries, outcomes, the moderator's final review) can call it without importing the
reading side. Written in the caller's transaction: no commit.

At most one notice per dispute and follower in `dispute_moved_notice_hours` hours (setting); the
payload has the case number and the kind of move (response | rebuttal | correction | outcome |
verified), never a text: the follower reads the thread on the public page, masked.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, DisputeFollow
from app.services.inbox import notify_user
from app.services.settings import get_setting


async def notify_followers(session: AsyncSession, claim: Claim, move: str) -> int:
    """A public dispute moved: tell its followers (`dispute.moved`), each at most once per
    quiet period. Nothing for a dispute that is not public (private, pulled back, no case
    number). Returns how many were told."""
    if (
        claim.case_number is None
        or claim.visibility != "public"
        or claim.status == "removed_by_moderation"
    ):
        return 0
    now = datetime.now(UTC)
    hours = int(await get_setting(session, "dispute_moved_notice_hours"))
    quiet_since = now - timedelta(hours=hours)
    rows = await session.scalars(
        select(DisputeFollow)
        .where(DisputeFollow.claim_id == claim.id, DisputeFollow.removed_at.is_(None))
        .with_for_update()
    )
    told = 0
    for follow in rows:
        if follow.last_notified_at is not None and follow.last_notified_at > quiet_since:
            continue
        follow.last_notified_at = now
        await notify_user(
            session,
            follow.user_id,
            "dispute.moved",
            {"case_number": claim.case_number, "move": move},
        )
        told += 1
    return told
