"""The filter rows of a category on the Marché (`GET /market/facets`, website holes 2026-10-16):
what the products on sale now offer, so the filter panel only proposes values that find something.

- `options`: the list options of the stock grid offered for the category ("Stockage", "Finition"),
  each with the values some public product of the category has in stock (in the vocabulary's
  order). Colours and sizes have their own rows on the Marché.
- `facts`: the sheet lines named by the setting `market_filter_fields` ("Marque", "Matière") that
  belong to the category, each with the values stores wrote on its public products: the
  `market_filter_values_max` most common ones (spelled as most products spell them), shown in
  alphabetical order. A count of values, never a rank of products or stores.

Filtering with them: `option=<axis>:<value>` and `fact=<field>:<value>` on the list and the search.
"""

from collections import defaultdict

from sqlalchemy import column, func, select, true
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_schemas import (
    MarketFacetFactOut,
    MarketFacetOptionOut,
    MarketFacetsOut,
    MarketFacetValueOut,
)
from app.api.v1.my_store_schemas import Labels
from app.models.catalogue import Product, ProductField, ProductOptionAxis, ProductVariant
from app.services.catalogue.cards import OptionVocabulary
from app.services.catalogue.visibility import public_clause
from app.services.settings import get_setting

# The option kinds with a row of their own on the Marché (colour dots, sizes).
OWN_ROWS = ("colour", "size")


def _labels(row) -> Labels:
    return Labels(fr=row.name_fr, ar=row.name_ar, en=row.name_en)


def offered(category_codes: list[str] | None, category: str) -> bool:
    """An axis or a sheet line belongs to a category: listed for it, or listed for none (every
    category)."""
    return not category_codes or category in category_codes


async def category_facets(session: AsyncSession, category: str | None) -> MarketFacetsOut:
    """The filter rows of one category; none without a category."""
    category = (category or "").strip().lower() or None
    if category is None:
        return MarketFacetsOut(category=None, options=[], facts=[])
    return MarketFacetsOut(
        category=category,
        options=await _options(session, category),
        facts=await _facts(session, category),
    )


async def _options(session: AsyncSession, category: str) -> list[MarketFacetOptionOut]:
    vocab = await OptionVocabulary.load(session)
    axes = [
        a
        for a in await session.scalars(
            select(ProductOptionAxis)
            .where(ProductOptionAxis.active.is_(True), ProductOptionAxis.kind.not_in(OWN_ROWS))
            .order_by(ProductOptionAxis.sort, ProductOptionAxis.code)
        )
        if offered(a.category_codes, category)
    ]
    if not axes:
        return []
    in_stock: dict[str, set[str]] = defaultdict(set)
    for axis in axes:
        rows = await session.scalars(
            select(ProductVariant.options[axis.code].astext)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(
                public_clause(),
                Product.category_code == category,
                ProductVariant.removed_at.is_(None),
                ProductVariant.stock > 0,
                ProductVariant.options[axis.code].astext.is_not(None),
            )
            .distinct()
        )
        in_stock[axis.code] = {v for v in rows if v}
    out = []
    for axis in axes:
        codes = sorted(in_stock[axis.code], key=lambda c, a=axis.code: vocab.sort_key(a, c))
        if not codes:
            continue
        values = []
        for code in codes:
            row = vocab.values.get((axis.code, code))
            name = _labels(row) if row is not None else Labels(fr=code, ar=code, en=code)
            values.append(MarketFacetValueOut(code=code, name=name))
        out.append(MarketFacetOptionOut(code=axis.code, name=_labels(axis), values=values))
    return out


async def _facts(session: AsyncSession, category: str) -> list[MarketFacetFactOut]:
    wanted = [str(c) for c in await get_setting(session, "market_filter_fields")]
    limit = max(0, int(await get_setting(session, "market_filter_values_max")))
    if not wanted or limit == 0:
        return []
    fields = {
        f.code: f
        for f in await session.scalars(
            select(ProductField).where(ProductField.code.in_(wanted), ProductField.active.is_(True))
        )
        if offered(f.category_codes, category)
    }
    out = []
    for code in wanted:
        row = fields.get(code)
        if row is None:
            continue
        line = func.jsonb_array_elements(Product.facts).table_valued(column("value", JSONB)).alias()
        shown = func.btrim(line.c.value["value"].astext)
        key = func.lower(shown)
        counted = (
            await session.execute(
                select(key.label("k"), shown.label("v"), func.count().label("n"))
                .select_from(Product)
                .join(line, true())
                .where(
                    public_clause(),
                    Product.category_code == category,
                    line.c.value["field"].astext == code,
                    func.length(shown) > 0,
                )
                .group_by(key, shown)
            )
        ).all()
        # one value per key, spelled as most products spell it (a tie: the capitalised spelling,
        # "Samsung" before "samsung"); the most common keys
        totals: dict[str, int] = defaultdict(int)
        spelling: dict[str, tuple[int, str]] = {}
        for k, v, n in counted:
            totals[k] += n
            if k not in spelling or (n, spelling[k][1]) > (spelling[k][0], v):
                spelling[k] = (n, v)
        common = sorted(totals, key=lambda k: (-totals[k], k))[:limit]
        values = sorted((spelling[k][1] for k in common), key=str.casefold)
        if values:
            out.append(MarketFacetFactOut(code=code, name=_labels(row), values=values))
    return out
