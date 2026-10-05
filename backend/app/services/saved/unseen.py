"""What changed since the member last looked (SAV-2): the one rule behind the strip "Depuis votre
dernière visite", each item's `unseen` and the menu badge (`saved_unseen` of `GET /me/counters`).

A thing is unseen when something happened to it after its baseline: the last look (`seen_at`), else
the day it was saved.
- product: its price moved, a promotion started or ended, it sold out or came back, or it was taken
  off sale (`PRODUCT_NEWS`, the product's own history); a product off sale and never looked at since
  also counts;
- post: a visible comment by someone else;
- dispute: an entry of either side, an outcome, or a new public state (Non vérifié, Revue finale,
  Vérifié);
- store: a product online for the first time, or a post, since;
- search: products published since that match it (`count_results`).
Facts only: a price going up is news like a price going down. Everything is one query per kind (a
search costs one count), so the badge is cheap to read on every page.
"""

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product, ProductEvent
from app.models.claims import Claim, ClaimEntry, DisputeFollow
from app.models.community import Comment, Post, Reaction, StoreFollow
from app.models.saved import SavedDetail, SavedSearch
from app.services.catalogue.market import Filters, filter_clauses
from app.services.catalogue.search import Vocab, load_vocab, parse_query
from app.services.catalogue.visibility import public_clause
from app.services.public_disputes import PARTY_ROLES, listed_sql
from app.services.saved.common import PRODUCT_NEWS


@dataclass
class Unseen:
    ids: dict[str, set[uuid.UUID]] = field(default_factory=dict)
    search_new: dict[uuid.UUID, int] = field(default_factory=dict)  # saved search -> new results

    def has(self, type_: str, target_id: uuid.UUID) -> bool:
        if type_ == "search":
            return self.search_new.get(target_id, 0) > 0
        return target_id in self.ids.get(type_, set())

    @property
    def total(self) -> int:
        return sum(len(v) for v in self.ids.values()) + sum(
            1 for n in self.search_new.values() if n > 0
        )


def _detail_on(user_col, type_: str, id_col, saved_col):
    """The live detail row of a save (one made before the save belongs to an earlier one)."""
    return and_(
        SavedDetail.user_id == user_col,
        SavedDetail.target_type == type_,
        SavedDetail.target_id == id_col,
        SavedDetail.created_at >= saved_col,
    )


async def _ids(session: AsyncSession, stmt) -> set[uuid.UUID]:
    return set(await session.scalars(stmt))


async def products(session: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    base = func.coalesce(SavedDetail.seen_at, Reaction.created_at)
    news = exists().where(
        ProductEvent.product_id == Reaction.target_id,
        ProductEvent.kind.in_(PRODUCT_NEWS),
        ProductEvent.created_at > base,
    )
    shown = exists().where(Product.id == Reaction.target_id, public_clause())
    gone = and_(SavedDetail.seen_at.is_(None), ~shown)
    return await _ids(
        session,
        select(Reaction.target_id)
        .select_from(Reaction)
        .outerjoin(
            SavedDetail,
            _detail_on(Reaction.user_id, "product", Reaction.target_id, Reaction.created_at),
        )
        .where(
            Reaction.user_id == user_id,
            Reaction.target_type == "product",
            Reaction.kind == "save",
            or_(news, gone),
        ),
    )


async def posts(session: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    base = func.coalesce(SavedDetail.seen_at, Reaction.created_at)
    news = exists().where(
        Comment.post_id == Reaction.target_id,
        Comment.status == "visible",
        Comment.author_user_id != user_id,
        Comment.created_at > base,
    )
    return await _ids(
        session,
        select(Reaction.target_id)
        .select_from(Reaction)
        .outerjoin(
            SavedDetail,
            _detail_on(Reaction.user_id, "post", Reaction.target_id, Reaction.created_at),
        )
        .where(
            Reaction.user_id == user_id,
            Reaction.target_type == "post",
            Reaction.kind == "save",
            exists().where(Post.id == Reaction.target_id, Post.status == "visible"),
            news,
        ),
    )


async def disputes(session: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    base = func.coalesce(SavedDetail.seen_at, DisputeFollow.created_at)
    entry = exists().where(
        ClaimEntry.claim_id == Claim.id,
        ClaimEntry.status == "visible",
        ClaimEntry.role.in_(PARTY_ROLES),
        ClaimEntry.created_at > base,
    )
    moved = or_(
        entry,
        Claim.outcome_set_at > base,
        Claim.unverified_published_at > base,
        Claim.fast_tracked_at > base,
        Claim.reviewed_at > base,
    )
    return await _ids(
        session,
        select(DisputeFollow.claim_id)
        .select_from(DisputeFollow)
        .join(Claim, Claim.id == DisputeFollow.claim_id)
        .outerjoin(
            SavedDetail,
            _detail_on(
                DisputeFollow.user_id, "dispute", DisputeFollow.claim_id, DisputeFollow.created_at
            ),
        )
        .where(
            DisputeFollow.user_id == user_id,
            DisputeFollow.removed_at.is_(None),
            listed_sql(),
            moved,
        ),
    )


async def stores(session: AsyncSession, user_id: uuid.UUID) -> set[uuid.UUID]:
    base = func.coalesce(SavedDetail.seen_at, StoreFollow.created_at)
    new_product = exists().where(
        Product.profile_id == StoreFollow.profile_id, public_clause(), Product.published_at > base
    )
    new_post = exists().where(
        Post.store_profile_id == StoreFollow.profile_id,
        Post.status == "visible",
        Post.created_at > base,
    )
    return await _ids(
        session,
        select(StoreFollow.profile_id)
        .select_from(StoreFollow)
        .outerjoin(
            SavedDetail,
            _detail_on(
                StoreFollow.user_id, "store", StoreFollow.profile_id, StoreFollow.created_at
            ),
        )
        .where(StoreFollow.user_id == user_id, or_(new_product, new_post)),
    )


# ---------- searches ----------


def _decimal(value: Any) -> Decimal | None:
    try:
        return None if value in (None, "") else Decimal(str(value))
    except InvalidOperation:
        return None


async def count_results(
    session: AsyncSession, vocab: Vocab, query: dict[str, Any], since: datetime | None = None
) -> int:
    """How many products on the Marché match a saved search (its words and filters, read the way
    the Marché reads them), published after `since` when given."""
    parsed = parse_query(str(query.get("q") or ""), vocab)
    u = parsed.understood
    words = Filters(price_min=u.price_min, price_max=u.price_max, size=u.size, words=parsed.words)
    asked = Filters(
        category=query.get("category") or None,
        price_min=_decimal(query.get("price_min")),
        price_max=_decimal(query.get("price_max")),
    )
    stmt = (
        select(func.count())
        .select_from(Product)
        .where(public_clause(), *await filter_clauses(session, words.merged(asked)))
    )
    if since is not None:
        stmt = stmt.where(Product.published_at > since)
    return int(await session.scalar(stmt) or 0)


async def searches(session: AsyncSession, user_id: uuid.UUID) -> dict[uuid.UUID, int]:
    """Each saved search -> products published since its last look that match it."""
    rows = list(
        await session.scalars(
            select(SavedSearch).where(
                SavedSearch.user_id == user_id, SavedSearch.removed_at.is_(None)
            )
        )
    )
    if not rows:
        return {}
    vocab = await load_vocab(session)
    return {
        s.id: await count_results(session, vocab, s.query, s.last_seen_at or s.created_at)
        for s in rows
    }


async def compute(session: AsyncSession, user_id: uuid.UUID) -> Unseen:
    return Unseen(
        ids={
            "product": await products(session, user_id),
            "post": await posts(session, user_id),
            "dispute": await disputes(session, user_id),
            "store": await stores(session, user_id),
        },
        search_new=await searches(session, user_id),
    )


async def count(session: AsyncSession, user_id: uuid.UUID) -> int:
    """The menu badge: how many saved things changed since the member last looked."""
    return (await compute(session, user_id)).total
