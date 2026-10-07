"""Worker functions of a store's Analyse and Audience (added to WorkerSettings): the nightly fold of
old product views (`fold.py`)."""

from arq import cron

FUNCTIONS: list = []
CRONS: list = []


async def fold_product_views(ctx: dict) -> int:
    """Every night at 03:30: product views older than `product_views_keep_days` (180) are added to
    the daily totals (`product_view_days`) and deleted, in batches. Safe to run twice: the second
    run finds nothing. Returns the rows folded."""
    from app.services.store_analysis.fold import fold_old_views

    async with ctx["session_factory"]() as session:
        return await fold_old_views(session)


CRONS.append(cron(fold_product_views, hour={3}, minute={30}, run_at_startup=False))
