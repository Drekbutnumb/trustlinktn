"""Tunable thresholds: default here, override with a row in the `settings` table."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.system import Setting
from app.services.ai.settings import DEFAULTS as _AI_DEFAULTS
from app.services.community.settings import DEFAULTS as _COMMUNITY_DEFAULTS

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
    "ownership_valid_days": 90,  # re-verify after this (stores with a page elsewhere only)
    # New store: set-up and the store born here (build map section 1, decisions.md "Two kinds
    # of store", "New store, second pass").
    "store_name_min_length": 3,  # a store born here: its name at sign-up and on a rename
    "store_name_max_length": 60,
    "store_tagline_min_length": 10,  # "en une phrase": the identity step needs this much
    "store_returns_text_min_length": 20,  # the store's own return rule
    "store_hashtags_max": 5,
    "store_faq_max": 10,
    "native_store_open_orders_max": 5,  # a store born here: open orders at most...
    "native_store_finished_orders_to_unlock": 3,  # ...until this many orders are finished
    # A store born here may not take a name this close to a verified store's (0..1, 1 = same).
    "native_store_name_similarity_max": 0.85,
    # ...or holds a verified store's name whole once that name has this many letters
    # ("Chic Store Officiel" holds "Chic Store").
    "native_store_name_contains_min": 6,
    # The delivery step's ready choices start from these fees (DT; the store changes them).
    "store_default_flat_fee": 7,
    "store_default_south_fee": 9,
    # E-mail confirmation by its 6-digit code: tries per account per hour (then 429).
    "email_code_tries_per_hour": 5,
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
    "carrier_stats_min_stores": 2,  # rates need orders from this many different stores
    # Ratings: evidence kinds accepted as proof of purchase (receipt photo)
    "rating_proof_kinds": ["purchase_receipt", "delivery_slip", "parcel_label", "payment_receipt"],
    # Sign-in (OTP) and public checks: rate limits
    "otp_per_phone_10min": 3,
    "otp_per_phone_day": 10,
    "otp_per_ip_hour": 20,
    "card_checks_per_ip_per_hour": 30,
    # A rotated refresh token reused within this window = parallel refresh (two tabs),
    # not theft: refused without killing the session family.
    "refresh_reuse_grace_seconds": 30,
    # Sign-up form: phone confirmed by SMS first, then the form within this window
    "signup_token_ttl_seconds": 900,
    "password_min_length": 8,
    # Password sign-in: failures per phone / e-mail before a short lock (the screen counts down)
    "login_max_failures": 5,
    "login_failure_window_seconds": 900,
    "login_lock_seconds": 300,
    # Nicknames nobody may take (lowercase; also refused as a prefix, e.g. "admin_tn")
    "nickname_reserved": [
        "admin",
        "administrator",
        "moderator",
        "modo",
        "staff",
        "support",
        "help",
        "trustlink",
        "trustlinktn",
        "official",
        "officiel",
        "root",
        "system",
        "security",
    ],
    # Email confirmation links (optional step)
    "email_token_ttl_hours": 48,
    "email_resend_per_user_hour": 3,
    # Claims
    "claim_deadline_reminder_days": 2,  # in-app reminder before the reply deadline
    # Label words: never how we describe people. Flagged in the moderation queue and
    # hinted in the claim form ("describe what happened"). Lowercase; admins edit the list.
    "label_words": [
        "scam",
        "scammer",
        "fraud",
        "fraudster",
        "thief",
        "liar",
        "crook",
        "arnaque",
        "arnaqueur",
        "arnaqueuse",
        "escroc",
        "escroquerie",
        "voleur",
        "voleuse",
        "menteur",
        "fraudeur",
        "nassab",
        "na9ab",
        "sarrak",
        "sara9",
        "7allab",
        "kadheb",
        "kadhab",
        "نصاب",
        "نصابة",
        "سارق",
        "سراق",
        "محتال",
        "كذاب",
        "حلاب",
        "تحيل",
    ],
}

# Module settings (each module owns its defaults).
DEFAULTS.update(_COMMUNITY_DEFAULTS)
DEFAULTS.update(_AI_DEFAULTS)

# Demo defaults (only with the demo tools on: APP_ENV=dev and DEMO_TOOLS). On demo day
# everything reaches the backend from one laptop and one IP (the web app's proxy, the
# e2e runs, the screenshot script, the rehearsal, then the jury demo), so the hourly
# per-IP limits were used up by a rehearsal alone and locked the scanner on stage.
# Same keys, wider defaults; a `settings` row still wins; production keeps DEFAULTS.
DEMO_DEFAULTS: dict[str, Any] = {
    "store_lookups_per_ip_per_hour": 1000,
    "card_checks_per_ip_per_hour": 1000,
    "otp_per_ip_hour": 500,
    "ai_assistant_anon_per_hour": 500,
}


def default_of(key: str) -> Any:
    """The default in force: DEMO_DEFAULTS with the demo tools on, else DEFAULTS."""
    if key in DEMO_DEFAULTS and get_settings().demo_tools_enabled:
        return DEMO_DEFAULTS[key]
    return DEFAULTS[key]


async def get_setting(session: AsyncSession, key: str) -> Any:
    row = await session.get(Setting, key)
    if row is not None:
        return row.value
    return default_of(key)
