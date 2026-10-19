import uuid
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.saved_alerts_schemas import (
    StoreWatchItemOut,
    StoreWatchNearestOut,
    StoreWatchOut,
    StoreWatchPricePointOut,
)
from app.models.catalogue import Product, ProductEvent
from app.models.community import Reaction
from app.models.users import User
from app.services.catalogue.cards import money
from app.services.catalogue.market import MarketService
from app.services.catalogue.visibility import public_clause
from app.services.my_store import require_my_verified_store
from app.services.saved_alerts.price_alerts import current_price
from app.services.settings import get_setting

OwnRow = tuple[uuid.UUID, str, str, Decimal, datetime]


def price_points(
    product: Product, changes: list[ProductEvent], promo_since: datetime | None, limit: int
) -> list[tuple[datetime, Decimal]]:
    came_online = product.published_at or product.created_at
    points: list[tuple[datetime, Decimal]] = []
    first = money(changes[0].data.get("old")) if changes else money(product.price)
    if first is not None:
        points.append((came_online, first))
    for event in changes:
        new = money(event.data.get("new"))
        if new is not None:
            points.append((event.created_at, new))
    now_price = current_price(product)
    if now_price is not None and (not points or points[-1][1] != now_price):
        points.append((promo_since or datetime.now(UTC), now_price))
    points.sort(key=lambda p: p[0])
    return points[-max(limit, 1) :]


def nearest(product: Product, own: list[OwnRow]) -> StoreWatchNearestOut | None:
    target = current_price(product)
    same = [o for o in own if o[2] == product.category_code]
    if target is None or not same:
        return None
    best = min(same, key=lambda o: (abs(o[3] - target), -o[4].timestamp(), str(o[0])))
    return StoreWatchNearestOut(id=best[0], name=best[1], price=best[3])


class WatchService:
    def __init__(self, session: AsyncSession, viewer: User, *, s3_public, bucket=None, redis=None):
        self.s = session
        self.viewer = viewer
        self.market = MarketService(
            session, viewer, s3_public=s3_public, bucket=bucket, redis=redis
        )

    async def watch(self) -> StoreWatchOut:
        ref = await require_my_verified_store(self.s, self.viewer)
        cap = max(int(await get_setting(self.s, "saved_watch_max_items")), 0)
        products = list(
            await self.s.scalars(
                select(Product)
                .join(
                    Reaction,
                    (Reaction.target_id == Product.id)
                    & (Reaction.target_type == "product")
                    & (Reaction.kind == "save")
                    & (Reaction.user_id == self.viewer.id),
                )
                .where(Product.profile_id != ref.profile.id, public_clause())
                .order_by(Reaction.created_at.desc(), Product.id.desc())
                .limit(cap)
            )
        )
        if not products:
            return StoreWatchOut(items=[])
        events = await self.s.scalars(
            select(ProductEvent)
            .where(
                ProductEvent.product_id.in_([p.id for p in products]),
                ProductEvent.kind.in_(("price_changed", "promo_started")),
            )
            .order_by(ProductEvent.created_at, ProductEvent.id)
        )
        changes: dict[uuid.UUID, list[ProductEvent]] = defaultdict(list)
        promo_since: dict[uuid.UUID, datetime] = {}
        for e in events:
            if e.kind == "price_changed":
                changes[e.product_id].append(e)
            else:
                promo_since[e.product_id] = e.created_at
        own: list[OwnRow] = []
        for p in await self.s.scalars(
            select(Product).where(Product.profile_id == ref.profile.id, public_clause())
        ):
            price = current_price(p)
            if price is not None:
                own.append((p.id, p.name, p.category_code, price, p.published_at or p.created_at))
        limit = int(await get_setting(self.s, "saved_watch_history_max"))
        cards = {c.id: c for c in await self.market.cards_for(products)}
        return StoreWatchOut(
            items=[
                StoreWatchItemOut(
                    product=cards[p.id],
                    price_history=[
                        StoreWatchPricePointOut(at=at, price=price)
                        for at, price in price_points(
                            p, changes[p.id], promo_since.get(p.id), limit
                        )
                    ],
                    nearest_own=nearest(p, own),
                )
                for p in products
                if p.id in cards
            ]
        )
