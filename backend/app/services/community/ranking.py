import math
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import Comment, Post, ReactionKind
from app.models.system import Setting
from app.services.settings import DEFAULTS

EPOCH = datetime(2025, 1, 1, tzinfo=UTC)
DEFAULT_HALF_LIFE_HOURS = 12.0

POST_COUNTERS = {
    "upvote": "upvote_count",
    "helpful": "helpful_count",
    "save": "save_count",
    "share": "share_count",
    "comment": "comment_count",
    "view": "view_count",
}
COMMENT_COUNTERS = {"upvote": "upvote_count", "helpful": "helpful_count", "reply": "reply_count"}

_SETTING_KEYS = {
    "comment": "community_comment_weight",
    "reply": "community_reply_weight",
    "view": "community_view_weight",
}
_HALF_LIFE_KEY = "community_hot_half_life_hours"


@dataclass(frozen=True)
class Weights:
    by_kind: Mapping[str, float]
    half_life_hours: float = DEFAULT_HALF_LIFE_HOURS


def interaction_score(counts: Mapping[str, float], weights: Mapping[str, float]) -> float:
    return round(sum(float(weights.get(k, 0.0)) * float(v) for k, v in counts.items()), 4)


def hot_score(
    score: float, created_at: datetime, half_life_hours: float = DEFAULT_HALF_LIFE_HOURS
) -> float:
    created = created_at if created_at.tzinfo else created_at.replace(tzinfo=UTC)
    age_units = (created - EPOCH).total_seconds() / (max(half_life_hours, 0.1) * 3600)
    return round(math.log2(1 + max(score, 0.0)) + age_units, 6)


async def load_weights(session: AsyncSession) -> Weights:
    by_kind: dict[str, float] = {
        code: float(weight)
        for code, weight in await session.execute(
            select(ReactionKind.code, ReactionKind.weight).where(ReactionKind.active)
        )
    }
    keys = [*_SETTING_KEYS.values(), _HALF_LIFE_KEY]
    overrides = {
        row.key: row.value
        for row in await session.scalars(select(Setting).where(Setting.key.in_(keys)))
    }

    def value(key: str) -> float:
        return float(overrides.get(key, DEFAULTS[key]))

    for kind, key in _SETTING_KEYS.items():
        by_kind[kind] = value(key)
    return Weights(by_kind=by_kind, half_life_hours=value(_HALF_LIFE_KEY))


def post_counts(post: Post) -> dict[str, int]:
    return {kind: getattr(post, col) or 0 for kind, col in POST_COUNTERS.items()}


def comment_counts(comment: Comment) -> dict[str, int]:
    return {kind: getattr(comment, col) or 0 for kind, col in COMMENT_COUNTERS.items()}


def rescore_post(post: Post, weights: Weights) -> None:
    post.score = interaction_score(post_counts(post), weights.by_kind)
    post.hot_score = hot_score(post.score, post.created_at, weights.half_life_hours)


def rescore_comment(comment: Comment, weights: Weights) -> None:
    comment.score = interaction_score(comment_counts(comment), weights.by_kind)
