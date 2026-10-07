"""The buyer's basket on the server (build map ORD-1).

A line is a product, the options chosen so far (may be empty: chosen when ordering) and a quantity;
one live line per account, product and options. Only products the Marché shows can be added, and the
quantity may not pass the stock. The basket is shown grouped by store: one store = one order, with
its own subtotal, delivery to the reader's governorate, the modes it offers, and whether the
group can be ordered now (`blocked` says why not). A line used by an order is removed (kept in the
history, `removed_at`); nothing here takes stock: stock is taken when the order is placed. The
products of a closed store stay as lines ("plus en vente": `available: false`, reason
`store_closed`), cannot be ordered and are removed by the buyer.
"""

import uuid
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import func, literal, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_order_schemas import (
    BasketDeliveryOut,
    BasketGroupOut,
    BasketLineOut,
    BasketModeOut,
    BasketOut,
    BasketProductOut,
    BasketShipsFromOut,
    BasketStoreOut,
    OrderPhotoOut,
)
from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError
from app.models.catalogue import Product
from app.models.commerce import BasketLine
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.catalogue.cards import MarketCards, reader_governorate
from app.services.catalogue.visibility import get_public_product, owns_store, public_clause
from app.services.claims import ConflictError
from app.services.market_orders.common import (
    DeliveryPlan,
    account_phone_masked,
    check_option_values,
    clean_options,
    delivery_plan,
    matching_variants,
    missing_options,
    order_limit,
    shop_pickup_address,
    store_lines,
    unit_price,
)
from app.services.settings import get_setting
from app.services.store_settings.common import ensure_product_store_takes_orders, store_states

CENT = Decimal("0.001")


class BasketFullError(ConflictError):
    code = "basket_full"


class OutOfStockError(ConflictError):
    """409 `out_of_stock`: no cell that fits the choice has any left; `quantity_exceeds_stock`: some
    have, not as many as asked (the exact stock is never given)."""

    code = "out_of_stock"

    def __init__(self, product_id: uuid.UUID, *, some_left: bool = False):
        super().__init__(
            "not that many in stock" if some_left else "this choice is sold out",
            code="quantity_exceeds_stock" if some_left else "out_of_stock",
        )
        self.extra = {"product_id": str(product_id)}


class BasketService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto, cards: MarketCards):
        self.s = session
        self.crypto = crypto
        self.cards = cards

    # ---------- writing ----------

    async def live_lines(self, user: User) -> list[BasketLine]:
        return list(
            await self.s.scalars(
                select(BasketLine)
                .where(BasketLine.user_id == user.id, BasketLine.removed_at.is_(None))
                .order_by(BasketLine.created_at, BasketLine.id)
            )
        )

    async def _line(self, user: User, line_id: uuid.UUID) -> BasketLine:
        line = await self.s.scalar(
            select(BasketLine)
            .where(
                BasketLine.id == line_id,
                BasketLine.user_id == user.id,
                BasketLine.removed_at.is_(None),
            )
            .with_for_update()
        )
        if line is None:
            raise NotFoundError("basket line not found", code="not_found")
        return line

    async def _twin(
        self, user: User, product_id: uuid.UUID, options: dict[str, str], exclude: uuid.UUID | None
    ) -> BasketLine | None:
        """The live line with the same product and options (the one the unique index guards)."""
        stmt = select(BasketLine).where(
            BasketLine.user_id == user.id,
            BasketLine.product_id == product_id,
            BasketLine.removed_at.is_(None),
            func.coalesce(BasketLine.options, literal({}, JSONB)) == literal(options, JSONB),
        )
        if exclude is not None:
            stmt = stmt.where(BasketLine.id != exclude)
        return await self.s.scalar(stmt.with_for_update())

    async def _check_stock(self, product: Product, options: dict[str, str], quantity: int) -> None:
        """Some cell that fits the choice holds the quantity (`409 out_of_stock`,
        `409 quantity_exceeds_stock`)."""
        variants = (await self.cards.live_variants([product.id])).get(product.id, [])
        fitting = matching_variants(variants, options)
        if not any(v.stock > 0 for v in fitting):
            raise OutOfStockError(product.id)
        if not any(v.stock >= quantity for v in fitting):
            raise OutOfStockError(product.id, some_left=True)

    async def add(
        self, user: User, product_id: uuid.UUID, options: dict[str, str] | None, quantity: int
    ) -> BasketLine:
        """Adds a product, or adds the quantity to the line with the same product and options.
        `404 product_not_found` (not on the Marché), `403 own_store`, `422 invalid_options`,
        `409 basket_full`, `409 out_of_stock` / `quantity_exceeds_stock`, `409 store_paused` /
        `409 store_closed`."""
        await ensure_product_store_takes_orders(self.s, product_id)
        product = await get_public_product(self.s, product_id)
        if await owns_store(self.s, user, product.profile_id):
            raise ForbiddenError("this is your own store's product", code="own_store")
        # one request at a time per account: the basket's limit and the merge below stay exact
        await self.s.execute(select(User.id).where(User.id == user.id).with_for_update())
        variants = (await self.cards.live_variants([product.id])).get(product.id, [])
        options = clean_options(product, options)
        check_option_values(product, options, variants)
        line = await self._twin(user, product.id, options, None)
        cap = int(await get_setting(self.s, "basket_line_quantity_max"))
        wanted = min((line.quantity if line else 0) + quantity, cap)
        await self._check_stock(product, options, wanted)
        if line is not None:
            line.quantity = wanted
        else:
            limit = int(await get_setting(self.s, "basket_max_lines"))
            if len(await self.live_lines(user)) >= limit:
                raise BasketFullError(f"a basket holds {limit} lines at most")
            line = BasketLine(
                user_id=user.id, product_id=product.id, options=options or None, quantity=wanted
            )
            self.s.add(line)
        await self.s.flush()
        return line

    async def change(
        self,
        user: User,
        line_id: uuid.UUID,
        *,
        options: dict[str, str] | None = None,
        quantity: int | None = None,
    ) -> BasketLine:
        """Changes the options and / or the quantity of a line. Options that make it the same as
        another line merge the two (the quantities add up)."""
        await self.s.execute(select(User.id).where(User.id == user.id).with_for_update())
        line = await self._line(user, line_id)
        product = await self.s.get_one(Product, line.product_id)
        variants = (await self.cards.live_variants([product.id])).get(product.id, [])
        new_options = dict(line.options or {})
        if options is not None:
            new_options = clean_options(product, options)
            check_option_values(product, new_options, variants)
        wanted = quantity if quantity is not None else line.quantity
        cap = int(await get_setting(self.s, "basket_line_quantity_max"))
        twin = await self._twin(user, product.id, new_options, line.id)
        merged = min(wanted + (twin.quantity if twin else 0), cap)
        if (
            await self.s.scalar(select(Product.id).where(Product.id == product.id, public_clause()))
        ) is None:
            raise NotFoundError("product not found", code="product_not_found")
        await self._check_stock(product, new_options, merged)
        if twin is not None:
            twin.quantity = merged
            line.removed_at = datetime.now(UTC)
            line = twin
        else:
            line.options, line.quantity = new_options or None, min(wanted, cap)
        await self.s.flush()
        return line

    async def remove(self, user: User, line_id: uuid.UUID) -> None:
        line = await self._line(user, line_id)
        line.removed_at = datetime.now(UTC)
        await self.s.flush()

    async def take_out(self, user_id: uuid.UUID, line_ids: list[uuid.UUID], product_ids) -> None:
        """The lines an order used leave the basket (only the account's own, for products that are
        in that order)."""
        if not line_ids:
            return
        now = datetime.now(UTC)
        for line in await self.s.scalars(
            select(BasketLine).where(
                BasketLine.id.in_(line_ids),
                BasketLine.user_id == user_id,
                BasketLine.removed_at.is_(None),
                BasketLine.product_id.in_(list(product_ids)),
            )
        ):
            line.removed_at = now
        await self.s.flush()

    # ---------- reading ----------

    async def view(self, user: User, governorate: str | None = None) -> BasketOut:
        """The basket grouped by store (in the order the stores were first added), for the reader's
        governorate (the one asked for, else the one kept on the account)."""
        gov = await reader_governorate(self.s, user, governorate)
        lines = await self.live_lines(user)
        phone = await account_phone_masked(self.s, self.crypto, user)
        if not lines:
            return BasketOut(count=0, phone_masked=phone, groups=[])
        product_ids = list(dict.fromkeys(line.product_id for line in lines))
        products = {
            p.id: p
            for p in await self.s.scalars(select(Product).where(Product.id.in_(product_ids)))
        }
        shown = set(
            await self.s.scalars(
                select(Product.id).where(Product.id.in_(product_ids), public_clause())
            )
        )
        variants = await self.cards.live_variants(product_ids)
        media = await self.cards.product_media(product_ids, 1)
        ttl = await self.cards.url_ttl()
        stores = await store_lines(self.s, [products[i].profile_id for i in product_ids])
        states = await store_states(self.s, [products[i].profile_id for i in product_ids])
        by_store: dict[uuid.UUID, list[BasketLine]] = defaultdict(list)
        for line in lines:
            by_store[products[line.product_id].profile_id].append(line)
        limit = await order_limit(self.s, user)
        now = datetime.now(UTC)

        groups: list[BasketGroupOut] = []
        first_free_taken = False
        for profile_id, store_lines_ in by_store.items():
            store = stores.get(profile_id)
            if store is None:
                continue
            outs: list[BasketLineOut] = []
            has_missing = has_sold_out = False
            for line in store_lines_:
                product = products[line.product_id]
                options = dict(line.options or {})
                cells = variants.get(product.id, [])
                fitting = matching_variants(cells, options)
                missing = missing_options(product, options)
                available = product.id in shown
                in_stock = available and any(v.stock >= line.quantity for v in fitting)
                chosen = fitting[0] if not missing and len(fitting) == 1 else None
                price = unit_price(product, chosen, now)
                photos = media.get(product.id) or []
                photo = photos[0] if photos else None
                outs.append(
                    BasketLineOut(
                        id=line.id,
                        product=BasketProductOut(
                            id=product.id,
                            name=product.name,
                            photo=OrderPhotoOut(
                                url=self.cards.url(photo.storage_key, ttl) or "",
                                thumb_url=self.cards.url(photo.thumb_key, ttl),
                            )
                            if photo is not None
                            else None,
                            category_code=product.category_code,
                            sold_out=not any(v.stock > 0 for v in cells),
                            available=available,
                            unavailable_reason=None
                            if available
                            else "store_closed"
                            if states.get(profile_id) == "closed"
                            else "not_shown",
                        ),
                        options=options,
                        missing_options=missing,
                        quantity=line.quantity,
                        unit_price=price,
                        line_total=(price * line.quantity).quantize(CENT),
                        in_stock=in_stock,
                    )
                )
                has_missing = has_missing or bool(missing)
                has_sold_out = has_sold_out or not in_stock
            subtotal = sum((o.line_total for o in outs), Decimal("0.000")).quantize(CENT)
            plan = await delivery_plan(
                self.s, profile_id, gov, [products[line.product_id] for line in store_lines_]
            )
            own = "options_missing" if has_missing else "out_of_stock" if has_sold_out else None
            blocker = self._blocker(plan, own)
            if states.get(profile_id) in ("paused", "closed"):  # nothing can be ordered from it
                blocker = "store_paused" if states[profile_id] == "paused" else "store_closed"
            if limit.reason is not None:
                if limit.blocked:
                    blocker = "first_order_pending"
                elif blocker is None:
                    # one open order at a time: the first group that could be ordered is the one
                    if first_free_taken:
                        blocker = "first_order_pending"
                    first_free_taken = True
            groups.append(
                BasketGroupOut(
                    store=BasketStoreOut(
                        profile_id=store.profile_id,
                        name=store.name,
                        slug=store.slug,
                        verification_kind=store.verification_kind,  # type: ignore[arg-type]
                    ),
                    lines=outs,
                    subtotal=subtotal,
                    delivery=self._delivery_out(plan, subtotal),
                    modes=self._modes(plan),
                    ships_from=BasketShipsFromOut(code=plan.ships_from)
                    if plan.ships_from
                    else None,
                    pickup_address=await shop_pickup_address(self.s, profile_id),
                    can_order=blocker is None,
                    blocked=blocker,  # type: ignore[arg-type]
                )
            )
        return BasketOut(count=len(lines), phone_masked=phone, groups=groups)

    @staticmethod
    def _blocker(plan: DeliveryPlan, own: str | None) -> str | None:
        """not_delivered (a store that brings the parcel does not serve the governorate), then
        options_missing, then out_of_stock. A store that offers pickup only is not blocked by the
        governorate."""
        if plan.governorate is not None and plan.delivers and plan.served is False:
            return "not_delivered"
        return own

    @staticmethod
    def _delivery_out(plan: DeliveryPlan, subtotal: Decimal) -> BasketDeliveryOut | None:
        if plan.governorate is None:
            return None
        if not plan.served:
            return BasketDeliveryOut(
                governorate=plan.governorate, delivered=False, fee=None, total=None, delay_days=None
            )
        fee = plan.fee or Decimal("0.000")
        return BasketDeliveryOut(
            governorate=plan.governorate,
            delivered=True,
            fee=fee,
            total=(subtotal + fee).quantize(CENT),
            delay_days=plan.delay_days,
        )

    @staticmethod
    def _modes(plan: DeliveryPlan) -> list[BasketModeOut]:
        out = []
        for code in plan.modes:
            if code == "pickup":
                out.append(
                    BasketModeOut(
                        code=code,
                        fee=Decimal("0.000"),
                        delivered=True,
                        delay_days=plan.default_delay_days,
                    )
                )
            elif plan.governorate is None:
                out.append(BasketModeOut(code=code, fee=None, delivered=None, delay_days=None))
            else:
                out.append(
                    BasketModeOut(
                        code=code,
                        fee=plan.fee if plan.served else None,
                        delivered=bool(plan.served),
                        delay_days=plan.delay_days if plan.served else None,
                    )
                )
        return out
