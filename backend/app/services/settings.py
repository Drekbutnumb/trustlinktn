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
    # Trust score (internal 0..100) and tiers
    "score_saturation": 2.0,  # higher = more claims needed to approach 100
    "score_half_life_days": 365,  # a claim's weight halves every year
    "corroboration_min_reporters": 2,  # independent reporters for "corroborated"
    "corroborated_score_enter": 40.0,
    "corroborated_score_stay": 30.0,  # hysteresis: no flapping around the threshold
    # Image matching (calibrate on real photos; see project-context)
    "image_phash_max_distance": 6,  # of 64 bits: same photo resized / recompressed
    "image_similarity_staff": 0.93,  # CLIP cosine: shown to moderators as "similar"
    "image_similarity_public": 0.97,  # CLIP cosine: counts in the public photo fact
    "store_photos_per_snapshot": 12,
    "store_snapshot_min_hours": 24,  # don't re-fetch the same store more often
    # Delivery companies
    "carrier_stats_min_orders": 5,  # below: no delivery rates shown
}


async def get_setting(session: AsyncSession, key: str) -> Any:
    row = await session.get(Setting, key)
    if row is not None:
        return row.value
    return DEFAULTS[key]
