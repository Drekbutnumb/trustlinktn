import uuid
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal

import phonenumbers
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import ParcelSize, Product, ProductVariant
from app.models.commerce import Order, OrderEvent, OrderStatus
from app.models.identity import Identifier, Profile
from app.models.stores import StoreDelivery, StoreDetails
from app.models.users import User
from app.services.catalogue.common import FREE_KEY, money
from app.services.catalogue.terms import modes_for
from app.services.catalogue.visibility import promo_is_live
from app.services.native_store import verification_kinds
from app.services.settings import get_setting
from app.services.store_delivery import StoreDeliveryService

PICKUP = "pickup"
DELIVERED_MODES = ("carrier", "own")
CONTEST_NOTE = "contested by the buyer"
PARCEL_PHOTO_NOTE = "parcel_photo"
TRACKING_CHANGED_NOTE = "tracking_changed"
MISSED = ("returned", "refused", "not_picked_up")
ONE_AT_A_TIME_FIRST = "first_order"
ONE_AT_A_TIME_MISSED = "missed_deliveries"


def mine(user: User):
    return or_(
        Order.buyer_user_id == user.id, Order.buyer_identifier_id == user.phone_identifier_id
    )


async def open_codes(session: AsyncSession) -> list[str]:
    return list(await session.scalars(select(OrderStatus.code).where(OrderStatus.open.is_(True))))


@dataclass
class OrderLimit:
    reason: str | None
    open_orders: list[Order] = field(default_factory=list)

    @property
    def blocked(self) -> bool:
        return self.reason is not None and len(self.open_orders) >= 1


async def order_limit(session: AsyncSession, user: User) -> OrderLimit:
    last_received = await session.scalar(
        select(func.max(Order.buyer_received_at)).where(mine(user))
    )
    reason = None
    if last_received is None:
        reason = ONE_AT_A_TIME_FIRST
    else:
        limit = int(await get_setting(session, "missed_deliveries_limit"))
        contested = select(OrderEvent.order_id).where(OrderEvent.note.like(f"{CONTEST_NOTE}%"))
        missed = await session.scalar(
            select(func.count())
            .select_from(Order)
            .where(
                mine(user),
                Order.status.in_(MISSED),
                func.coalesce(Order.closed_at, Order.updated_at) > last_received,
                Order.id.not_in(contested),
            )
        )
        if (missed or 0) >= limit:
            reason = ONE_AT_A_TIME_MISSED
    open_orders = list(
        await session.scalars(
            select(Order)
            .where(
                mine(user),
                Order.source == "market",
                Order.status.in_(await open_codes(session)),
                Order.buyer_received_at.is_(None),
                Order.buyer_not_received_at.is_(None),
            )
            .order_by(Order.created_at)
        )
    )
    return OrderLimit(reason, open_orders)


def option_keys(product: Product) -> list[str]:
    return [*product.option_axes, *([FREE_KEY] if product.free_option else [])]


def missing_options(product: Product, options: dict[str, str]) -> list[str]:
    return [k for k in option_keys(product) if k not in options]


def matching_variants(
    variants: list[ProductVariant], options: dict[str, str]
) -> list[ProductVariant]:
    return [
        v for v in variants if all((v.options or {}).get(k) == val for k, val in options.items())
    ]


def clean_options(product: Product, options: dict[str, str] | None) -> dict[str, str]:
    options = {str(k): str(v).strip() for k, v in (options or {}).items()}
    unknown = [k for k in options if k not in option_keys(product)]
    if unknown or any(not v for v in options.values()):
        exc = ValidationFailedError("these options do not exist on this product", "invalid_options")
        exc.extra = {"field": "options", "product_id": str(product.id), "unknown": unknown}
        raise exc
    return options


def check_option_values(
    product: Product, options: dict[str, str], variants: list[ProductVariant]
) -> None:
    for key, value in options.items():
        if not any((v.options or {}).get(key) == value for v in variants):
            exc = ValidationFailedError(
                "this option does not exist on this product", "invalid_options"
            )
            exc.extra = {"field": "options", "product_id": str(product.id), "unknown": [key]}
            raise exc


def price_now(product: Product, now: datetime | None = None) -> Decimal:
    live = promo_is_live(product, now)
    value = product.promo_price if live else product.price
    return money(value) or Decimal("0.000")  # type: ignore[return-value]


def unit_price(
    product: Product, variant: ProductVariant | None, now: datetime | None = None
) -> Decimal:
    if variant is not None and variant.price is not None:
        return money(variant.price)  # type: ignore[return-value]
    return price_now(product, now)


@dataclass
class StoreLine:
    profile_id: uuid.UUID
    name: str
    slug: str | None
    verification_kind: str | None


async def store_lines(
    session: AsyncSession, profile_ids: list[uuid.UUID]
) -> dict[uuid.UUID, StoreLine]:
    ids = list(dict.fromkeys(profile_ids))
    if not ids:
        return {}
    profiles = {p.id: p for p in await session.scalars(select(Profile).where(Profile.id.in_(ids)))}
    details = {
        d.profile_id: d
        for d in await session.scalars(select(StoreDetails).where(StoreDetails.profile_id.in_(ids)))
    }
    kinds = await verification_kinds(session, ids)
    return {
        pid: StoreLine(
            profile_id=pid,
            name=(details[pid].name if pid in details and details[pid].name else None)
            or p.current_handle
            or p.url,
            slug=details[pid].slug if pid in details else None,
            verification_kind=kinds.get(pid),
        )
        for pid, p in profiles.items()
    }


@dataclass
class DeliveryPlan:
    governorate: str | None
    served: bool | None
    fee: Decimal | None
    delay_days: int | None
    modes: list[str]
    ships_from: str | None
    default_delay_days: int | None

    @property
    def delivers(self) -> bool:
        return any(m in DELIVERED_MODES for m in self.modes)

    def mode_fee(self, mode: str) -> Decimal | None:
        return Decimal("0.000") if mode == PICKUP else self.fee

    def mode_delay(self, mode: str) -> int | None:
        return self.default_delay_days if mode == PICKUP else self.delay_days


async def delivery_plan(
    session: AsyncSession,
    profile_id: uuid.UUID,
    governorate: str | None,
    products: list[Product],
) -> DeliveryPlan:
    row = await session.get(StoreDelivery, profile_id)
    modes = modes_for(row.mode_codes if row is not None else [], products)
    base = DeliveryPlan(
        governorate,
        None if governorate is None else False,
        None,
        None,
        modes,
        row.ships_from_code if row is not None else None,
        row.default_delay_days if row is not None else None,
    )
    if governorate is None or row is None:
        return base
    if any(governorate in (p.excluded_governorates or []) for p in products):
        return base
    sizes = {
        s.code: s.sort for s in await session.scalars(select(ParcelSize).where(ParcelSize.active))
    }
    largest = max(
        (p.parcel_size_code for p in products), key=lambda c: sizes.get(c, 0), default=None
    )
    try:
        quote = await StoreDeliveryService(session).quote(profile_id, governorate, largest)
    except NotFoundError:
        return base
    if not quote.served:
        return base
    base.served = True
    free = bool(products) and all(p.free_delivery for p in products)
    base.fee = Decimal("0.000") if free else money(quote.fee) or Decimal("0.000")
    base.delay_days = quote.delay_days
    return base


async def shop_pickup_address(session: AsyncSession, profile_id: uuid.UUID) -> str | None:
    details = await session.get(StoreDetails, profile_id)
    if details is None or not details.has_shop or not details.shop_address:
        return None
    return details.shop_address


def masked_phone(e164: str) -> str:
    number = phonenumbers.parse(e164)
    national = str(number.national_number)
    hidden = max(len(national) - 3, 0)
    head, tail = "•" * min(hidden, 2), "•" * max(hidden - 2, 0)
    return " ".join(p for p in (f"+{number.country_code}", head, tail, national[-3:]) if p)


async def account_phone_masked(
    session: AsyncSession, crypto: IdentifierCrypto, user: User
) -> str | None:
    if user.phone_identifier_id is None:
        return None
    ident = await session.get(Identifier, user.phone_identifier_id)
    if ident is None:
        return None
    return masked_phone(crypto.decrypt(ident.value_encrypted, aad=ident.type_code))
