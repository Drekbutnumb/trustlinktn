from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.saved_alerts.price_alerts import queue_price_drops
from app.services.saved_alerts.search_alerts import run_search_alerts


async def run_saved_alerts(session: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    return {
        "price_drops": await queue_price_drops(session),
        "search_news": await run_search_alerts(session, now),
    }
