import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_market_schemas import (
    MarketStoreRefOut,
    MarketWatchedStoreOut,
    MarketWatchEventOut,
    MarketWatchOut,
    MarketWatchProductOut,
)
from app.models.catalogue import Product, ProductEvent
from app.models.community import StoreFollow
from app.models.identity import Profile
from app.models.users import User
from app.services.catalogue.cards import money
from app.services.catalogue.visibility import public_clause
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.settings import get_setting
from app.services.store_market.common import int_setting, name_words, similarity, store_names
from app.services.store_market.prices import my_published_products

WATCHED_KINDS = (
    "published",
    "price_changed",
    "promo_started",
    "promo_ended",
    "back_in_stock",
    "sold_out",
)


def read_event(
    kind: str, data: dict[str, Any]
) -> tuple[str, Decimal | None, Decimal | None] | None:
    if kind == "published":
        return "added", None, None
    if kind == "price_changed":
        return "price_changed", money(data.get("old")), money(data.get("new"))
    if kind == "promo_started":
        return "price_changed", money(data.get("price")), money(data.get("promo_price"))
    if kind == "promo_ended" and data.get("reason") != "replaced":
        return "price_changed", money(data.get("promo_price")), money(data.get("price"))
    if kind in ("back_in_stock", "sold_out"):
        return kind, None, None
    return None


class WatchService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def watch(self, user: User) -> MarketWatchOut:
        ref = await require_my_verified_store(self.s, user)
        stores = await self._followed(user, ref)
        events = await self._events(ref, [s.profile_id for s in stores])
        return MarketWatchOut(stores=stores, events=events)

    async def _followed(self, user: User, ref: MyStoreRef) -> list[MarketWatchedStoreOut]:
        rows = (
            await self.s.execute(
                select(StoreFollow.profile_id, StoreFollow.created_at, Profile.current_handle)
                .join(Profile, Profile.id == StoreFollow.profile_id)
                .where(StoreFollow.user_id == user.id, StoreFollow.profile_id != ref.profile.id)
                .order_by(StoreFollow.created_at.desc(), StoreFollow.profile_id)
            )
        ).all()
        names = await store_names(self.s, {r[0] for r in rows})
        return [
            MarketWatchedStoreOut(
                profile_id=pid,
                name=names.get(pid, ("", None))[0] or handle or "",
                slug=names.get(pid, ("", None))[1],
                since=since,
            )
            for pid, since, handle in rows
        ]

    async def _events(
        self, ref: MyStoreRef, profile_ids: list[uuid.UUID]
    ) -> list[MarketWatchEventOut]:
        if not profile_ids:
            return []
        since = datetime.now(UTC) - timedelta(days=await int_setting(self.s, "store_watch_days"))
        cap = await int_setting(self.s, "store_watch_events_max")
        rows = (
            await self.s.execute(
                select(ProductEvent, Product.name, Product.category_code, Product.profile_id)
                .join(Product, Product.id == ProductEvent.product_id)
                .where(
                    Product.profile_id.in_(profile_ids),
                    public_clause(),
                    ProductEvent.kind.in_(WATCHED_KINDS),
                    ProductEvent.created_at >= since,
                )
                .order_by(ProductEvent.created_at.desc(), ProductEvent.id.desc())
                .limit(cap * 2)
            )
        ).all()
        mine = await my_published_products(self.s, ref)
        mine_words = [(p.id, p.category_code, name_words(p.name)) for p in mine]
        min_similarity = float(await get_setting(self.s, "close_products_min_similarity"))
        names = await store_names(self.s, {r[3] for r in rows})
        out: list[MarketWatchEventOut] = []
        for event, name, category, profile_id in rows:
            read = read_event(event.kind, event.data or {})
            if read is None:
                continue
            kind, before, after = read
            words = name_words(name)
            store_name, slug = names.get(profile_id, ("", None))
            out.append(
                MarketWatchEventOut(
                    store=MarketStoreRefOut(name=store_name, slug=slug),
                    product=MarketWatchProductOut(id=event.product_id, name=name),
                    kind=kind,
                    from_price=before,
                    to_price=after,
                    at=event.created_at,
                    close_to=[
                        pid
                        for pid, cat, mine_name in mine_words
                        if cat == category and similarity(mine_name, words) >= min_similarity
                    ],
                )
            )
            if len(out) >= cap:
                break
        return out
