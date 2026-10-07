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

# ---------- proposals, animateurs, the week of a community (build map section 3) ----------
DEFAULTS.update(
    {
        # COM-1: a member proposes a community; an admin decides, with a written reason.
        "community_proposals_per_week": 3,  # per member, any outcome; 0 = proposals closed
        "community_proposal_name_min_chars": 3,
        "community_proposal_description_min_chars": 8,
        # COM-2: members an admin names to animate one community. They pin and hide until a
        # moderator decides: nothing else, and never anything about tiers, facts or ratings.
        "community_animateurs_max": 3,  # per community
        "community_pins_per_community": 3,  # pinned posts at the top of one community's feed
        "community_animateur_hides_per_day": 10,  # per animateur; 0 = hiding off
        "community_hidden_lines_max": 20,  # "waiting for a moderator" lines in one community
        # COM-5: the week of a community, the subjects people talk about, "for you here".
        "community_subjects_max": 8,  # subjects returned
        "community_subjects_min_posts": 2,  # a subject needs this many posts (never a lone word)
        "community_subjects_max_days": 30,  # ?days= of the subjects, at most
        "community_subjects_scan_max": 2000,  # newest posts read to find the subjects
        "community_subjects_cache_seconds": 120,  # same for all: kept this long (0 = not kept)
        "community_subject_feed_days": 7,  # D2: the feed's `subject` filter looks this many days back
        "community_for_you_max_items": 5,  # posts listed per "for you here" line
        # Subjects found by keywords: {key, label, words}. A post that holds one of the words
        # (compared without accents, case or doubled letters) is about that subject. Labels are
        # the French default; the app translates `key`. Hashtags (#word) in a post and the
        # topics the AI may write in post.ai_facts["topics"] count too; every candidate goes
        # through the text rules (no phone number, no label word), and a word that is a store's
        # name or handle or a member's nickname is never a subject.
        "community_subject_lexicon": [
            {
                "key": "advance_payment",
                "label": "paiement d'avance",
                "words": [
                    "paiement d'avance",
                    "payer d'avance",
                    "payé d'avance",
                    "paiement avance",
                    "paiement anticipé",
                    "دفع مسبق",
                    "الدفع المسبق",
                    "men9bal",
                ],
            },
            {
                "key": "sizes",
                "label": "tailles",
                "words": [
                    "taille",
                    "tailles",
                    "mesure",
                    "mesures",
                    "pointure",
                    "size",
                    "مقاس",
                    "قياس",
                ],
            },
            {
                "key": "late_delivery",
                "label": "retard de livraison",
                "words": [
                    "retard",
                    "en retard",
                    "toujours pas livré",
                    "pas encore reçu",
                    "تأخير",
                    "تاخير",
                ],
            },
            {
                "key": "different_product",
                "label": "produit différent",
                "words": [
                    "produit différent",
                    "article différent",
                    "pas conforme",
                    "pas le même",
                    "différent de la photo",
                    "مختلف عن الصورة",
                ],
            },
            {
                "key": "cash_on_delivery",
                "label": "paiement à la livraison",
                "words": [
                    "paiement à la livraison",
                    "payer à la livraison",
                    "à la livraison",
                    "cash on delivery",
                    "الدفع عند الاستلام",
                    "الدفع عند التسليم",
                ],
            },
            {
                "key": "parcel_opening",
                "label": "ouverture du colis",
                "words": [
                    "ouverture du colis",
                    "ouvrir le colis",
                    "ouvrir le paquet",
                    "فتح الطرد",
                ],
            },
        ],
    }
)

# ---------- shared disputes, post follows, reply files and mentions (section 5) ----------
DEFAULTS.update(
    {
        # COM-3: in a post that shares a public dispute, the reported store's own replies (as the
        # store) come first, whatever the sort; this many at most (oldest first).
        "community_dispute_store_replies_pinned": 3,
        # COM-6: follow / unfollow a post, per member per hour (toggles).
        "community_post_follows_per_hour": 120,
        # COM-6: files in one reply (PDF, 5 MB at most); photos stay community_media_per_comment.
        # 0 = no file in replies. Posts never take a file.
        "community_files_per_comment": 1,
        "community_media_file_mimes": ["application/pdf"],
        "community_media_file_max_mb": 5,
        # The automatic check when a photo is sent: lines of text with a phone number and faces
        # are found (OCR + face detector). `blocks`: what must be masked or removed before the
        # photo can join a post or a reply ("phone", "face"); faces are only shown by default.
        "community_media_check": True,
        "community_media_check_blocks": ["phone"],
    }
)
