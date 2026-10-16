"""Store ratings: opinions with proof of purchase, separate from claims.

Proof:
- a confirmed order from the store's order book, delivered -> published right away
- a photo of a receipt (kind purchase_receipt / delivery_slip / parcel_label /
  payment_receipt) -> a moderator checks it first
Rules: you can't rate your own store; one rating per order / per receipt file;
reused receipt files (the same file again, from any account) are refused. Criteria 1-5:
matches photos, delivery time, communication, packaging. The store can reply once. A review as
drawn (stars, "comme annoncé", text, photos) is the other shape: app/services/reviews/.
Published ratings are listed publicly (never who rated); a comment or reply that
uses a label word (setting label_words) is hidden, the scores stay.
"""

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence
from app.models.commerce import Order, StoreRating
from app.models.identity import Identifier, IdentifierLink, Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.identity.profile_url import ParsedProfile, parse_profile_url
from app.services.inbox import notify_user
from app.services.ownership import OwnershipService
from app.services.paging import cut, decode_cursor, older_than
from app.services.permissions import is_staff
from app.services.proofs.keep import keep_rating_proof
from app.services.reviews.shape import CRITERIA, mark_sql
from app.services.settings import get_setting


@dataclass
class RatingSummary:
    """`count`: every published rating. `averages`: per criterion, over the ratings of the older
    four-criteria shape (None when there is none). `average`: the one mark of every rating, its
    stars for a review as drawn and the four criteria's mean for an older rating."""

    count: int = 0
    averages: dict[str, float] | None = None
    average: float | None = None

    @classmethod
    def of_row(cls, count: int, average, criteria) -> "RatingSummary":
        """From an aggregate row: the count, the mean mark, the four criteria's means."""
        if not count:
            return cls()
        marks = list(criteria)
        return cls(
            count=count,
            averages=None
            if any(v is None for v in marks)
            else {c: round(float(v), 1) for c, v in zip(CRITERIA, marks, strict=True)},
            average=None if average is None else round(float(average), 1),
        )


@dataclass
class ReviewItem:
    """A pending receipt-photo rating, with what the moderator needs to check it."""

    rating: StoreRating
    store: Profile
    order_reference: str | None


def uses_label_words(text: str | None, words: list[str]) -> bool:
    if not text:
        return False
    low = text.lower()
    return any(re.search(rf"(?<!\w){re.escape(w.lower())}(?!\w)", low) for w in words)


def rater_ids(rating: StoreRating) -> dict[str, str]:
    """The ids a notice to the review's author carries: the review, and its order when it has one
    (the notice opens her order: services/push/links.py)."""
    ids = {"rating_id": str(rating.id)}
    if rating.order_id is not None:
        ids["order_id"] = str(rating.order_id)
    return ids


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
        order_token: str | None = None,
    ) -> StoreRating:
        proofs = [p for p in (order_id, order_token, evidence_id) if p is not None]
        if len(proofs) != 1:
            raise ValidationFailedError(
                "give either an order or a receipt photo as proof", code="proof_required"
            )
        if order_id is not None or order_token is not None:
            order = await self.s.scalar(
                select(Order).where(
                    Order.id == order_id if order_id else Order.confirm_token == order_token
                )
            )
            if order is None or not (
                order.buyer_user_id == user.id
                or order.buyer_identifier_id == user.phone_identifier_id
            ):
                raise NotFoundError("order not found")
            if order.buyer_confirmed_at is None:
                raise AppError("confirm the order first", code="order_not_confirmed")
            # Delivered (also when returned afterwards), or the buyer said "received".
            if order.delivered_at is None and order.buyer_received_at is None:
                raise AppError("you can rate once the order is delivered", code="not_delivered")
            order_id = order.id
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
                or ev.kind_code not in await get_setting(self.s, "rating_proof_kinds")
                or ev.entry_id is not None
            ):
                raise ValidationFailedError(
                    "upload a photo of your receipt first", code="evidence_invalid"
                )
            if await self.s.scalar(
                select(StoreRating.id).where(StoreRating.proof_evidence_id == ev.id)
            ):
                raise ConflictError("already rated", code="already_rated")
            # The same file (same bytes), from anyone, already backs a rating.
            reused = ev.duplicate_of_id is not None or (
                ev.sha256 is not None
                and await self.s.scalar(
                    select(StoreRating.id)
                    .join(Evidence, Evidence.id == StoreRating.proof_evidence_id)
                    .where(Evidence.sha256 == ev.sha256)
                    .limit(1)
                )
            )
            if reused:
                raise ValidationFailedError(
                    "this receipt file was already used for a rating", code="receipt_reused"
                )
            proof_type, status = "receipt_photo", "pending"

        # Lapsed verifications count too: an owner never rates their own store.
        ownership = OwnershipService(self.s, self.crypto)
        owned = {v.profile.id for v in await ownership.my_stores(user, active_only=False)}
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
        if proof_type == "receipt_photo":
            await keep_rating_proof(self.s, user, rating)  # shows in "Mes preuves" too
        if status == "published":
            await self.notify_store(rating)
        return rating

    async def notify_store(self, rating: StoreRating) -> None:
        """The store's current owner gets a bell notification (to reply)."""
        owner_id = await self.s.scalar(
            select(OwnershipPeriod.user_id).where(
                OwnershipPeriod.profile_id == rating.profile_id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
        )
        await notify_user(self.s, owner_id, "rating.new", {"rating_id": str(rating.id)})

    async def reply(self, owner: User, rating_id: uuid.UUID, text: str) -> StoreRating:
        rating = await self.s.get(StoreRating, rating_id, with_for_update=True)
        owned = {v.profile.id for v in await OwnershipService(self.s, self.crypto).my_stores(owner)}
        if rating is None or rating.profile_id not in owned or rating.status != "published":
            raise NotFoundError("rating not found")
        if rating.store_reply:
            raise ConflictError("you already replied", code="already_replied")
        rating.store_reply, rating.replied_at = text.strip(), datetime.now(UTC)
        await notify_user(self.s, rating.rater_user_id, "rating.replied", rater_ids(rating))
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

    async def review_item(self, rating: StoreRating) -> ReviewItem:
        store = await self.s.get_one(Profile, rating.profile_id)
        ref = None
        if rating.order_id:
            ref = await self.s.scalar(select(Order.reference).where(Order.id == rating.order_id))
        return ReviewItem(rating, store, ref)

    async def review_queue(self) -> list[ReviewItem]:
        return [await self.review_item(r) for r in await self.pending()]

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
        await notify_user(
            self.s,
            rating.rater_user_id,
            "rating.decided",
            {**rater_ids(rating), "status": rating.status},
        )
        if publish:
            await self.notify_store(rating)
        await self.s.flush()
        return rating

    # ---------- reading ----------

    async def published_for(
        self,
        profile_ids: list[uuid.UUID],
        limit: int = 20,
        before: datetime | None = None,
        after: tuple[datetime, uuid.UUID] | None = None,
    ) -> list[StoreRating]:
        """Newest first. after: keyset (created_at, id) of the last item already shown."""
        stmt = (
            select(StoreRating)
            .where(StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published")
            .order_by(StoreRating.created_at.desc(), StoreRating.id.desc())
            .limit(limit)
        )
        if before:
            stmt = stmt.where(StoreRating.created_at < before)
        if after:
            stmt = stmt.where(older_than(StoreRating.created_at, StoreRating.id, after))
        return list(await self.s.scalars(stmt))

    async def store_profile_ids(self, profile: Profile) -> list[uuid.UUID]:
        """The store and the profiles linked to it (same set as the summary)."""
        cluster_id = await self.s.scalar(
            select(IdentifierLink.cluster_id).where(
                IdentifierLink.identifier_id == profile.identifier_id,
                IdentifierLink.removed_at.is_(None),
            )
        )
        if cluster_id is None:
            return [profile.id]
        ids = await self.s.scalars(
            select(Profile.id)
            .join(IdentifierLink, IdentifierLink.identifier_id == Profile.identifier_id)
            .where(IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None))
        )
        return list(ids) or [profile.id]

    async def public_page(
        self, store_url: str, limit: int = 20, cursor: str | None = None
    ) -> tuple[list[StoreRating], str | None]:
        """A page of a store's published ratings (lookup by its link: never a browsable
        list) and the cursor of the next page (None: no more)."""
        after = decode_cursor(cursor)
        profile = await self._store(store_url)
        rows = await self.published_for(
            await self.store_profile_ids(profile), limit + 1, after=after
        )
        return cut(rows, limit)

    async def for_owner(
        self, owner: User, store_url: str | None = None, limit: int = 50
    ) -> list[StoreRating]:
        """Published ratings of my stores (to reply to them)."""
        stores = await OwnershipService(self.s, self.crypto).my_stores(owner)
        if not stores:
            raise ForbiddenError("verify your store first", code="store_required")
        ids = [v.profile.id for v in stores if store_url is None or v.profile.url == store_url]
        if not ids:
            raise ValidationFailedError("that store isn't one of yours", code="not_your_store")
        return await self.published_for(ids, limit)

    async def summary(self, profile_ids: list[uuid.UUID]) -> RatingSummary:
        if not profile_ids:
            return RatingSummary()
        row = (
            await self.s.execute(
                select(
                    func.count(),
                    func.avg(mark_sql()),
                    *(func.avg(getattr(StoreRating, c)) for c in CRITERIA),
                ).where(StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published")
            )
        ).one()
        return RatingSummary.of_row(row[0], row[1], row[2:])
