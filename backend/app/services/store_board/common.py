import uuid
from datetime import datetime

from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.models.commerce import Order
from app.models.users import User
from app.services.my_store import MyStoreRef, require_my_verified_store

CURRENCY = "TND"
PAID_BACK_DAYS = 30
BACK_STATUSES = ("returned", "refused")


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
    return func.coalesce(Order.delivery_mode_code, "carrier") == "carrier"


def cash_waiting_sql() -> ColumnElement[bool]:
    return and_(
        Order.status == "delivered",
        Order.payment_method == "cod",
        carrier_mode_sql(),
        Order.remitted_at.is_(None),
    )


def since_delivered_sql():
    return func.coalesce(Order.delivered_at, Order.created_at)


def whole_days(then: datetime, now: datetime) -> int:
    return max((now - then).days, 0)


async def store_order(
    session: AsyncSession, user: User, order_id: uuid.UUID, *, lock: bool = False
) -> tuple[MyStoreRef, Order]:
    ref = await require_my_verified_store(session, user)
    stmt = select(Order).where(Order.id == order_id, Order.store_profile_id == ref.profile.id)
    order = await session.scalar(stmt.with_for_update() if lock else stmt)
    if order is None:
        raise NotFoundError("order not found")
    return ref, order
