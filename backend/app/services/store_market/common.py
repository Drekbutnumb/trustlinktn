"""What the market tab, the watch and the stock share: the errors, a product's price now, the words
of a product name and how close two names are."""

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
# Words that say nothing about what a product is.
STOP_WORDS = frozenset({"des", "les", "pour", "avec", "une", "sans", "the", "and", "for", "with"})
SAME_WORD_RATIO = 0.85  # two words of 4 letters or more are the same one up to a small slip


class InvalidOptionsError(ValidationFailedError):
    """422 invalid_options: a cell of a reception is not a cell of the product's stock grid."""

    code = "invalid_options"


def price_of(product: Product) -> Decimal | None:
    """What the product costs now (the promotion price while it lasts); None for a draft that has
    no price. The SQL twin is `catalogue.visibility.price_now`."""
    if product.price is None:
        return None
    return money(product.promo_price if promo_is_live(product) else product.price)


def name_words(name: str) -> list[str]:
    """The words of a product name, normalised (no accents, Arabizi read as letters), without
    repeats, short words and filler. A name made only of short words keeps them ("TV")."""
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
    """How close two names are, 0..1: the words they have in common (a small spelling slip or a
    plural counts as the same word) over all the words they use between them."""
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
    """profile id -> (name, slug) of the stores (the details' name; the handle is not read here)."""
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
    """The live alerts ("me prévenir quand il revient") of these products, as the options each one
    waits for (None: any): only to be counted, never to say who waits."""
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
