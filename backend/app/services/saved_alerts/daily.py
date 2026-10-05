"""The daily run of the saved page's alerts (SAV-3): price drops and new results of the saved
searches. The worker's cron calls `run_saved_alerts` once a day; each part is idempotent (what was
already told is remembered by its outbox row), so a second run the same day tells nobody again."""

from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.saved_alerts.price_alerts import queue_price_drops
from app.services.saved_alerts.search_alerts import run_search_alerts


async def run_saved_alerts(session: AsyncSession, now: datetime | None = None) -> dict[str, int]:
    """Writes the alert rows that are due; how many of each kind."""
    return {
        "price_drops": await queue_price_drops(session),
        "search_news": await run_search_alerts(session, now),
    }
