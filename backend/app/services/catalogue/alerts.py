import uuid
from collections import Counter
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_schemas import (
    MarketAlertCountOut,
    MarketAlertCountsOut,
    MarketAlertOut,
    MarketAlertsOut,
)
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import Product, ProductAlert, ProductVariant
from app.models.users import User
from app.services.catalogue.visibility import get_public_product, owns_store
from app.services.claims import ConflictError
from app.services.inbox import notify_user
from app.services.settings import get_setting

KIND_BACK_IN_STOCK = "product.back_in_stock"


def clean_options(options: dict[str, Any] | None) -> dict[str, str] | None:
    if not options:
        return None
    return {str(k): str(v) for k, v in options.items()}


def matches(wanted: dict[str, str] | None, cell: dict[str, Any] | None) -> bool:
    if not wanted:
        return True
    return all((cell or {}).get(axis) == code for axis, code in wanted.items())


def _live():
    return (ProductAlert.removed_at.is_(None), ProductAlert.notified_at.is_(None))


class AlertService:
    def __init__(self, session: AsyncSession):
        self.s = session

    def _out(self, product_id: uuid.UUID, rows: list[ProductAlert]) -> MarketAlertsOut:
        return MarketAlertsOut(
            product_id=product_id,
            alerts=[
                MarketAlertOut(options=a.options or None, created_at=a.created_at) for a in rows
            ],
        )

    async def mine(self, user: User, product_id: uuid.UUID) -> MarketAlertsOut:
        rows = await self.s.scalars(
            select(ProductAlert)
            .where(ProductAlert.user_id == user.id, ProductAlert.product_id == product_id, *_live())
            .order_by(ProductAlert.created_at, ProductAlert.id)
        )
        return self._out(product_id, list(rows))

    async def put(
        self, user: User, product_id: uuid.UUID, options: dict[str, Any] | None
    ) -> MarketAlertsOut:
        product = await get_public_product(self.s, product_id)
        if await owns_store(self.s, user, product.profile_id):
            raise ConflictError("this is your own product", code="own_product")
        wanted = clean_options(options)
        variants = list(
            await self.s.scalars(
                select(ProductVariant).where(
                    ProductVariant.product_id == product.id, ProductVariant.removed_at.is_(None)
                )
            )
        )
        cells = [v for v in variants if matches(wanted, v.options)]
        if wanted and not cells:
            raise ValidationFailedError("this product has no such option", code="options_invalid")
        if any(v.stock > 0 for v in cells):
            raise ConflictError("this is in stock", code="in_stock")
        existing = await self.s.scalars(
            select(ProductAlert).where(
                ProductAlert.user_id == user.id, ProductAlert.product_id == product.id, *_live()
            )
        )
        if not any((a.options or None) == wanted for a in existing):
            limit = int(await get_setting(self.s, "product_alerts_max"))
            live = await self.s.scalar(
                select(func.count())
                .select_from(ProductAlert)
                .where(ProductAlert.user_id == user.id, *_live())
            )
            if (live or 0) >= limit:
                raise ConflictError(
                    f"you already wait for {limit} products or options", code="too_many_alerts"
                )
            self.s.add(ProductAlert(user_id=user.id, product_id=product.id, options=wanted))
            await self.s.flush()
        return await self.mine(user, product_id)

    async def remove(
        self, user: User, product_id: uuid.UUID, options: dict[str, Any] | None = None
    ) -> MarketAlertsOut:
        wanted = clean_options(options)
        rows = await self.s.scalars(
            select(ProductAlert).where(
                ProductAlert.user_id == user.id, ProductAlert.product_id == product_id, *_live()
            )
        )
        now = datetime.now(UTC)
        for alert in rows:
            if wanted is None or (alert.options or None) == wanted:
                alert.removed_at = now
        await self.s.flush()
        return await self.mine(user, product_id)

    async def counts_for_store(self, user: User, product_id: uuid.UUID) -> MarketAlertCountsOut:
        product = await self.s.get(Product, product_id)
        if (
            product is None
            or product.removed_at is not None
            or not await owns_store(self.s, user, product.profile_id)
        ):
            raise NotFoundError("product not found", code="product_not_found")
        rows = await self.s.scalars(
            select(ProductAlert.options).where(ProductAlert.product_id == product_id, *_live())
        )
        counter: Counter[str] = Counter()
        by_key: dict[str, dict[str, str] | None] = {}
        for options in rows:
            key = repr(sorted(options.items())) if options else ""
            counter[key] += 1
            by_key[key] = options or None
        ordered = sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))
        return MarketAlertCountsOut(
            product_id=product_id,
            total=sum(counter.values()),
            by_options=[MarketAlertCountOut(options=by_key[k], count=n) for k, n in ordered],
        )

    async def notify_back_in_stock(
        self, product_id: uuid.UUID, options: dict[str, Any] | None
    ) -> int:
        product = await self.s.get(Product, product_id)
        if product is None:
            return 0
        try:
            await get_public_product(self.s, product_id)
        except NotFoundError:
            return 0
        cell = {str(k): str(v) for k, v in (options or {}).items()}
        rows = await self.s.scalars(
            select(ProductAlert)
            .where(ProductAlert.product_id == product_id, *_live())
            .with_for_update(skip_locked=True)
        )
        told = 0
        now = datetime.now(UTC)
        for alert in rows:
            if not matches(alert.options, cell):
                continue
            alert.notified_at = now
            await notify_user(
                self.s,
                alert.user_id,
                KIND_BACK_IN_STOCK,
                {"product_id": str(product_id), "options": alert.options or cell or None},
            )
            told += 1
        await self.s.flush()
        return told
