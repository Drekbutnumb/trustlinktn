from typing import Any

DEFAULTS: dict[str, Any] = {
    "audience_min_people": 5,
    "views_dedupe_minutes": 30,
    "views_batch_max": 60,
    "views_per_minute": 120,
    "product_view_places": [
        "market_feed",
        "market_search",
        "store_page",
        "community_post",
        "product_window",
        "saved",
        "home",
    ],
    "analysis_periods": [7, 30, 90],
    "analysis_rows_max": 30,
    "audience_posts_max": 10,
    "analysis_return_reasons": [
        "unreachable",
        "refused_at_door",
        "wrong_address",
        "changed_mind",
        "damaged",
        "other",
    ],
    "product_views_keep_days": 180,
    "product_views_fold_batch": 5000,
}
