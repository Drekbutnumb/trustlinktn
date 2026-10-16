"""Chez vous (SAV-4): how many times a verified store's own products were saved this week, and the
week before (the band's change).

Counts only, never who: the answer holds totals and a count per product, no account, no list of
people (buyers are never listed or ranked). The week is the last 7 Tunis days, today included
(`community/week.py`). A save of the store's own account is not counted. Only a verified store
(`404 no_store`, `403 store_not_verified`).
"""

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.saved_alerts_schemas import StoreSavesWeekOut, StoreSavesWeekProductOut
from app.models.catalogue import Product
from app.models.community import Reaction
from app.models.users import User
from app.services.community.week import WEEK_DAYS, week_start
from app.services.my_store import require_my_verified_store
from app.services.settings import get_setting


async def saves_this_week(session: AsyncSession, user: User) -> StoreSavesWeekOut:
    ref = await require_my_verified_store(session, user)
    first, start = week_start()
    saves = func.count(Reaction.id)
    rows = (
        await session.execute(
            select(Product.id, Product.name, saves)
            .join(
                Reaction,
                (Reaction.target_id == Product.id)
                & (Reaction.target_type == "product")
                & (Reaction.kind == "save")
                & (Reaction.created_at >= start)
                & (Reaction.user_id != user.id),
            )
            .where(Product.profile_id == ref.profile.id, Product.removed_at.is_(None))
            .group_by(Product.id, Product.name)
            .order_by(saves.desc(), Product.name, Product.id)
        )
    ).all()
    cap = max(int(await get_setting(session, "saved_saves_week_products_max")), 0)
    # The 7 Tunis days before this week, counted the same way: "+9" on the band is a difference
    # of two counts, never who.
    before = start - timedelta(days=WEEK_DAYS)
    previous = await session.scalar(
        select(func.count(Reaction.id))
        .join(Product, Product.id == Reaction.target_id)
        .where(
            Reaction.target_type == "product",
            Reaction.kind == "save",
            Reaction.created_at >= before,
            Reaction.created_at < start,
            Reaction.user_id != user.id,
            Product.profile_id == ref.profile.id,
            Product.removed_at.is_(None),
        )
    )
    return StoreSavesWeekOut(
        week_start=first,
        saves=sum(r[2] for r in rows),
        saves_previous_week=int(previous or 0),
        by_product=[
            StoreSavesWeekProductOut(product_id=r[0], name=r[1], saves=r[2]) for r in rows[:cap]
        ],
    )
