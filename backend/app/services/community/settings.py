"""Community tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ---------- core (c1): posts, comments, media, reactions, ranking ----------
    # Ranking: score = sum(counted reactions x reaction_kinds.weight) + comments x
    # comment weight + views x view weight (posts); + replies x reply weight (comments).
    "community_comment_weight": 2.0,
    "community_reply_weight": 1.0,
    "community_view_weight": 0.1,
    # hot = log2(1 + score) + age term: every half-life of age counts like half the score.
    "community_hot_half_life_hours": 12,
    # Reactions from accounts younger than this are kept but don't count.
    "community_vote_min_account_days": 3,
    # Which reactions each kind of content takes (codes from reaction_kinds).
    "community_reaction_targets": {
        "post": ["upvote", "save", "share"],
        "comment": ["upvote", "helpful"],
    },
    # Media (pictures in posts and comments)
    "community_media_mimes": ["image/jpeg", "image/png", "image/webp", "image/heic"],
    "community_media_max_mb": 10,
    "community_media_uploads_per_day": 100,
    "community_media_upload_url_ttl_seconds": 900,
    "community_media_per_post": 10,
    "community_media_per_comment": 4,
    "community_media_url_ttl_seconds": 3600,
    # Cleanup (daily): pictures never uploaded / refused after this many hours, and
    # ready pictures never attached to a post or comment after this many days.
    "community_media_orphan_hours": 24,
    "community_media_unattached_days": 7,
    # Store-post photos: also show "seen earlier on another store" (not only
    # "registered original of"). Off = only registered originals count.
    "community_photo_fact_seen_earlier": True,
    # Text
    "community_title_max_chars": 200,
    "community_body_max_chars": 10000,
    "community_comment_max_chars": 5000,
    "community_body_preview_chars": 280,
    # Post kinds whose author can mark one comment as the accepted answer.
    "community_answerable_kinds": ["question"],
    # Replies loaded under one page of top-level comments (deeper/later ones: open the
    # comment's own thread).
    "community_tree_max_replies": 500,
    # ---------- safety (c3): text rules, posting limits, content reports ----------
    # Label words (setting `label_words`) in posts/comments: "block" (422, suggest a
    # claim) or "warn" (allowed; the words are still reported to the caller).
    "community_label_words_action": "block",
    # Posting limits per user; accounts younger than community_new_account_days get
    # limits x community_new_account_limit_factor (at least 1). Staff: no limits.
    "community_posts_per_hour": 5,
    "community_posts_per_day": 20,
    "community_comments_per_hour": 30,
    "community_comments_per_day": 200,
    "community_reactions_per_hour": 200,
    "community_reactions_per_day": 1000,
    "community_new_account_days": 7,
    "community_new_account_limit_factor": 0.3,
    # Content removed by moderators this many times within the window pauses posting
    # and commenting for community_pause_days after the last removal.
    "community_removals_to_pause": 3,
    "community_removal_window_days": 30,
    "community_pause_days": 7,
    # Reports: this many open reports from different accounts (each at least
    # community_report_min_account_days old) hide the content until a moderator decides.
    "community_reports_to_hide": 3,
    "community_report_min_account_days": 3,
    "community_reports_per_user_per_day": 20,
    "community_text_checks_per_user_per_hour": 300,  # live composer check
}

# ---------- discovery (c2): feed, suggestions, directory, store pages, search ----------
DEFAULTS.update(
    {
        # "For you" = hot x (1 + affinity). Affinity per community / store learned from
        # the user's own activity in the last feed_affinity_days: signal x weight, added
        # up with diminishing returns (saturates at feed_affinity_cap; scale = how many
        # weighted signals reach ~63 % of the cap). Hidden posts ("not interested") pull
        # their community / store down (never below -0.9).
        "feed_affinity_weights": {
            "follow_community": 8,
            "follow_store": 8,
            "post": 3,
            "comment": 3,
            "reaction": 2,
            "view": 1,
            "not_interested": -3,
        },
        "feed_affinity_days": 90,
        "feed_affinity_scale": 8.0,
        "feed_affinity_cap": 2.0,  # at most 3x the hot score's interest
        "feed_affinity_max_items": 100,  # communities / stores kept per user
        "feed_top_default_period": "week",  # top / most discussed without ?period=
        "feed_unanswered_fresh_days": 7,  # unanswered: these first, oldest first
        "feed_popular_rank": 10,  # explain: "popular in X" = top N hot posts of the week
        # Store follows (toggle) per user per hour.
        "store_follows_per_hour": 60,
        # Suggestions: popularity = followers / members + posts in this many days.
        "suggestions_activity_days": 30,
        # Search: shortest query (characters) and results per section without ?type=.
        "search_min_chars": 2,
        "search_preview_per_section": 5,
        "search_per_minute": 60,  # per user (or per IP signed out)
    }
)
