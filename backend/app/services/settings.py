"""Tunable thresholds: default here, override with a row in the `settings` table."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.system import Setting

DEFAULTS: dict[str, Any] = {
    # A reporter's pending claims show publicly as "under review" only if established.
    "reporter_established_min_account_days": 7,
    "claims_per_user_per_day": 5,
    "thread_max_rounds_per_side": 3,
    "evidence_max_image_mb": 15,
    "evidence_max_video_mb": 200,
    "evidence_max_pdf_mb": 10,
    "evidence_per_user_per_day": 60,
    "evidence_upload_url_ttl_seconds": 900,
    "phone_lookups_per_user_per_day": 30,
    "store_lookups_per_ip_per_hour": 60,
}


async def get_setting(session: AsyncSession, key: str) -> Any:
    row = await session.get(Setting, key)
    if row is not None:
        return row.value
    return DEFAULTS[key]
