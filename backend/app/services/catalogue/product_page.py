"""The public product page (CAT-8): one product with everything a reader needs to decide, and the
save button.

What it shows: all the photos (with the photo facts: "also seen earlier on another store", a fact,
never a verdict), the sheet, the options with what is in stock (never the exact stock: "plus que 2"
under `product_low_stock`), the price history, the promotion, what delivery to the reader's
governorate costs and the total given to the delivery person, the store (name, page, how verified,
evidence tier, its numbers), the number of comments, six other products of the store.

`as_pictured` ("reçu comme sur la photo"): the shown answers of the buyers who received it, from
`market_as_pictured_min_answers` answers; the store can never change it. `buyer_photos` ("Les
acheteurs"): the photos of buyers' reviews a moderator checked, next to what was announced.
"""

import uuid
from collections import defaultdict
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_schemas import (
    MarketAxisOut,
    MarketAxisValueOut,
    MarketExtraLineOut,
    MarketFactOut,
    MarketFreeOptionOut,
    MarketPriceHistoryOut,
    MarketProductOut,
    MarketProductPhotoOut,
    MarketProductStoreOut,
    MarketSaveOut,
    MarketStoreNumbersOut,
    MarketVariantOut,
)
from app.api.v1.my_store_schemas import Labels
from app.core.crypto import get_crypto
from app.models.catalogue import Product, ProductEvent, ProductVariant
from app.models.community import Reaction
from app.models.identity import IdentifierLink, Profile
from app.models.users import User
from app.services.catalogue.card_facts import (
    as_pictured_counts,
    as_pictured_minimum,
    as_pictured_out,
    buyer_photos,
    originals_of,
)
from app.services.catalogue.cards import MarketCards, OptionVocabulary, money, reader_governorate
from app.services.catalogue.terms import terms_of
from app.services.catalogue.visibility import get_public_product, promo_is_live, public_clause
from app.services.commerce_facts import store_commerce
from app.services.community import limits
from app.services.community.present import Presenter, media_facts
from app.services.saved.details import record_price_at_save
from app.services.settings import get_setting
from app.services.store_settings.common import store_states, takes_public_questions

HISTORY_MAX = 12


def _labels(row: Any, fallback: str) -> Labels:
    if row is None:
        return Labels(fr=fallback, ar=fallback, en=fallback)
    return Labels(fr=row.name_fr, ar=row.name_ar, en=row.name_en)


class MarketProductService:
    def __init__(
        self,
        session: AsyncSession,
        viewer: User | None,
        *,
        s3_public,
        bucket: str | None = None,
        redis: Redis | None = None,
    ):
        self.s = session
        self.viewer = viewer
        self.redis = redis
        self.cards = MarketCards(session, viewer, s3_public=s3_public, bucket=bucket, redis=redis)

    async def get(self, product_id: uuid.UUID, governorate: str | None = None) -> MarketProductOut:
        product = await get_public_product(self.s, product_id)
        self.cards.governorate = await reader_governorate(self.s, self.viewer, governorate)
        ttl = await self.cards.url_ttl()
        vocab = await self.cards.vocabulary()
        low = int(await get_setting(self.s, "product_low_stock"))
        variants = (await self.cards.live_variants([product.id])).get(product.id, [])
        media = (await self.cards.product_media([product.id])).get(product.id, [])
        live = promo_is_live(product)
        price_now = product.promo_price if live else product.price
        stores = await self.cards.stores([product.profile_id])
        store = stores[product.profile_id]
        state = (await store_states(self.s, [product.profile_id])).get(product.profile_id)
        viewer = (await self.cards.viewer_state([product]))[product.id]
        counts = await self.cards.comment_counts([product.id])
        pictured = (await as_pictured_counts(self.s, [product.id])).get(product.id)
        presenter = Presenter(
            self.s, self.viewer, s3_public=self.cards.s3_public, bucket=self.cards.bucket
        )
        return MarketProductOut(
            id=product.id,
            name=product.name,
            description=product.description,
            price=money(product.price),  # type: ignore[arg-type]
            promo_price=money(product.promo_price) if live else None,
            promo_ends_at=product.promo_ends_at if live else None,
            currency=product.currency,
            category_code=product.category_code,
            type_code=product.type_code,
            condition_code=product.condition_code,
            warranty_months=product.warranty_months,
            warranty_by=product.warranty_by,
            parcel_size_code=product.parcel_size_code,
            photos=[
                MarketProductPhotoOut(
                    **self.cards.photo(m, ttl).model_dump(), facts=media_facts(m.facts)
                )
                for m in media
            ],
            axes=self.axes(product, variants, vocab, low),
            free_option=self.free_option(product),
            variants=[
                MarketVariantOut(
                    options=dict(v.options or {}),
                    in_stock=v.stock > 0,
                    low_stock=0 < v.stock <= low,
                    price=money(v.price),
                )
                for v in variants
            ],
            sold_out=not any(v.stock > 0 for v in variants),
            orderable=state == "open",
            public_questions=await takes_public_questions(self.s, product.profile_id),
            facts=self.facts(product),
            extra_lines=[
                MarketExtraLineOut(label=str(x.get("label", "")), value=str(x.get("value", "")))
                for x in product.extra_lines or []
                if isinstance(x, dict) and x.get("label")
            ],
            size_guide=product.size_guide,
            hashtags=list(product.hashtags or []),
            price_history=await self.price_history(product),
            delivery=await self.cards.delivery(product, money(price_now)),  # type: ignore[arg-type]
            terms=(await terms_of(self.s, [product]))[product.id],
            store=await self.store_with_numbers(store, product.profile_id),
            as_pictured=as_pictured_out(pictured, await as_pictured_minimum(self.s)),
            buyer_photos=await buyer_photos(self.s, product.id, presenter),
            originals=product.id in await originals_of(self.s, [product], {product.id: media}),
            comments=counts.get(product.id, 0),
            others=await self.others(product),
            viewer=viewer,
            published_at=product.published_at,
        )

    # ---------- parts ----------

    @staticmethod
    def axes(
        product: Product, variants: list[ProductVariant], vocab: OptionVocabulary, low: int
    ) -> list[MarketAxisOut]:
        """The product's options in its own order, each with the values some live cell has."""
        stock: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
        for v in variants:
            for axis, code in (v.options or {}).items():
                stock[axis][code] += v.stock
        out = []
        for axis in product.option_axes or []:
            row = vocab.axes.get(axis)
            values = []
            for code, total in sorted(
                stock.get(axis, {}).items(), key=lambda i: vocab.sort_key(axis, i[0])
            ):
                value = vocab.values.get((axis, code))
                values.append(
                    MarketAxisValueOut(
                        code=code,
                        name=_labels(value, code),
                        hex=value.hex if value is not None else None,
                        in_stock=total > 0,
                        low_stock=0 < total <= low,
                    )
                )
            out.append(
                MarketAxisOut(
                    code=axis,
                    name=_labels(row, axis),
                    kind=row.kind if row is not None else "list",
                    values=values,
                )
            )
        return out

    @staticmethod
    def free_option(product: Product) -> MarketFreeOptionOut | None:
        free = product.free_option
        if not isinstance(free, dict) or not free.get("name"):
            return None
        return MarketFreeOptionOut(
            name=str(free["name"]), values=[str(x) for x in free.get("values") or []]
        )

    @staticmethod
    def facts(product: Product) -> list[MarketFactOut]:
        return [
            MarketFactOut(
                field=x.get("field"), label=str(x.get("label", "")), value=str(x.get("value", ""))
            )
            for x in product.facts or []
            if isinstance(x, dict) and x.get("label")
        ]

    async def price_history(self, product: Product) -> list[MarketPriceHistoryOut]:
        """The prices the product had, newest first: each change gives the new price and the day;
        the last line is the first price (when it came online)."""
        events = list(
            await self.s.scalars(
                select(ProductEvent)
                .where(ProductEvent.product_id == product.id, ProductEvent.kind == "price_changed")
                .order_by(ProductEvent.created_at.desc(), ProductEvent.id.desc())
                .limit(HISTORY_MAX)
            )
        )
        out: list[MarketPriceHistoryOut] = []
        for e in events:
            new = money(e.data.get("new"))
            if new is not None:
                out.append(MarketPriceHistoryOut(price=new, at=e.created_at))
        first = money(events[-1].data.get("old")) if events else None
        if first is not None:
            at = product.published_at or product.created_at
            out.append(MarketPriceHistoryOut(price=first, at=at))
        return out

    async def store_with_numbers(self, store, profile_id: uuid.UUID) -> MarketProductStoreOut:
        """The store's line plus its public numbers: orders buyers confirmed, how many different
        buyers, ratings published (counts only, never who)."""
        cluster = await self.s.scalar(
            select(IdentifierLink.cluster_id)
            .join(Profile, Profile.identifier_id == IdentifierLink.identifier_id)
            .where(Profile.id == profile_id, IdentifierLink.removed_at.is_(None))
        )
        commerce = await store_commerce(self.s, get_crypto(), cluster)
        return MarketProductStoreOut(
            **store.model_dump(),
            numbers=MarketStoreNumbersOut(
                orders_confirmed=commerce.orders_delivered_confirmed,
                buyers=commerce.distinct_buyers,
                ratings_count=commerce.ratings.count,
            ),
        )

    async def others(self, product: Product) -> list:
        """Other products of the same store, newest first."""
        count = int(await get_setting(self.s, "market_other_products"))
        if count <= 0:
            return []
        rows = await self.s.scalars(
            select(Product)
            .where(
                public_clause(),
                Product.profile_id == product.profile_id,
                Product.id != product.id,
            )
            .order_by(Product.published_at.desc().nulls_last(), Product.id.desc())
            .limit(count)
        )
        return await self.cards.cards(list(rows))

    # ---------- save ----------

    async def save(self, user: User, product_id: uuid.UUID, saved: bool) -> MarketSaveOut:
        """Saves (or takes back) a product: the reader's own list, nothing public. Idempotent."""
        product = await get_public_product(self.s, product_id)
        existing = await self.s.scalar(
            select(Reaction).where(
                Reaction.user_id == user.id,
                Reaction.target_type == "product",
                Reaction.target_id == product_id,
                Reaction.kind == "save",
            )
        )
        if saved and existing is None:
            if self.redis is not None:
                await limits.check_posting(self.s, self.redis, user, "reaction")
            self.s.add(
                Reaction(user_id=user.id, target_type="product", target_id=product_id, kind="save")
            )
            # the price shown now, so the saved page can say what changed (SAV-1)
            await record_price_at_save(
                self.s,
                user.id,
                product_id,
                money(product.promo_price if promo_is_live(product) else product.price),
            )
        elif not saved and existing is not None:
            await self.s.delete(existing)
        await self.s.flush()
        return MarketSaveOut(product_id=product_id, saved=saved)
