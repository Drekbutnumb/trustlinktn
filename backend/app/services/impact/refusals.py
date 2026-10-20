import logging

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.tz import tunis_today
from app.models.impact import RefusalCount

logger = logging.getLogger(__name__)

PLACES = ("texts", "messages")


async def count_refusal(session: AsyncSession, code: str | None, place: str) -> bool:
    if not code or place not in PLACES or not isinstance(session.bind, AsyncEngine):
        return False
    stmt = insert(RefusalCount).values(day=tunis_today(), code=code[:32], place=place, count=1)
    stmt = stmt.on_conflict_do_update(
        index_elements=[RefusalCount.day, RefusalCount.code, RefusalCount.place],
        set_={"count": RefusalCount.count + 1},
    )
    try:
        async with AsyncSession(session.bind) as side:
            await side.execute(stmt)
            await side.commit()
    except SQLAlchemyError as exc:
        logger.warning("refusal not counted: %r", exc)
        return False
    return True
