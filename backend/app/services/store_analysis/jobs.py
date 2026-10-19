from arq import cron

FUNCTIONS: list = []
CRONS: list = []


async def fold_product_views(ctx: dict) -> int:
    from app.services.store_analysis.fold import fold_old_views

    async with ctx["session_factory"]() as session:
        return await fold_old_views(session)


CRONS.append(cron(fold_product_views, hour={3}, minute={30}, run_at_startup=False))
