"""Help while writing a post (AI, low risk: shown at once, never blocks or decides):

- communities where similar posts live (task `community_suggest`), so a post lands in
  the right place;
- similar posts already written, answered ones first (task `similar_question`: "a
  similar question was already answered").

The local TF-IDF similarity (app.services.ai.internal.similar) answers; each hint set
goes through the AI router (app.services.ai.router: logged in ai_predictions, counted in
the dashboard; no teacher call, the user is typing). Only visible posts of active
communities; posts are content, never people. Without the AI module or with too short
a text: no hints (engine "rules").
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import Community, Post

SIMILAR_POOL = 20  # similar posts looked at to rank communities
MIN_TEXT_CHARS = 12
MODEL = "similarity@tfidf"


@dataclass
class CommunityHint:
    community: Community
    score: float  # share of the similar posts' similarity found in this community


@dataclass
class ComposerHints:
    communities: list[CommunityHint] = field(default_factory=list)
    similar: list[Post] = field(default_factory=list)
    engine: str = "rules"  # local = the internal similarity answered; rules = nothing to show


async def composer_hints(
    session: AsyncSession,
    title: str,
    body: str = "",
    *,
    exclude_id: uuid.UUID | None = None,
    communities_limit: int = 3,
    similar_limit: int = 5,
) -> ComposerHints:
    """The caller commits (the router logs in the session)."""
    from app.services.ai import internal, router

    text = f"{title}\n{body}".strip()
    if len(text) < MIN_TEXT_CHARS:
        return ComposerHints()
    items = await internal.similar(
        session, "posts", text, limit=SIMILAR_POOL, exclude_id=exclude_id
    )
    if not items:
        return ComposerHints()
    scores = {i.id: i.score for i in items}
    rows = list(
        (
            await session.execute(
                select(Post, Community)
                .join(Community, Community.id == Post.community_id)
                .where(
                    Post.id.in_(scores),
                    Post.status == "visible",
                    Community.archived_at.is_(None),
                )
            )
        ).all()
    )
    if not rows:
        return ComposerHints()

    by_community: dict[uuid.UUID, float] = defaultdict(float)
    community_of: dict[uuid.UUID, Community] = {}
    for post, community in rows:
        by_community[community.id] += scores[post.id]
        community_of[community.id] = community
    total = sum(by_community.values()) or 1.0
    ranked = sorted(by_community.items(), key=lambda kv: (-kv[1], community_of[kv[0]].slug))
    hints = [
        CommunityHint(community_of[cid], round(score / total, 3))
        for cid, score in ranked[:communities_limit]
    ]

    def answered(p: Post) -> bool:
        return p.accepted_comment_id is not None or p.comment_count > 0

    posts = sorted((p for p, _ in rows), key=lambda p: (not answered(p), -scores[p.id], str(p.id)))[
        :similar_limit
    ]

    top, best = hints[0], posts[0]
    await router.record_local(
        session,
        "community_suggest",
        label=top.community.slug,
        confidence=top.score,
        scores={h.community.slug: h.score for h in hints},
        model=MODEL,
        text=text,
    )
    await router.record_local(
        session,
        "similar_question",
        label=str(best.id),
        confidence=round(scores[best.id], 3),
        scores={str(p.id): round(scores[p.id], 3) for p in posts},
        model=MODEL,
        target_type="post",
        target_id=best.id,
        text=text,
    )
    return ComposerHints(hints, posts, "local")
