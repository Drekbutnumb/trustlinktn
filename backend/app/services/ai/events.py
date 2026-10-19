from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {}

OUTBOX.update(
    {
        "claim.submitted": ("analyze_claim_job", lambda p: {"claim_id": p["claim_id"]}),
        "claim.final_reviewed": ("recompute_score_job", lambda p: {"claim_id": p["claim_id"]}),
        "community.post_created": ("community_post_ai_job", lambda p: {"post_id": p["post_id"]}),
        "community.post_edited": ("community_post_ai_job", lambda p: {"post_id": p["post_id"]}),
        "community.comment_created": (
            "community_comment_ai_job",
            lambda p: {"comment_id": p["comment_id"]},
        ),
        "community.comment_edited": (
            "community_comment_ai_job",
            lambda p: {"comment_id": p["comment_id"]},
        ),
        "community.media_ready": ("community_media_ai_job", lambda p: {"media_id": p["media_id"]}),
    }
)
