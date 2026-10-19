import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product
from app.models.community import StoreFollow
from app.models.images import Notification
from app.models.users import User
from app.services.catalogue.visibility import public_clause
from app.services.inbox import notify_user

KIND = "store.new_product"


async def notify_new_product(
    session: AsyncSession, profile_id: uuid.UUID, product_id: uuid.UUID
) -> int:
    shown = await session.scalar(
        select(Product.id).where(
            Product.id == product_id, Product.profile_id == profile_id, public_clause()
        )
    )
    if shown is None:
        return 0
    already = set(
        await session.scalars(
            select(Notification.user_id).where(
                Notification.kind == KIND,
                Notification.payload["product_id"].astext == str(product_id),
            )
        )
    )
    followers = await session.scalars(
        select(StoreFollow.user_id)
        .join(User, User.id == StoreFollow.user_id)
        .where(
            StoreFollow.profile_id == profile_id,
            StoreFollow.notify_products.is_(True),
            User.status == "active",
        )
        .order_by(StoreFollow.created_at, StoreFollow.id)
    )
    told = 0
    for user_id in followers:
        if user_id in already:
            continue
        await notify_user(
            session,
            user_id,
            KIND,
            {"profile_id": str(profile_id), "product_id": str(product_id)},
        )
        told += 1
    await session.flush()
    return told
