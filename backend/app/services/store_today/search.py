"""`GET /me/store/search?q=`: the search bar of "Ma boutique" (build map DSH-2).

Two short lists of the store's own things: its orders by reference (or part of it) and its products
by name or hashtag. A query that looks like a phone number searches nothing (an empty answer, not an
error): numbers are checked in Vérifier, never found through an order. The buyer's nickname, phone
and address are not searched and not shown.
"""

import uuid
from collections import defaultdict

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_today_schemas import (
    StoreSearchOrderOut,
    StoreSearchOut,
    StoreSearchProductOut,
)
from app.core.errors import ValidationFailedError
from app.models.catalogue import Product
from app.models.commerce import Order, OrderLine
from app.models.users import User
from app.services.catalogue.hashtags import hashtag_key
from app.services.catalogue.visibility import has_hashtag, price_now
from app.services.community.filters import find_phone_numbers
from app.services.my_store import require_my_verified_store
from app.services.settings import get_setting

SEPARATORS = " +-.()/"


def looks_like_phone(query: str) -> bool:
    """A number the platform would recognise, or a long run of digits with no letter (a short
    run can still be the end of an order reference)."""
    if find_phone_numbers(query):
        return True
    bare = "".join(ch for ch in query if ch not in SEPARATORS)
    return len(bare) >= 7 and bare.isdigit()


def _like(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


class StoreSearchService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def search(self, user: User, q: str) -> StoreSearchOut:
        """`404 no_store`, `403 store_not_verified`, `422 query_too_short`."""
        ref = await require_my_verified_store(self.s, user)
        pid = ref.profile.id
        query = " ".join(q.split())
        if len(query) < int(await get_setting(self.s, "store_search_min_chars")):
            raise ValidationFailedError("type at least 2 characters", code="query_too_short")
        if looks_like_phone(query):
            return StoreSearchOut(orders=[], products=[])
        size = int(await get_setting(self.s, "store_search_results"))
        return StoreSearchOut(
            orders=await self._orders(pid, query, size),
            products=await self._products(pid, query, size),
        )

    async def _orders(self, pid: uuid.UUID, query: str, size: int) -> list[StoreSearchOrderOut]:
        orders = list(
            await self.s.scalars(
                select(Order)
                .where(
                    Order.store_profile_id == pid,
                    Order.reference.ilike(_like(query), escape="\\"),
                )
                .order_by(Order.created_at.desc(), Order.id.desc())
                .limit(size)
            )
        )
        first: dict[uuid.UUID, str] = {}
        market = [o.id for o in orders if o.source == "market"]
        if market:
            seen: dict[uuid.UUID, list[str]] = defaultdict(list)
            for order_id, name in await self.s.execute(
                select(OrderLine.order_id, OrderLine.name)
                .where(OrderLine.order_id.in_(market))
                .order_by(OrderLine.order_id, OrderLine.id)
            ):
                seen[order_id].append(name)
            first = {order_id: names[0] for order_id, names in seen.items()}
        out = []
        for o in orders:
            if o.source == "market":
                name = first.get(o.id)
            else:  # an order-book order keeps its lines as typed
                name = str(o.items[0].get("name", "")) if o.items else None
            out.append(
                StoreSearchOrderOut(
                    id=o.id,
                    reference=o.reference,
                    status=o.status,
                    first_product_name=name or None,
                    created_at=o.created_at,
                )
            )
        return out

    async def _products(self, pid: uuid.UUID, query: str, size: int) -> list[StoreSearchProductOut]:
        match = Product.name.ilike(_like(query), escape="\\")
        key = hashtag_key(query)
        if key:
            match = or_(match, has_hashtag(key))
        rows = (
            await self.s.execute(
                select(Product.id, Product.name, Product.status, price_now())
                .where(Product.profile_id == pid, Product.removed_at.is_(None), match)
                .order_by(func.lower(Product.name), Product.id)
                .limit(size)
            )
        ).all()
        return [
            StoreSearchProductOut(id=i, name=name, status=status, price=price)
            for i, name, status, price in rows
        ]
