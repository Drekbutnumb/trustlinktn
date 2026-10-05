"""The moderators' side of the catalogue (CAT-10): sensitive categories (Beauté, Alimentation…)
are checked before a product goes online, and a moderator can take any product down.

- `GET /admin/products/review`: the queue, oldest first, with the photos and the sheet.
- A decision: approve (the product goes `published`, or `scheduled` when the store chose a day) or
  refuse (a written reason is required; the store can edit and send it again).
- Remove: any product that is not removed already; a written reason is required.
- Every decision is an event of the product, an audit entry and a notification to its store
  (`product.approved`, `product.refused`, `product.removed`, payload `product_id`). A moderator
  decides: nothing here is automatic and the AI never gates a publication.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.product_schemas import (
    ProductDecisionOut,
    ProductReviewItemOut,
    ProductReviewPage,
    ProductReviewStoreOut,
)
from app.core.errors import ValidationFailedError
from app.models.catalogue import Product, ProductEvent
from app.models.community import Media
from app.models.identity import Profile
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.audit import audit
from app.services.catalogue.common import (
    ProductNotFoundError,
    ProductStateError,
    go_live,
    log_event,
    money,
    shown_price,
    stock_of,
)
from app.services.catalogue.products import extra_lines_out, facts_out
from app.services.community.present import Presenter
from app.services.inbox import notify_user

QUEUE_MAX = 100


class ProductReviewService:
    def __init__(self, session: AsyncSession, presenter: Presenter):
        self.s = session
        self.presenter = presenter

    # ---------- the queue ----------

    async def queue(self, limit: int = 50) -> ProductReviewPage:
        """Products waiting for a first look (or a second one after a refusal), oldest first."""
        limit = min(max(limit, 1), QUEUE_MAX)
        sent_at = (
            select(ProductEvent.product_id, func.max(ProductEvent.created_at).label("at"))
            .where(ProductEvent.kind == "submitted")
            .group_by(ProductEvent.product_id)
            .subquery()
        )
        base = (
            select(Product, sent_at.c.at)
            .join(sent_at, sent_at.c.product_id == Product.id, isouter=True)
            .where(Product.status == "review")
        )
        total = await self.s.scalar(
            select(func.count()).select_from(Product).where(Product.status == "review")
        )
        rows = (
            await self.s.execute(
                base.order_by(func.coalesce(sent_at.c.at, Product.updated_at), Product.id)
                .limit(limit)
                .execution_options(populate_existing=True)
            )
        ).all()
        return ProductReviewPage(
            items=[await self._item(p, at or p.updated_at) for p, at in rows], total=total or 0
        )

    async def _item(self, product: Product, submitted_at: datetime) -> ProductReviewItemOut:
        profile = await self.s.get_one(Profile, product.profile_id)
        details = await self.s.get(StoreDetails, product.profile_id)
        photos = list(
            await self.s.scalars(
                select(Media)
                .where(Media.product_id == product.id)
                .order_by(Media.position, Media.id)
            )
        )
        _, stock = await stock_of(self.s, product.id)
        return ProductReviewItemOut(
            id=product.id,
            store=ProductReviewStoreOut(
                profile_id=profile.id,
                platform=profile.platform_code,
                handle=profile.current_handle,
                url=profile.url,
                name=(details.name if details else None) or profile.current_handle,
            ),
            category_code=product.category_code,
            type_code=product.type_code,
            name=product.name,
            description=product.description,
            price=shown_price(product),
            condition_code=product.condition_code,
            warranty_months=product.warranty_months,
            warranty_by=product.warranty_by,
            facts=facts_out(product.facts),
            extra_lines=extra_lines_out(product.extra_lines),
            hashtags=list(product.hashtags),
            stock_total=stock,
            photos=await self.presenter.media(photos),
            release_at=product.release_at,
            review_note=product.review_note,
            submitted_at=submitted_at,
        )

    # ---------- decisions ----------

    async def _locked(self, product_id: uuid.UUID) -> Product:
        product = await self.s.scalar(
            select(Product)
            .where(Product.id == product_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if product is None:
            raise ProductNotFoundError("product not found")
        return product

    async def decide(
        self, staff: User, product_id: uuid.UUID, decision: str, reason: str | None
    ) -> ProductDecisionOut:
        """Approve or refuse a product in review (`409 product_state_invalid` otherwise;
        `422 reason_required` to refuse without words)."""
        product = await self._locked(product_id)
        if product.status != "review":
            raise ProductStateError("this product is not waiting for a decision", product.status)
        words = (reason or "").replace(chr(0), "").strip()
        now = datetime.now(UTC)
        if decision == "refuse":
            if len(words) < 3:
                raise ValidationFailedError(
                    "a refusal needs a written reason", code="reason_required"
                )
            product.status = "refused"
            product.release_at = None
            log_event(self.s, product.id, "refused", {"reason": words})
            kind = "product.refused"
        else:
            kind = "product.approved"
            log_event(self.s, product.id, "approved", {"reason": words} if words else {})
            if product.release_at is not None and product.release_at > now:
                product.status = "scheduled"
            else:
                go_live(self.s, product, now)
        product.review_note = words or None
        product.reviewed_by, product.reviewed_at = staff.id, now
        audit(
            self.s,
            staff.id,
            kind,
            "product",
            product.id,
            {"reason": words or None, "category": product.category_code},
        )
        await notify_user(self.s, product.owner_user_id, kind, {"product_id": str(product.id)})
        await self.s.flush()
        return self._decided(product)

    async def remove(self, staff: User, product_id: uuid.UUID, reason: str) -> ProductDecisionOut:
        """Takes a product down for good (the store's history keeps it): a written reason."""
        product = await self._locked(product_id)
        if product.status == "removed":
            raise ProductStateError("this product is already removed", product.status)
        words = reason.replace(chr(0), "").strip()
        if len(words) < 3:
            raise ValidationFailedError("a removal needs a written reason", code="reason_required")
        now = datetime.now(UTC)
        product.status = "removed"
        product.removed_at = now
        product.review_note = words
        product.reviewed_by, product.reviewed_at = staff.id, now
        log_event(self.s, product.id, "removed", {"by": "moderator", "reason": words})
        audit(
            self.s,
            staff.id,
            "product.removed",
            "product",
            product.id,
            {"reason": words, "price": str(money(product.price))},
        )
        await notify_user(
            self.s, product.owner_user_id, "product.removed", {"product_id": str(product.id)}
        )
        await self.s.flush()
        return self._decided(product)

    @staticmethod
    def _decided(product: Product) -> ProductDecisionOut:
        return ProductDecisionOut(
            id=product.id,
            status=product.status,
            published_at=product.published_at,
            release_at=product.release_at,
        )
