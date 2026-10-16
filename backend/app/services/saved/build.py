"""The page's items: for a page of saved things, the card of each (the Marché card, the post card,
the public dispute card, the store line, the saved search) and what changed on it since the member
last looked (SAV-2), in batch: one query per kind of data, never one per item.

Every card is the live one the rest of the app shows (today's price and stock; a dispute only
through its public, masked card). A thing that is not shown any more (a product off sale, a hidden
post, a dispute that left the public list) keeps its place with `available: false` and no card, so
the member can still take it off. Facts only: a price "dropped", never "a good deal".
"""

import uuid
from collections import defaultdict
from collections.abc import AsyncIterator
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.public_disputes import DisputeCardOut
from app.api.v1.saved_schemas import (
    SavedItemAnyOut,
    SavedItemDisputeChangesOut,
    SavedItemDisputeOut,
    SavedItemPostChangesOut,
    SavedItemPostOut,
    SavedItemProductChangesOut,
    SavedItemProductOut,
    SavedItemSearchChangesOut,
    SavedItemSearchOut,
    SavedItemStateChangeOut,
    SavedItemStoreChangesOut,
    SavedItemStoreOut,
    SavedLineSearchOut,
    SavedLineStoreOut,
)
from app.core.crypto import IdentifierCrypto
from app.models.catalogue import Product, ProductEvent
from app.models.claims import Claim, ClaimEntry
from app.models.community import Comment, Post
from app.models.identity import Profile
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.catalogue.cards import MarketCards, money, reader_governorate
from app.services.catalogue.visibility import promo_is_live, public_clause
from app.services.community.present import Presenter
from app.services.native_store import verification_kinds
from app.services.public_disputes import PARTY_ROLES, PublicDisputes, public_state, published_at
from app.services.saved.common import Ref
from app.services.saved.unseen import Unseen
from app.services.settings import get_setting


def state_at(claim: Claim, at: datetime) -> str | None:
    """The public state a dispute had at a moment (the public state is a function of the dates its
    checks and its review were done), None when it was not public yet."""
    if claim.reviewed_by is not None and claim.reviewed_at is not None and claim.reviewed_at <= at:
        return "verified"
    if claim.fast_tracked_at is not None and claim.fast_tracked_at <= at:
        return "final_review"
    if claim.unverified_published_at is not None and claim.unverified_published_at <= at:
        return "unverified"
    if (
        claim.reviewed_by is None
        and claim.fast_tracked_at is None
        and claim.unverified_published_at is None
        and published_at(claim) <= at
    ):
        return "verified"  # published by a moderator's approval, before the automatic states
    return None


class ItemBuilder:
    def __init__(
        self,
        session: AsyncSession,
        user: User,
        unseen: Unseen,
        *,
        s3_public,
        bucket: str | None,
        redis,
        crypto: IdentifierCrypto,
    ):
        self.s = session
        self.user = user
        self.unseen = unseen
        self.s3_public = s3_public
        self.bucket = bucket
        self.redis = redis
        self.crypto = crypto

    async def build(self, refs: list[Ref]) -> list[SavedItemAnyOut]:
        """The items of these saved things, in the same order."""
        by_type: dict[str, list[Ref]] = defaultdict(list)
        for ref in refs:
            by_type[ref.type].append(ref)
        handlers = {
            "product": self._products,
            "post": self._posts,
            "dispute": self._disputes,
            "store": self._stores,
            "search": self._searches,
        }
        made: dict[str, SavedItemAnyOut] = {}
        for type_, group in by_type.items():
            async for ref, item in handlers[type_](group):
                made[ref.key] = item
        return [made[r.key] for r in refs]

    def _base(self, ref: Ref, available: bool) -> dict:
        return {
            "key": ref.key,
            "saved_at": ref.saved_at,
            "list_id": ref.list_id,
            "note": ref.note,
            "unseen": self.unseen.has(ref.type, ref.target_id),
            "available": available,
        }

    # ---------- products ----------

    async def _products(self, refs: list[Ref]) -> AsyncIterator[tuple[Ref, SavedItemAnyOut]]:
        ids = [r.target_id for r in refs]
        rows = {p.id: p for p in await self.s.scalars(select(Product).where(Product.id.in_(ids)))}
        public = set(
            await self.s.scalars(select(Product.id).where(Product.id.in_(ids), public_clause()))
        )
        cards = MarketCards(
            self.s,
            self.user,
            s3_public=self.s3_public,
            bucket=self.bucket,
            redis=self.redis,
            governorate=await reader_governorate(self.s, self.user),
        )
        shown = {c.id: c for c in await cards.cards([rows[i] for i in ids if i in public])}
        variants = await cards.live_variants(list(shown))
        low = int(await get_setting(self.s, "product_low_stock"))
        back: dict[uuid.UUID, list[datetime]] = defaultdict(list)
        since = min(r.baseline for r in refs)
        for pid, at in await self.s.execute(
            select(ProductEvent.product_id, ProductEvent.created_at).where(
                ProductEvent.product_id.in_(ids),
                ProductEvent.kind == "back_in_stock",
                ProductEvent.created_at > since,
            )
        ):
            back[pid].append(at)
        for ref in refs:
            card, product = shown.get(ref.target_id), rows.get(ref.target_id)
            if card is None or product is None:
                changes = SavedItemProductChangesOut(
                    price_now=None,
                    price_at_save=ref.price_at_save,
                    dropped_by=None,
                    back_in_stock=False,
                    sold_out=False,
                    low_stock=False,
                    off_sale=True,
                )
            else:
                now = money(product.promo_price if promo_is_live(product) else product.price)
                before = ref.price_at_save
                stock = sum(v.stock for v in variants.get(product.id, []))
                changes = SavedItemProductChangesOut(
                    price_now=now,
                    price_at_save=before,
                    dropped_by=(before - now)
                    if before is not None and now is not None and now < before
                    else None,
                    back_in_stock=not card.sold_out
                    and any(at > ref.baseline for at in back.get(product.id, [])),
                    sold_out=card.sold_out,
                    low_stock=0 < stock <= low,
                    off_sale=False,
                )
            yield (
                ref,
                SavedItemProductOut(
                    **self._base(ref, card is not None),
                    type="product",
                    item=card,
                    changes=changes,
                    alert_price=ref.alert_price,
                ),
            )

    # ---------- posts ----------

    async def _posts(self, refs: list[Ref]) -> AsyncIterator[tuple[Ref, SavedItemAnyOut]]:
        ids = [r.target_id for r in refs]
        rows = {p.id: p for p in await self.s.scalars(select(Post).where(Post.id.in_(ids)))}
        visible = [rows[i] for i in ids if i in rows and rows[i].status == "visible"]
        presenter = Presenter(self.s, self.user, s3_public=self.s3_public, bucket=self.bucket)
        cards = {c.id: c for c in await presenter.post_cards(visible)}
        comments: dict[uuid.UUID, list[datetime]] = defaultdict(list)
        since = min(r.baseline for r in refs)
        for post_id, at in await self.s.execute(
            select(Comment.post_id, Comment.created_at).where(
                Comment.post_id.in_(ids),
                Comment.status == "visible",
                Comment.author_user_id != self.user.id,
                Comment.created_at > since,
            )
        ):
            comments[post_id].append(at)
        for ref in refs:
            card = cards.get(ref.target_id)
            new = sum(1 for at in comments.get(ref.target_id, []) if at > ref.baseline)
            yield (
                ref,
                SavedItemPostOut(
                    **self._base(ref, card is not None),
                    type="post",
                    item=card,
                    changes=SavedItemPostChangesOut(new_comments=new if card else 0),
                ),
            )

    # ---------- disputes ----------

    async def _disputes(self, refs: list[Ref]) -> AsyncIterator[tuple[Ref, SavedItemAnyOut]]:
        ids = [r.target_id for r in refs]
        cards = await PublicDisputes(self.s, self.crypto).cards_of(ids, self.user)
        claims = {c.id: c for c in await self.s.scalars(select(Claim).where(Claim.id.in_(ids)))}
        turns: dict[uuid.UUID, list[datetime]] = defaultdict(list)
        since = min(r.baseline for r in refs)
        for claim_id, at in await self.s.execute(
            select(ClaimEntry.claim_id, ClaimEntry.created_at).where(
                ClaimEntry.claim_id.in_(ids),
                ClaimEntry.status == "visible",
                ClaimEntry.role.in_(PARTY_ROLES),
                ClaimEntry.created_at > since,
            )
        ):
            turns[claim_id].append(at)
        for ref in refs:
            card, claim = cards.get(ref.target_id), claims.get(ref.target_id)
            changes = SavedItemDisputeChangesOut(state_changed=None, new_turns=0, outcome_set=False)
            if card is not None and claim is not None:
                now, then = public_state(claim), state_at(claim, ref.baseline)
                changes = SavedItemDisputeChangesOut(
                    state_changed=SavedItemStateChangeOut(from_=then, to=now)  # type: ignore[arg-type]
                    if now is not None and now != then
                    else None,
                    new_turns=sum(1 for at in turns.get(ref.target_id, []) if at > ref.baseline),
                    outcome_set=claim.outcome_set_at is not None
                    and claim.outcome_set_at > ref.baseline,
                )
            yield (
                ref,
                SavedItemDisputeOut(
                    **self._base(ref, card is not None),
                    type="dispute",
                    item=DisputeCardOut.model_validate(card) if card is not None else None,
                    changes=changes,
                ),
            )

    # ---------- stores ----------

    async def _stores(self, refs: list[Ref]) -> AsyncIterator[tuple[Ref, SavedItemAnyOut]]:
        ids = [r.target_id for r in refs]
        profiles = {
            p.id: p for p in await self.s.scalars(select(Profile).where(Profile.id.in_(ids)))
        }
        details = {
            d.profile_id: d
            for d in await self.s.scalars(
                select(StoreDetails).where(StoreDetails.profile_id.in_(ids))
            )
        }
        kinds = await verification_kinds(self.s, ids)
        since = min(r.baseline for r in refs)
        products: dict[uuid.UUID, list[datetime]] = defaultdict(list)
        for profile_id, at in await self.s.execute(
            select(Product.profile_id, Product.published_at).where(
                Product.profile_id.in_(ids), public_clause(), Product.published_at > since
            )
        ):
            products[profile_id].append(at)
        posts: dict[uuid.UUID, list[datetime]] = defaultdict(list)
        for profile_id, at in await self.s.execute(
            select(Post.store_profile_id, Post.created_at).where(
                Post.store_profile_id.in_(ids), Post.status == "visible", Post.created_at > since
            )
        ):
            posts[profile_id].append(at)
        for ref in refs:
            profile, detail = profiles.get(ref.target_id), details.get(ref.target_id)
            line = None
            if profile is not None:
                line = SavedLineStoreOut(
                    profile_id=profile.id,
                    name=(detail.name if detail and detail.name else None)
                    or profile.current_handle
                    or profile.url,
                    slug=detail.slug if detail else None,
                    verification_kind=kinds.get(profile.id),  # type: ignore[arg-type]
                )
            yield (
                ref,
                SavedItemStoreOut(
                    **self._base(ref, line is not None),
                    type="store",
                    item=line,
                    changes=SavedItemStoreChangesOut(
                        new_products=sum(
                            1 for a in products.get(ref.target_id, []) if a > ref.baseline
                        ),
                        new_posts=sum(1 for a in posts.get(ref.target_id, []) if a > ref.baseline),
                    ),
                ),
            )

    # ---------- searches ----------

    async def _searches(self, refs: list[Ref]) -> AsyncIterator[tuple[Ref, SavedItemAnyOut]]:
        for ref in refs:
            search = ref.search
            yield (
                ref,
                SavedItemSearchOut(
                    **self._base(ref, True),
                    type="search",
                    item=SavedLineSearchOut(
                        id=search.id,
                        name=search.name,
                        query=search.query,
                        last_count=search.last_count,
                    ),
                    changes=SavedItemSearchChangesOut(
                        new_results=self.unseen.search_new.get(search.id, 0)
                    ),
                    alert_new=bool(search.alert_new),
                ),
            )
