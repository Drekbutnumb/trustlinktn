"""What the Marché logs of a search, so a store can see what buyers look for (DSH-6, "La demande").

One `market_searches` row per search a reader types: the words (normalised, filler and prices left
out), how many products it found, the category asked and the reader's governorate when she gave
one or kept one. **Never who**: no account, no device, no address. A page after the first one
("Voir plus") is the same search and logs nothing. A query that looks like a phone number is never
logged (the Marché does not even search it), and neither is one that carries a long number.
Writing the log can never break a search: it runs in its own savepoint and a failure is only
noted.
"""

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

Q_MAX = 120  # market_searches.q is a String(120)
Q_MIN = 2
_LONG_NUMBER = re.compile(r"\d{6,}")


def normalise_words(words: Sequence[SearchWord]) -> str | None:
    """The words of a search as logged: each one normalised (no accents or Arabic marks, Arabizi
    read as letters, lowercase), in the order typed, one space between them, at most `Q_MAX`
    characters. None when nothing worth logging is left (no word, one letter) or when a word
    carries a long number (a phone number, an id)."""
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
    """How many public products meet the filters (the whole result, not one page)."""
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
    """Adds the row of a first-page search (the caller commits). `found`: the products on the first
    page; `has_more`: there is a next page, so the whole count is asked. True when a row was
    added."""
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
    except Exception:  # a log must never break a search
        logger.warning("market search not logged", exc_info=True)
        return False
