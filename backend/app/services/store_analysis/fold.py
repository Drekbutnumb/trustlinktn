import uuid
from datetime import date, datetime, time, timedelta

from sqlalchemy import delete, distinct, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS, tunis_today
from app.models.catalogue import ProductView, ProductViewDay
from app.services.settings import get_setting
from app.services.store_analysis.common import tunis_day

GROUPS_PER_PASS = 20000


def _bounds(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, time.min, tzinfo=TUNIS)
    return start, start + timedelta(days=1)


async def _fold_batch(session: AsyncSession, day: date, product_ids: list[uuid.UUID]) -> int:
    start, end = _bounds(day)
    where = (
        ProductView.created_at >= start,
        ProductView.created_at < end,
        ProductView.product_id.in_(product_ids),
    )
    totals = (
        select(
            func.gen_random_uuid().label("id"),
            ProductView.product_id,
            ProductView.store_profile_id,
            tunis_day(ProductView.created_at).label("day"),
            ProductView.place,
            ProductView.governorate_code,
            func.count().label("views"),
            func.count(distinct(ProductView.viewer_key)).label("people"),
            func.count().filter(ProductView.opened.is_(True)).label("opened"),
        )
        .where(*where)
        .group_by(
            ProductView.product_id,
            ProductView.store_profile_id,
            tunis_day(ProductView.created_at),
            ProductView.place,
            ProductView.governorate_code,
        )
    )
    insert_stmt = insert(ProductViewDay).from_select(
        [
            "id",
            "product_id",
            "store_profile_id",
            "day",
            "place",
            "governorate_code",
            "views",
            "people",
            "opened",
        ],
        totals,
    )
    cell = [
        ProductViewDay.product_id,
        ProductViewDay.day,
        ProductViewDay.place,
        ProductViewDay.governorate_code,
    ]
    await session.execute(
        insert_stmt.on_conflict_do_update(
            index_elements=cell,
            set_={
                "views": ProductViewDay.views + insert_stmt.excluded.views,
                "people": ProductViewDay.people + insert_stmt.excluded.people,
                "opened": ProductViewDay.opened + insert_stmt.excluded.opened,
            },
        )
    )
    return (await session.execute(delete(ProductView).where(*where))).rowcount or 0


async def fold_old_views(session: AsyncSession, today: date | None = None) -> int:
    keep = int(await get_setting(session, "product_views_keep_days"))
    batch = max(int(await get_setting(session, "product_views_fold_batch")), 1)
    first_kept = (today or tunis_today()) - timedelta(days=keep)
    cut = _bounds(first_kept)[0]
    day_of = tunis_day(ProductView.created_at)
    folded = 0
    while True:
        groups = (
            await session.execute(
                select(day_of, ProductView.product_id, func.count())
                .where(ProductView.created_at < cut)
                .group_by(day_of, ProductView.product_id)
                .order_by(day_of, ProductView.product_id)
                .limit(GROUPS_PER_PASS)
            )
        ).all()
        if not groups:
            return folded
        index = 0
        while index < len(groups):
            day = groups[index][0]
            products: list[uuid.UUID] = []
            rows = 0
            while index < len(groups) and groups[index][0] == day:
                if products and rows + groups[index][2] > batch:
                    break
                products.append(groups[index][1])
                rows += groups[index][2]
                index += 1
            folded += await _fold_batch(session, day, products)
            await session.commit()
