from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, DisputeFollow
from app.services.inbox import notify_user
from app.services.settings import get_setting


async def notify_followers(session: AsyncSession, claim: Claim, move: str) -> int:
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
