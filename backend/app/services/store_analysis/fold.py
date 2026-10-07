"""B2: old product views are folded into daily totals (section 9c).

`product_views` is one row per view, so it grows without end. Every night the rows of the Tunis days
older than `product_views_keep_days` (180) are folded into `product_view_days` (one row per
product, day, place and governorate: `views`, `people` = the distinct viewer keys of that day,
`opened`) and deleted.

Why 180: Analyse and Audience read a period of at most 90 days and the 90 days before it, so they
never look further back than 180 days. The days kept as rows (today and the 180 before) cover that
exactly, and the folded totals only keep the history.

How it stays exact and safe to run twice:
- only whole Tunis days are folded, and a day is folded one product at a time (all the rows of a
  product and a day go together), so a person who looked twice that day is counted once;
- each batch is one transaction: the totals are added (an upsert that adds) and the rows deleted
  together, so a crash leaves either both or neither, and the next night starts from what is left;
- a batch holds about `product_views_fold_batch` rows (one product of one day can be bigger).
"""

import uuid
from datetime import date, datetime, time, timedelta

from sqlalchemy import delete, distinct, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS, tunis_today
from app.models.catalogue import ProductView, ProductViewDay
from app.services.settings import get_setting
from app.services.store_analysis.common import tunis_day

GROUPS_PER_PASS = 20000  # (day, product) pairs read at once: the memory the job needs


def _bounds(day: date) -> tuple[datetime, datetime]:
    """The Tunis day as [start, end) timestamps (so the product/time indexes can be used)."""
    start = datetime.combine(day, time.min, tzinfo=TUNIS)
    return start, start + timedelta(days=1)


async def _fold_batch(session: AsyncSession, day: date, product_ids: list[uuid.UUID]) -> int:
    """Adds the totals of these products' views on `day` to `product_view_days`, deletes the rows.
    Returns the rows folded. The caller commits."""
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
    """Folds every product view of a Tunis day older than the keep setting, batch by batch (each
    batch committed). Returns the rows folded; a second run finds nothing."""
    keep = int(await get_setting(session, "product_views_keep_days"))
    batch = max(int(await get_setting(session, "product_views_fold_batch")), 1)
    first_kept = (today or tunis_today()) - timedelta(days=keep)  # this day and later stay rows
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
        # One day and some of its products at a time, up to about `batch` rows.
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
