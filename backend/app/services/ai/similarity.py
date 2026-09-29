"""Text similarity over claims and community posts (TF-IDF cosine, in memory).

The index of a kind is rebuilt only when its content changed (count + newest creation /
edit time), in a thread; searching it is one sparse product (~1 ms for thousands of
items). Texts are normalized (derja.py) so Arabizi, Arabic script and French spellings
of the same words meet. Used for "similar claims" (moderators), the price fact of store
posts (similar store posts) and duplicates.
"""

import asyncio
import uuid
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimEntry
from app.models.community import Post
from app.services.ai import derja
from app.services.ai.internal import SimilarItem
from app.services.settings import get_setting

KINDS = ("claims", "posts")


@dataclass
class _Index:
    signature: tuple
    ids: list[uuid.UUID]
    titles: list[str]
    metas: list[dict[str, Any]]
    vectorizer: Any = None
    matrix: Any = None  # L2-normalized rows: cosine = dot product
    kinds: np.ndarray = field(default_factory=lambda: np.array([], dtype=object))


_indexes: dict[str, _Index] = {}
_locks: dict[str, asyncio.Lock] = {}


def _vectorizer() -> FeatureUnion:
    return FeatureUnion(
        [
            (
                "char",
                TfidfVectorizer(
                    analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, dtype=np.float32
                ),
            ),
            (
                "word",
                TfidfVectorizer(
                    analyzer="word",
                    ngram_range=(1, 1),
                    sublinear_tf=True,
                    token_pattern=r"(?u)\b\w+\b",
                    dtype=np.float32,
                ),
            ),
        ]
    )


def _l2(matrix: Any) -> Any:
    norms = np.sqrt(np.asarray(matrix.multiply(matrix).sum(axis=1)).ravel())
    norms[norms == 0] = 1.0
    from scipy.sparse import diags

    return diags(1.0 / norms) @ matrix


async def _signature(session: AsyncSession, kind: str, cap: int) -> tuple:
    if kind == "posts":
        row = (
            await session.execute(
                select(func.count(), func.max(Post.created_at), func.max(Post.edited_at)).where(
                    Post.status == "visible"
                )
            )
        ).one()
    else:
        row = (await session.execute(select(func.count(), func.max(Claim.created_at)))).one()
    return (kind, cap, derja.current_glossary().version, *row)


async def _rows(
    session: AsyncSession, kind: str, cap: int
) -> list[tuple[uuid.UUID, str, str, dict]]:
    """(id, title, full text, meta), newest first."""
    if kind == "posts":
        result = await session.execute(
            select(
                Post.id,
                Post.title,
                Post.body,
                Post.kind,
                Post.price,
                Post.currency,
                Post.community_id,
                Post.store_profile_id,
                Post.created_at,
            )
            .where(Post.status == "visible")
            .order_by(Post.created_at.desc())
            .limit(cap)
        )
        return [
            (
                r.id,
                r.title,
                f"{r.title}\n{r.body}",
                {
                    "post_kind": r.kind,
                    "price": float(r.price) if r.price is not None else None,
                    "currency": r.currency,
                    "community_id": str(r.community_id),
                    "store_profile_id": str(r.store_profile_id) if r.store_profile_id else None,
                    "created_at": r.created_at.isoformat(),
                },
            )
            for r in result
        ]
    result = await session.execute(
        select(
            Claim.id,
            Claim.title,
            ClaimEntry.text,
            Claim.status,
            Claim.visibility,
            Claim.claim_type_code,
            Claim.direction,
            Claim.target_cluster_id,
            Claim.created_at,
        )
        .join(ClaimEntry, and_(ClaimEntry.claim_id == Claim.id, ClaimEntry.entry_type == "opening"))
        .order_by(Claim.created_at.desc())
        .limit(cap)
    )
    return [
        (
            r.id,
            r.title,
            f"{r.title}\n{r.text}",
            {
                "status": r.status,
                "visibility": r.visibility,
                "claim_type_code": r.claim_type_code,
                "direction": r.direction,
                "target_cluster_id": str(r.target_cluster_id),
                "created_at": r.created_at.isoformat(),
            },
        )
        for r in result
    ]


def _build(signature: tuple, rows: list[tuple[uuid.UUID, str, str, dict]]) -> _Index:
    index = _Index(
        signature=signature,
        ids=[r[0] for r in rows],
        titles=[r[1] for r in rows],
        metas=[r[3] for r in rows],
    )
    texts = [derja.normalize_derja(r[2]) for r in rows]
    if any(texts):
        vec = _vectorizer()
        try:
            index.matrix = _l2(vec.fit_transform(texts).tocsr())
            index.vectorizer = vec
        except ValueError:  # empty vocabulary
            index.matrix = None
    index.kinds = np.array([m.get("post_kind") for m in index.metas], dtype=object)
    return index


async def _index(session: AsyncSession, kind: str) -> _Index:
    cap = int(await get_setting(session, "ai_similar_max_items"))
    signature = await _signature(session, kind, cap)
    current = _indexes.get(kind)
    if current is not None and current.signature == signature:
        return current
    lock = _locks.setdefault(kind, asyncio.Lock())
    async with lock:
        current = _indexes.get(kind)
        if current is None or current.signature != signature:
            rows = await _rows(session, kind, cap)
            current = await asyncio.to_thread(_build, signature, rows)
            _indexes[kind] = current
    return current


async def search(
    session: AsyncSession,
    kind: str,
    text: str,
    *,
    limit: int = 5,
    exclude_id: uuid.UUID | None = None,
    post_kind: str | None = None,
    min_score: float | None = None,
) -> list[SimilarItem]:
    if kind not in KINDS:
        raise ValueError(f"unknown kind: {kind}")
    index = await _index(session, kind)
    if index.vectorizer is None or index.matrix is None or not index.ids:
        return []
    query = derja.normalize_derja(text)
    if not query:
        return []
    if min_score is None:
        min_score = float(await get_setting(session, "ai_similar_min_score"))
    q = _l2(index.vectorizer.transform([query]).tocsr())
    scores = np.asarray((index.matrix @ q.T).todense()).ravel()
    if post_kind is not None:
        scores = np.where(index.kinds == post_kind, scores, -1.0)
    if exclude_id is not None and exclude_id in index.ids:
        scores[index.ids.index(exclude_id)] = -1.0
    k = max(1, min(limit, len(scores)))
    top = np.argpartition(-scores, k - 1)[:k]
    top = top[np.argsort(-scores[top])]
    return [
        SimilarItem(
            id=index.ids[i],
            score=round(float(scores[i]), 4),
            title=index.titles[i],
            meta=index.metas[i],
        )
        for i in top
        if scores[i] >= min_score
    ]


def reset() -> None:
    """Tests: forget the indexes."""
    _indexes.clear()
