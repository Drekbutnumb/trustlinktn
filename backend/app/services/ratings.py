"""Store ratings: opinions with proof of purchase, separate from claims.

Proof:
- a confirmed order from the store's order book, delivered -> published right away
- a photo of a receipt (kind purchase_receipt / delivery_slip / parcel_label /
  payment_receipt) -> a moderator checks it first
Rules: you can't rate your own store; one rating per order / per receipt file;
reused receipt files (same file from another account) are refused. Criteria 1-5:
matches photos, delivery time, communication, packaging. The store can reply once.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence
from app.models.commerce import Order, StoreRating
from app.models.identity import Identifier, Profile
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.identity.profile_url import ParsedProfile, parse_profile_url
from app.services.ownership import OwnershipService
from app.services.permissions import is_staff

CRITERIA = ("matches_photos", "delivery_time", "communication", "packaging")
RECEIPT_KINDS = {"purchase_receipt", "delivery_slip", "parcel_label", "payment_receipt"}


@dataclass
class RatingSummary:
    count: int = 0
    averages: dict[str, float] | None = None


class RatingService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    async def _store(self, store_url: str) -> Profile:
        parsed = parse_profile_url(store_url)
        if not isinstance(parsed, ParsedProfile):
            raise ValidationFailedError("that link is not a store", code="not_a_store")
        ident_hmac = self.crypto.hmac("profile", parsed.key)
        profile = await self.s.scalar(
            select(Profile)
            .join(Identifier, Identifier.id == Profile.identifier_id)
            .where(Identifier.type_code == "profile", Identifier.value_hmac == ident_hmac)
        )
        if profile is None:
            raise NotFoundError("store not found")
        return profile

    async def rate(
        self,
        user: User,
        *,
        store_url: str | None,
        order_id: uuid.UUID | None,
        evidence_id: uuid.UUID | None,
        scores: dict[str, int],
        comment: str | None,
    ) -> StoreRating:
        if (order_id is None) == (evidence_id is None):
            raise ValidationFailedError(
                "give either an order or a receipt photo as proof", code="proof_required"
            )
        if order_id is not None:
            order = await self.s.get(Order, order_id)
            if order is None or order.buyer_user_id != user.id:
                raise NotFoundError("order not found")
            if order.status != "delivered":
                raise AppError("you can rate once the order is delivered", code="not_delivered")
            profile = await self.s.get_one(Profile, order.store_profile_id)
            proof_type, status = "order", "published"
            if await self.s.scalar(select(StoreRating.id).where(StoreRating.order_id == order.id)):
                raise ConflictError("already rated", code="already_rated")
        else:
            if not store_url:
                raise ValidationFailedError("which store?", code="store_required")
            profile = await self._store(store_url)
            ev = await self.s.get(Evidence, evidence_id)
            if (
                ev is None
                or ev.uploader_user_id != user.id
                or ev.status != "uploaded"
                or ev.kind_code not in RECEIPT_KINDS
                or ev.entry_id is not None
            ):
                raise ValidationFailedError(
                    "upload a photo of your receipt first", code="evidence_invalid"
                )
            if ev.duplicate_of_id is not None:
                raise ValidationFailedError(
                    "this receipt file was already submitted by someone else",
                    code="receipt_reused",
                )
            if await self.s.scalar(
                select(StoreRating.id).where(StoreRating.proof_evidence_id == ev.id)
            ):
                raise ConflictError("already rated", code="already_rated")
            proof_type, status = "receipt_photo", "pending"

        owned = {v.profile.id for v in await OwnershipService(self.s, self.crypto).my_stores(user)}
        if profile.id in owned:
            raise ForbiddenError("you can't rate your own store", code="own_store")
        for c in CRITERIA:
            if not 1 <= int(scores.get(c, 0)) <= 5:
                raise ValidationFailedError(f"{c} must be 1-5", code="invalid_score")

        rating = StoreRating(
            profile_id=profile.id,
            rater_user_id=user.id,
            proof_type=proof_type,
            order_id=order_id,
            proof_evidence_id=evidence_id,
            comment=(comment or "").strip() or None,
            status=status,
            **{c: int(scores[c]) for c in CRITERIA},
        )
        self.s.add(rating)
        await self.s.flush()
        await self.s.refresh(rating)
        return rating

    async def reply(self, owner: User, rating_id: uuid.UUID, text: str) -> StoreRating:
        rating = await self.s.get(StoreRating, rating_id, with_for_update=True)
        owned = {v.profile.id for v in await OwnershipService(self.s, self.crypto).my_stores(owner)}
        if rating is None or rating.profile_id not in owned or rating.status != "published":
            raise NotFoundError("rating not found")
        if rating.store_reply:
            raise ConflictError("you already replied", code="already_replied")
        rating.store_reply, rating.replied_at = text.strip(), datetime.now(UTC)
        await self.s.flush()
        return rating

    # ---------- moderation ----------

    async def pending(self) -> list[StoreRating]:
        return list(
            await self.s.scalars(
                select(StoreRating)
                .where(StoreRating.status == "pending")
                .order_by(StoreRating.created_at)
            )
        )

    async def decide(
        self, mod: User, rating_id: uuid.UUID, publish: bool, reason: str
    ) -> StoreRating:
        if not is_staff(mod):
            raise ForbiddenError("not allowed")
        rating = await self.s.get(StoreRating, rating_id, with_for_update=True)
        if rating is None or rating.status != "pending":
            raise NotFoundError("nothing to review")
        if rating.rater_user_id == mod.id:
            raise ForbiddenError("not your own rating", code="conflict_of_interest")
        rating.status = "published" if publish else "rejected"
        rating.reviewed_by = mod.id
        audit(self.s, mod.id, f"rating.{rating.status}", "rating", rating.id, {"reason": reason})
        await self.s.flush()
        return rating

    # ---------- reading ----------

    async def published_for(
        self, profile_ids: list[uuid.UUID], limit: int = 20
    ) -> list[StoreRating]:
        return list(
            await self.s.scalars(
                select(StoreRating)
                .where(StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published")
                .order_by(StoreRating.created_at.desc())
                .limit(limit)
            )
        )

    async def summary(self, profile_ids: list[uuid.UUID]) -> RatingSummary:
        if not profile_ids:
            return RatingSummary()
        row = (
            await self.s.execute(
                select(func.count(), *(func.avg(getattr(StoreRating, c)) for c in CRITERIA)).where(
                    StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published"
                )
            )
        ).one()
        if not row[0]:
            return RatingSummary()
        return RatingSummary(
            count=row[0],
            averages={c: round(float(v), 1) for c, v in zip(CRITERIA, row[1:], strict=True)},
        )
