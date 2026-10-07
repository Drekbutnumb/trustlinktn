"""The store's morning summary (`store.daily_summary`, build map ACC-8).

Once a day, at `store_daily_summary_hour` (Tunis time), the owner of every open or paused store
that kept `daily_summary` on gets one notification with four numbers, only when at least one is
above 0:
- `orders_to_confirm`: orders (placed on the Marché or recorded in the order book) not confirmed
  or declined yet;
- `parcels_to_hand_over`: confirmed orders, Marché or order book, not shipped yet;
- `questions_unanswered`: visible questions under its products it has not answered;
- `low_stock`: its published products with a variant that has only a few left
  (`product_low_stock`, "plus que 2") but not none.
Numbers and ids only (the app words it, facts only). The kind is in the store group `orders` of
`preferences/data/notification_groups.json`, so the owner switches it where she switches the
orders; outside the app it has its own sentence ("your morning summary: N orders to confirm, N
parcels to hand over"), the two order numbers going with the message. One summary per store and
per day: a second run the same day tells nobody again.
"""

import uuid
from datetime import datetime

from sqlalchemy import and_, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.catalogue import Product, ProductComment, ProductVariant
from app.models.commerce import Order
from app.models.images import Notification
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.services.inbox import notify_user
from app.services.settings import get_setting

KIND = "store.daily_summary"
SUMMARISED = ("open", "paused")  # a closed store or one in preparation gets none


async def _counts(session: AsyncSession, profile_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict]:
    """The four numbers of each store (zeros included)."""
    out = {
        pid: {
            "orders_to_confirm": 0,
            "parcels_to_hand_over": 0,
            "questions_unanswered": 0,
            "low_stock": 0,
        }
        for pid in profile_ids
    }
    if not profile_ids:
        return out
    # Marché orders and order-book orders alike (an order the store recorded waits too).
    waiting = await session.execute(
        select(Order.store_profile_id, Order.status, func.count())
        .where(
            Order.store_profile_id.in_(profile_ids),
            Order.status.in_(("pending_confirmation", "confirmed")),
        )
        .group_by(Order.store_profile_id, Order.status)
    )
    for pid, status, n in waiting:
        key = "orders_to_confirm" if status == "pending_confirmation" else "parcels_to_hand_over"
        out[pid][key] = n

    answer = ProductComment.__table__.alias("answer")
    unanswered = await session.execute(
        select(Product.profile_id, func.count(ProductComment.id))
        .join(Product, Product.id == ProductComment.product_id)
        .where(
            Product.profile_id.in_(profile_ids),
            Product.removed_at.is_(None),
            ProductComment.kind == "question",
            ProductComment.parent_id.is_(None),
            ProductComment.status == "visible",
            ~exists().where(
                answer.c.parent_id == ProductComment.id,
                answer.c.store_profile_id == Product.profile_id,
                answer.c.status != "removed",
            ),
        )
        .group_by(Product.profile_id)
    )
    for pid, n in unanswered:
        out[pid]["questions_unanswered"] = n

    low = int(await get_setting(session, "product_low_stock"))
    short = await session.execute(
        select(Product.profile_id, func.count(func.distinct(Product.id)))
        .join(ProductVariant, ProductVariant.product_id == Product.id)
        .where(
            Product.profile_id.in_(profile_ids),
            Product.status == "published",
            Product.removed_at.is_(None),
            ProductVariant.removed_at.is_(None),
            and_(ProductVariant.stock > 0, ProductVariant.stock <= low),
        )
        .group_by(Product.profile_id)
    )
    for pid, n in short:
        out[pid]["low_stock"] = n
    return out


async def run_daily_summary(
    session: AsyncSession, *, now: datetime | None = None, force: bool = False
) -> int:
    """Tells the owners their summary (no commit). Only at `store_daily_summary_hour` Tunis time
    unless `force`. Returns how many summaries were written."""
    local = (now or datetime.now(TUNIS)).astimezone(TUNIS)
    if not force and local.hour != int(await get_setting(session, "store_daily_summary_hour")):
        return 0
    today = local.date().isoformat()
    owners = (
        await session.execute(
            select(StoreDetails.profile_id, OwnershipPeriod.user_id)
            .join(OwnershipPeriod, OwnershipPeriod.profile_id == StoreDetails.profile_id)
            .where(
                StoreDetails.status.in_(SUMMARISED),
                StoreDetails.daily_summary.is_(True),
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > func.now(),
            )
            .order_by(StoreDetails.profile_id, OwnershipPeriod.started_at.desc())
        )
    ).all()
    stores: dict[uuid.UUID, uuid.UUID] = {}
    for profile_id, user_id in owners:  # the newest period's owner, one per store
        stores.setdefault(profile_id, user_id)
    counts = await _counts(session, list(stores))
    told = 0
    for profile_id, user_id in stores.items():
        numbers = counts[profile_id]
        if not any(numbers.values()):
            continue
        already = await session.scalar(
            select(
                exists().where(
                    Notification.user_id == user_id,
                    Notification.kind == KIND,
                    Notification.payload["date"].as_string() == today,
                    Notification.payload["profile_id"].as_string() == str(profile_id),
                )
            )
        )
        if already:
            continue
        await notify_user(
            session,
            user_id,
            KIND,
            {"profile_id": str(profile_id), "date": today, **numbers},
        )
        told += 1
    await session.flush()
    return told
