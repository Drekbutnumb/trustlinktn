import logging
import re
import unicodedata
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import MarketSearch, Product
from app.services.ai.derja import base_normalize
from app.services.catalogue.market import Filters, SearchWord, filter_clauses
from app.services.catalogue.visibility import public_clause
from app.services.community.filters import _DIGITS, find_phone_numbers

logger = logging.getLogger(__name__)

Q_MAX = 120
Q_MIN = 2
_LONG_NUMBER = re.compile(r"\d{6,}")


def normalise_words(words: Sequence[SearchWord]) -> str | None:
    parts: list[str] = []
    for word in words:
        raw = unicodedata.normalize("NFKC", word.raw).translate(_DIGITS)
        if _LONG_NUMBER.search(raw.replace(" ", "")):
            return None
        norm = base_normalize(raw).strip()
        if norm:
            parts.append(norm)
    q = " ".join(parts)[:Q_MAX].strip()
    return q if len(q) >= Q_MIN else None


async def count_products(session: AsyncSession, filters: Filters) -> int:
    stmt = (
        select(func.count())
        .select_from(Product)
        .where(public_clause(), *await filter_clauses(session, filters))
    )
    return int(await session.scalar(stmt) or 0)


async def record_search(
    session: AsyncSession,
    *,
    raw: str,
    words: Sequence[SearchWord],
    filters: Filters,
    category: str | None,
    governorate: str | None,
    found: int,
    has_more: bool,
) -> bool:
    if find_phone_numbers(raw):
        return False
    q = normalise_words(words)
    if q is None:
        return False
    try:
        async with session.begin_nested():
            results = await count_products(session, filters) if has_more else found
            session.add(
                MarketSearch(
                    q=q, results=results, category_code=category, governorate_code=governorate
                )
            )
        return True
    except Exception:
        logger.warning("market search not logged", exc_info=True)
        return False
