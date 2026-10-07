"""Placing an order on the Marché (build map ORD-2).

One order = one store. The buyer picks the products with their complete options, how to get the
parcel (a mode the store offers: a carrier, the store's own delivery, or pickup), where, and ticks
two boxes: the store may see the confirmed number, the name and the address for this order only,
and the buyer will be reachable on the delivery day. Nothing is paid here: the total (lines + the
delivery fee) is given to the courier, or paid at pickup.

What happens, in one transaction: every check first (the store and its products are on the Marché,
the options are complete, the mode and the governorate fit, the account's limits), then the stock of
each cell is taken (`log_stock_crossing`), the order, its lines and its first event are written, the
basket lines it used leave the basket, and the store's owner is told (`order.placed`). A store
that turned on its rule `auto_confirm_in_stock` has the order confirmed at once, as if it clicked
(`store_today/rules.py`).

Limits (409 `first_order_pending`, `reason` says which): an account with no finished order has one
open order; two returned / refused / not picked up orders without a contest since the last received
one put it back to one open order at a time. A store born here has its own open-orders limit
(`409 new_store_order_limit`, services/native_store.py).
"""

import json
import secrets
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.core.tz import tunis_today
from app.models.catalogue import Product, ProductVariant
from app.models.commerce import Order, OrderEvent, OrderLine
from app.models.identity import Profile
from app.models.stores import DeliveryMode, Governorate
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.catalogue.cards import MarketCards
from app.services.catalogue.common import CENT, log_stock_crossing, stock_of
from app.services.catalogue.visibility import get_public_product, owns_store
from app.services.claims import ConflictError
from app.services.community.filters import ensure_allowed
from app.services.identity.normalize import NormalizationError, normalize_phone
from app.services.inbox import notify_user
from app.services.market_orders.basket import BasketService, OutOfStockError
from app.services.market_orders.common import (
    PICKUP,
    DeliveryPlan,
    check_option_values,
    clean_options,
    delivery_plan,
    missing_options,
    order_limit,
    unit_price,
)
from app.services.market_orders.contact import encrypt_contact
from app.services.native_store import check_order_limit
from app.services.orders import new_reference
from app.services.ownership import OwnershipService
from app.services.store_settings.common import ensure_store_takes_orders
from app.services.store_today.rules import auto_confirm_if_wanted

ADDRESS_MIN = 5  # characters: "12 rue X" is the shortest an address can be


class ConsentRequiredError(ValidationFailedError):
    code = "consent_required"

    def __init__(self, field: str):
        super().__init__("both boxes must be ticked to place the order")
        self.extra = {"field": field}


class FirstOrderPendingError(ConflictError):
    """409: the account has reached its limit of open orders. `reason`: `first_order` (no finished
    order yet) or `missed_deliveries`; `order` is the open order to finish first."""

    code = "first_order_pending"

    def __init__(self, reason: str, order: Order | None):
        super().__init__("finish your open order before placing another")
        self.extra = {
            "reason": reason,
            "order": {"id": str(order.id), "reference": order.reference} if order else None,
        }


class DeliveryFieldError(ValidationFailedError):
    """422: something of the delivery choice is missing or wrong (`field` says what)."""

    def __init__(self, code: str, message: str, field: str):
        super().__init__(message, code)
        self.extra = {"field": field}


@dataclass
class LineRequest:
    product_id: uuid.UUID
    options: dict[str, str]
    quantity: int


@dataclass
class DeliveryRequest:
    mode: str
    governorate: str | None = None
    city: str | None = None
    address: str | None = None
    recipient: str | None = None
    phone2: str | None = None
    note: str | None = None


@dataclass
class DeliveryChoice:
    mode: str
    governorate: str | None
    city: str | None
    address: str | None
    recipient: str | None
    phone2: str | None
    note: str | None
    fee: Decimal
    delay_days: int | None


def _text(value: str | None) -> str | None:
    """Trimmed, inner spaces collapsed, no NUL; None when empty."""
    cleaned = " ".join((value or "").replace(chr(0), "").split())
    return cleaned or None


class CheckoutService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto, cards: MarketCards):
        self.s = session
        self.crypto = crypto
        self.cards = cards

    async def place(
        self,
        user: User,
        *,
        store_profile_id: uuid.UUID,
        lines: list[LineRequest],
        delivery: DeliveryRequest,
        consent: bool,
        commitment: bool,
        basket_line_ids: list[uuid.UUID] | None = None,
    ) -> Order:
        """Places the order (the caller commits): see the module's notes. Errors: `422
        consent_required`, `404 store_not_found` / `product_not_found`, `403 own_store`, `422
        one_store_per_order`, `invalid_options`, `options_missing`, `unknown_mode`,
        `mode_not_offered`, `unknown_governorate`, `not_delivered`, `governorate_required`,
        `address_required`, `city_required`, `recipient_required`, `phone2_invalid`, `409
        out_of_stock` / `quantity_exceeds_stock`, `409 first_order_pending`, `409
        new_store_order_limit`, `409 store_paused` / `409 store_closed`."""
        if not consent:
            raise ConsentRequiredError("consent")
        if not commitment:
            raise ConsentRequiredError("commitment")
        # one order at a time per account: the limits below can't both pass for two requests
        await self.s.execute(select(User.id).where(User.id == user.id).with_for_update())
        store = await self.s.get(Profile, store_profile_id)
        if store is None:
            raise NotFoundError("store not found", code="store_not_found")
        if await owns_store(self.s, user, store.id):
            raise ForbiddenError("this is your own store", code="own_store")
        await ensure_store_takes_orders(self.s, store.id)  # 409 store_paused / store_closed

        products = await self._products(store.id, lines)
        choice = await self._delivery(store.id, list(products.values()), delivery)
        limit = await order_limit(self.s, user)
        if limit.blocked:
            raise FirstOrderPendingError(limit.reason or "", limit.open_orders[0])
        await check_order_limit(self.s, store.id)  # a store born here: its open orders

        picked = await self._cells(products, lines)  # options complete and real, locked, in stock
        now = datetime.now(UTC)
        vocab = await self.cards.vocabulary()
        subtotal = Decimal("0.000")
        order_lines: list[OrderLine] = []
        items: list[dict] = []
        for product, variant, options, quantity in picked:
            price = unit_price(product, variant, now)
            subtotal += price * quantity
            order_lines.append(
                OrderLine(
                    product_id=product.id,
                    variant_id=variant.id,
                    options=options,
                    name=product.name,
                    unit_price=price,
                    quantity=quantity,
                )
            )
            items.append(
                {
                    "name": product.name,
                    "size": next((v for k, v in options.items() if vocab.kind(k) == "size"), None),
                    "color": next(
                        (v for k, v in options.items() if vocab.kind(k) == "colour"), None
                    ),
                    "options": options,
                    "qty": quantity,
                    "unit_price": f"{price:.3f}",
                }
            )
        subtotal = subtotal.quantize(CENT)

        owner = await OwnershipService(self.s, self.crypto).active_period(store.id)
        seller_id = (
            owner.user_id if owner is not None else next(iter(products.values())).owner_user_id
        )
        order = Order(
            reference=new_reference(),
            store_profile_id=store.id,
            seller_user_id=seller_id,
            buyer_identifier_id=user.phone_identifier_id,
            buyer_user_id=user.id,
            status="pending_confirmation",
            buyer_confirmed_at=now,  # the buyer placed it: nothing left to confirm on their side
            items=items,
            total=(subtotal + choice.fee).quantize(CENT),
            payment_method="cod",
            city=choice.city,
            confirm_token=secrets.token_urlsafe(16),
            source="market",
            delivery_mode_code=choice.mode,
            governorate_code=choice.governorate,
            delivery_encrypted=encrypt_contact(
                self.crypto,
                address=choice.address,
                recipient=choice.recipient,
                phone2=choice.phone2,
            ),
            delivery_note=choice.note,
            subtotal=subtotal,
            fee=choice.fee,
            expected_on=tunis_today() + timedelta(days=choice.delay_days or 0),
            consent_at=now,
            commitment_at=now,
        )
        self.s.add(order)
        await self.s.flush()
        for line in order_lines:
            line.order_id = order.id
            self.s.add(line)
        self.s.add(
            OrderEvent(
                order_id=order.id,
                status="pending_confirmation",
                actor_user_id=user.id,
                note="placed by the buyer",
            )
        )
        await self._take_stock([(p, v, q) for p, v, _, q in picked])
        await BasketService(self.s, self.crypto, self.cards).take_out(
            user.id, basket_line_ids or [], products.keys()
        )
        await notify_user(self.s, seller_id, "order.placed", {"order_id": str(order.id)})
        await self.s.flush()
        await auto_confirm_if_wanted(self.s, order, seller_id)  # the store's own rule, if on
        await self.s.refresh(order)
        return order

    # ---------- checks ----------

    async def _products(
        self, store_id: uuid.UUID, lines: list[LineRequest]
    ) -> dict[uuid.UUID, Product]:
        """The products, all on the Marché now and all of this store (`404 product_not_found`,
        `422 one_store_per_order`)."""
        products: dict[uuid.UUID, Product] = {}
        for product_id in dict.fromkeys(line.product_id for line in lines):
            product = await get_public_product(self.s, product_id)
            if product.profile_id != store_id:
                raise ValidationFailedError(
                    "one order is for one store", code="one_store_per_order"
                )
            products[product_id] = product
        return products

    async def _cells(
        self, products: dict[uuid.UUID, Product], lines: list[LineRequest]
    ) -> list[tuple[Product, ProductVariant, dict[str, str], int]]:
        """(product, cell, options, quantity) of each line, the same product with the same options
        asked twice being one line. The cells are locked (in a fixed order, so two orders can't
        wait on each other); the options are complete and real, the stock is enough."""
        rows = list(
            await self.s.scalars(
                select(ProductVariant)
                .where(
                    ProductVariant.product_id.in_(list(products)),
                    ProductVariant.removed_at.is_(None),
                )
                .order_by(ProductVariant.id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        )
        by_product: dict[uuid.UUID, list[ProductVariant]] = defaultdict(list)
        for v in rows:
            by_product[v.product_id].append(v)
        asked: dict[tuple[uuid.UUID, str], list] = {}  # (product, options) -> [cell, options, qty]
        for line in lines:
            product, variants = products[line.product_id], by_product[line.product_id]
            options = clean_options(product, line.options)
            missing = missing_options(product, options)
            if missing:
                exc = ValidationFailedError("choose every option first", code="options_missing")
                exc.extra = {"field": "options", "product_id": str(product.id), "missing": missing}
                raise exc
            check_option_values(product, options, variants)
            cell = next((v for v in variants if dict(v.options or {}) == options), None)
            if cell is None:
                exc = ValidationFailedError("this combination does not exist", "invalid_options")
                exc.extra = {"field": "options", "product_id": str(product.id), "unknown": []}
                raise exc
            key = (product.id, _canon(options))
            if key in asked:
                asked[key][2] += line.quantity
            else:
                asked[key] = [cell, options, line.quantity]
        out = []
        for (product_id, _), (cell, options, quantity) in asked.items():
            if cell.stock < quantity:
                raise OutOfStockError(product_id, some_left=cell.stock > 0)
            out.append((products[product_id], cell, options, quantity))
        return out

    async def _delivery(
        self, store_id: uuid.UUID, products: list[Product], d: DeliveryRequest
    ) -> DeliveryChoice:
        """How the order reaches the buyer: the mode is one the store offers, a delivered mode
        needs a served governorate, a city, an address and a name; a pickup needs none of them."""
        mode = d.mode.strip().lower()
        if await self.s.get(DeliveryMode, mode) is None:
            raise DeliveryFieldError("unknown_mode", f"unknown delivery mode: {d.mode}", "mode")
        governorate = (d.governorate or "").strip().lower() or None
        if governorate is not None:
            place = await self.s.get(Governorate, governorate)
            if place is None or not place.active:
                raise DeliveryFieldError(
                    "unknown_governorate", f"unknown governorate: {d.governorate}", "governorate"
                )
        plan: DeliveryPlan = await delivery_plan(self.s, store_id, governorate, products)
        if mode not in plan.modes:
            raise DeliveryFieldError(
                "mode_not_offered", "this store does not offer this way to get it", "mode"
            )
        city, address, recipient = _text(d.city), _text(d.address), _text(d.recipient)
        if mode == PICKUP:
            address = None  # nothing to deliver: the buyer comes to the shop
        else:
            if governorate is None:
                raise DeliveryFieldError(
                    "governorate_required", "which governorate?", "governorate"
                )
            if not plan.served:
                exc = DeliveryFieldError(
                    "not_delivered", "this store does not deliver there", "governorate"
                )
                raise exc
            if not city:
                raise DeliveryFieldError("city_required", "which city?", "city")
            if address is None or len(address) < ADDRESS_MIN:
                raise DeliveryFieldError("address_required", "the address is needed", "address")
            if not recipient:
                raise DeliveryFieldError(
                    "recipient_required", "the name on the parcel is needed", "recipient"
                )
        phone2 = None
        if _text(d.phone2):
            try:
                phone2 = normalize_phone(d.phone2 or "")
            except NormalizationError as exc:
                raise DeliveryFieldError(
                    "phone2_invalid", "this second number does not look right", "phone2"
                ) from exc
        note = _text(d.note)
        if note:
            await ensure_allowed(self.s, delivery_note=note)  # the usual guard
        return DeliveryChoice(
            mode=mode,
            governorate=governorate,
            city=city,
            address=address,
            recipient=recipient,
            phone2=phone2,
            note=note,
            fee=(plan.mode_fee(mode) or Decimal("0.000")).quantize(CENT),
            delay_days=plan.mode_delay(mode),
        )

    async def _take_stock(self, taken: list[tuple[Product, ProductVariant, int]]) -> None:
        """Each cell loses what was ordered; a cell that reaches 0 logs `sold_out`."""
        for product, variant, quantity in taken:
            old = variant.stock
            variant.stock = old - quantity
            await self.s.flush()
            _, total = await stock_of(self.s, product.id)
            log_stock_crossing(
                self.s, product, dict(variant.options or {}), old, variant.stock, total
            )


def _canon(options: dict[str, str]) -> str:
    return json.dumps(options, sort_keys=True, ensure_ascii=False)
