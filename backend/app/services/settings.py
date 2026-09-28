"""Tunable thresholds: default here, override with a row in the `settings` table."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import Setting

DEFAULTS: dict[str, Any] = {
    # A reporter's pending claims show publicly as "under review" only if established.
    "reporter_established_min_account_days": 7,
    "claims_per_user_per_day": 5,
    "thread_max_rounds_per_side": 3,
    "default_response_window_days": 14,  # unclassified claims
    "moderation_assignment_minutes": 30,  # a claim stays with one moderator this long
    "evidence_max_image_mb": 15,
    "evidence_max_video_mb": 200,
    "evidence_max_pdf_mb": 10,
    "evidence_per_user_per_day": 60,
    "evidence_upload_url_ttl_seconds": 900,
    "phone_lookups_per_user_per_day": 30,
    "store_lookups_per_ip_per_hour": 60,
    # Store ownership
    "ownership_challenge_ttl_hours": 48,
    "ownership_valid_days": 90,  # re-verify after this
    # A store must be verified this long before it can check buyers (no fresh store
    # created just to peek at buyers).
    "buyer_check_min_ownership_days": 7,
    # Reporter credibility (0..1)
    "credibility_start": 0.5,
    "credibility_min_established": 0.4,  # below: pending claims stay private
    "credibility_gain_upheld": 0.05,  # claim held up (not answered / not contradicted)
    "credibility_gain_resolved": 0.02,  # claim led to a settlement
    "strikes_to_suspend_filing": 3,
    "strike_suspension_days": 90,
    # Appeals
    "appeal_window_days": 30,
}


async def get_setting(session: AsyncSession, key: str) -> Any:
    row = await session.get(Setting, key)
    if row is not None:
        return row.value
    return DEFAULTS[key]
