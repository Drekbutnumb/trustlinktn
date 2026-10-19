from typing import Any

DEFAULTS: dict[str, Any] = {
    "lookalike_similarity_min": 0.85,
    "lookalike_contains_min": 6,
    "lookalike_key_min_length": 5,
    "lookalike_shown_max": 2,
    "lookalike_strip_suffixes": [
        "tn",
        "tun",
        "tunis",
        "tunisie",
        "tunisia",
        "officiel",
        "officielle",
        "official",
        "shop",
        "store",
        "boutique",
        "page",
    ],
    "lookalike_strip_prefixes": ["the", "real", "vrai", "official", "officiel"],
    "lookalike_notice_hour": 10,
}
