import uuid
from decimal import Decimal
from difflib import SequenceMatcher

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.models.catalogue import Product, ProductAlert
from app.models.stores import StoreDetails
from app.services.ai.derja import tokens
from app.services.catalogue.cards import money
from app.services.catalogue.visibility import promo_is_live
from app.services.settings import get_setting

CENT = Decimal("0.001")
STOP_WORDS = frozenset({"des", "les", "pour", "avec", "une", "sans", "the", "and", "for", "with"})
SAME_WORD_RATIO = 0.85


class InvalidOptionsError(ValidationFailedError):
    code = "invalid_options"


def price_of(product: Product) -> Decimal | None:
    if product.price is None:
        return None
    return money(product.promo_price if promo_is_live(product) else product.price)


def name_words(name: str) -> list[str]:
    found = list(dict.fromkeys(tokens(name)))
    words = [w for w in found if len(w) >= 3 and w not in STOP_WORDS]
    return words or found


def _same_word(a: str, b: str) -> bool:
    if a == b:
        return True
    if min(len(a), len(b)) < 4:
        return False
    return SequenceMatcher(None, a, b).ratio() >= SAME_WORD_RATIO


def similarity(a: list[str], b: list[str]) -> float:
    if not a or not b:
        return 0.0
    free = list(b)
    matched = 0
    for word in a:
        if word in free:
            free.remove(word)
            matched += 1
            continue
        other = next((x for x in free if _same_word(word, x)), None)
        if other is not None:
            free.remove(other)
            matched += 1
    return matched / (len(a) + len(b) - matched)


async def int_setting(session: AsyncSession, key: str) -> int:
    return int(await get_setting(session, key))


async def store_names(
    session: AsyncSession, profile_ids: set[uuid.UUID]
) -> dict[uuid.UUID, tuple[str, str | None]]:
    if not profile_ids:
        return {}
    rows = await session.execute(
        select(StoreDetails.profile_id, StoreDetails.name, StoreDetails.slug).where(
            StoreDetails.profile_id.in_(profile_ids)
        )
    )
    return {pid: (name or "", slug) for pid, name, slug in rows}


async def waiting_options(
    session: AsyncSession, product_ids: set[uuid.UUID]
) -> dict[uuid.UUID, list[dict[str, str] | None]]:
    out: dict[uuid.UUID, list[dict[str, str] | None]] = {}
    if not product_ids:
        return out
    rows = await session.execute(
        select(ProductAlert.product_id, ProductAlert.options).where(
            ProductAlert.product_id.in_(product_ids),
            ProductAlert.removed_at.is_(None),
            ProductAlert.notified_at.is_(None),
        )
    )
    for product_id, options in rows:
        out.setdefault(product_id, []).append(options or None)
    return out
