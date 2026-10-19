import uuid
from typing import Any

from arq import cron

from app.services import outbox

FUNCTIONS: list = []
CRONS: list = []


@outbox.track_failures
async def product_back_in_stock_job(
    ctx: dict, product_id: str, options: dict[str, Any] | None = None
):
    from app.services.catalogue.alerts import AlertService

    async with ctx["session_factory"]() as session:
        told = await AlertService(session).notify_back_in_stock(uuid.UUID(product_id), options)
        await session.commit()
        return told


FUNCTIONS.append(product_back_in_stock_job)


@outbox.track_failures
async def store_new_product_job(ctx: dict, profile_id: str, product_id: str):
    from app.services.store_page.notify import notify_new_product

    async with ctx["session_factory"]() as session:
        told = await notify_new_product(session, uuid.UUID(profile_id), uuid.UUID(product_id))
        await session.commit()
        return told


FUNCTIONS.append(store_new_product_job)


async def catalogue_schedule(ctx: dict) -> int:
    from app.services import maintenance

    async with ctx["session_factory"]() as session:
        n = await maintenance.run_catalogue_schedule(session)
        await session.commit()
        return n


CRONS.append(cron(catalogue_schedule, minute=set(range(0, 60, 5))))
