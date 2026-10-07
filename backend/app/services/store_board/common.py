"""What the delivery board shares: the errors, and the SQL conditions on orders.

- A parcel is carried by a company when the order's delivery mode is `carrier` (a book order has no
  mode: its store sends it with a company). Pickup and the store's own delivery are paid to the
  store itself: no carrier owes anything.
- Cash waiting = delivered, paid at delivery (`cod`), carried by a company, not yet remitted. The
  amount is what the buyer paid at the door (`orders.total`).
- A parcel on its way back is an order `returned` (or `refused` at the door): it reached the shop
  again when `return_received_at` is set.
"""

import uuid
from datetime import datetime

from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.models.commerce import Order
from app.models.users import User
from app.services.my_store import MyStoreRef, require_my_verified_store

CURRENCY = "TND"
PAID_BACK_DAYS = 30  # the window of `cash.paid_back_30_days`
BACK_STATUSES = ("returned", "refused")  # the parcels that come back to the shop


class NotRemittableError(AppError):
    status_code = 409
    code = "not_remittable"


class AlreadyRemittedError(AppError):
    status_code = 409
    code = "already_remitted"


class NotReturnedError(AppError):
    status_code = 409
    code = "not_returned"


class InvalidAmountError(AppError):
    status_code = 422
    code = "invalid_amount"


def carrier_mode_sql() -> ColumnElement[bool]:
    """SQL condition: a company carries this parcel (the mode `carrier`, or a book order)."""
    return func.coalesce(Order.delivery_mode_code, "carrier") == "carrier"


def cash_waiting_sql() -> ColumnElement[bool]:
    """SQL condition: delivered, paid at delivery, carried by a company, not yet paid back."""
    return and_(
        Order.status == "delivered",
        Order.payment_method == "cod",
        carrier_mode_sql(),
        Order.remitted_at.is_(None),
    )


def since_delivered_sql():
    """SQL expression: since when the carrier holds the cash (the delivery day)."""
    return func.coalesce(Order.delivered_at, Order.created_at)


def whole_days(then: datetime, now: datetime) -> int:
    """Whole days from `then` to `now` (never below 0)."""
    return max((now - then).days, 0)


async def store_order(
    session: AsyncSession, user: User, order_id: uuid.UUID, *, lock: bool = False
) -> tuple[MyStoreRef, Order]:
    """The account's verified store and one of its orders (`404 not_found` for any other)."""
    ref = await require_my_verified_store(session, user)
    stmt = select(Order).where(Order.id == order_id, Order.store_profile_id == ref.profile.id)
    order = await session.scalar(stmt.with_for_update() if lock else stmt)
    if order is None:
        raise NotFoundError("order not found")
    return ref, order
