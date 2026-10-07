"""The Marché's right column, for the signed-in reader alone (section 9c, `home-desktop`): the last
questions she asked under products ("Mes questions") and the last products she opened ("Vus
récemment").

Both are her own: the questions are her own comments; the products come from `product_views` rows
with her own viewer key (`views.Viewer`, the account's keyed hash) where the window was opened. Only
products the Marché shows now are listed, and nothing here says who else looked at anything.
"""

import uuid

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_schemas import (
    MarketSideOut,
    MarketSideProductOut,
    MarketSideQuestionOut,
    MarketSideStoreOut,
)
from app.models.catalogue import Product, ProductComment, ProductView
from app.models.users import User
from app.services.catalogue.cards import MarketCards, reader_governorate
from app.services.catalogue.visibility import public_clause
from app.services.settings import get_setting
from app.services.store_analysis.views import Viewer


class MarketSideService:
    def __init__(self, session: AsyncSession, user: User, cards: MarketCards):
        self.s = session
        self.user = user
        self.cards = cards

    async def get(self) -> MarketSideOut:
        self.cards.governorate = await reader_governorate(self.s, self.user)
        return MarketSideOut(
            questions=await self._questions(
                int(await get_setting(self.s, "market_side_questions"))
            ),
            recent=await self._recent(int(await get_setting(self.s, "market_side_recent"))),
        )

    async def _questions(self, limit: int) -> list[MarketSideQuestionOut]:
        """My last questions (top-level, still visible) under products the Marché shows."""
        reply = ProductComment.__table__.alias("reply")
        answered = exists().where(
            reply.c.parent_id == ProductComment.id,
            reply.c.store_profile_id.is_not(None),
            reply.c.status == "visible",
            reply.c.removed_at.is_(None),
        )
        rows = (
            await self.s.execute(
                select(ProductComment, Product, answered.label("answered"))
                .join(Product, Product.id == ProductComment.product_id)
                .where(
                    ProductComment.author_user_id == self.user.id,
                    ProductComment.kind == "question",
                    ProductComment.parent_id.is_(None),
                    ProductComment.status == "visible",
                    ProductComment.removed_at.is_(None),
                    public_clause(),
                )
                .order_by(ProductComment.created_at.desc(), ProductComment.id.desc())
                .limit(max(limit, 0))
            )
        ).all()
        stores = await self.cards.stores(product.profile_id for _, product, _ in rows)
        return [
            MarketSideQuestionOut(
                product=MarketSideProductOut(
                    id=product.id,
                    name=product.name,
                    store=MarketSideStoreOut(
                        name=stores[product.profile_id].name, slug=stores[product.profile_id].slug
                    ),
                ),
                asked_at=comment.created_at,
                answered=bool(is_answered),
            )
            for comment, product, is_answered in rows
            if product.profile_id in stores
        ]

    async def _recent(self, limit: int) -> list:
        """The last distinct products I opened, newest first, as cards (published ones only)."""
        key = Viewer(self.user, None, "", "").key()
        last = func.max(ProductView.created_at)
        found = (
            await self.s.execute(
                select(ProductView.product_id, last)
                .join(Product, Product.id == ProductView.product_id)
                .where(ProductView.viewer_key == key, ProductView.opened.is_(True), public_clause())
                .group_by(ProductView.product_id)
                .order_by(last.desc(), ProductView.product_id.desc())
                .limit(max(limit, 0))
            )
        ).all()
        ids: list[uuid.UUID] = [pid for pid, _ in found]
        if not ids:
            return []
        products = {
            p.id: p for p in await self.s.scalars(select(Product).where(Product.id.in_(ids)))
        }
        return await self.cards.cards([products[i] for i in ids if i in products])
