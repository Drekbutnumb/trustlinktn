"""A store's reputation page (DSH-9; drawing `dashboard-desktop`, tab Réputation).

Exactly what the public sees, kept apart from any number the platform computes for itself:
- `public`: the public tier (what the evidence says, never a mark) and the facts record the public
  store page shows (`store_page.facts.facts`: one function, so the two never disagree);
- `months`: the last months in orders and disputes, as counts;
- `disputes`: the public disputes about the store as the public reads them (masked; the section 2
  projection), with the deadline of the store's turn;
- `reviews`: its published reviews of verified purchases, as buyers wrote them (the Avis tab: a
  filter and a sort, `reviews_page` for the next pages, the count of each filter);
- `cards`: its trust cards.

Hard rules: no field is the trust score; the store can neither edit, hide nor curate a dispute or a
review (it may answer, in the thread or under the review); only public disputes, masked; a
buyer's name, phone or address is never here (a review has no author).
"""

import uuid
from datetime import datetime

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.commerce import CardOut
from app.api.v1.store_board_schemas import (
    ReputationDisputeOut,
    ReputationMonthOut,
    ReputationOut,
    ReputationPublicOut,
    ReputationReviewOut,
    ReputationReviewsPageOut,
)
from app.core.crypto import get_crypto
from app.core.tz import TUNIS
from app.models.claims import Claim
from app.models.commerce import Order, StoreRating, TrustCard
from app.models.users import User
from app.services.commerce_facts import finished_sql
from app.services.my_store import require_my_verified_store
from app.services.public_disputes import (
    PublicDisputes,
    _published_sql,
    answered_sql,
    listed_sql,
)
from app.services.ratings import uses_label_words
from app.services.reviews import listing
from app.services.reviews.present import shape_extras
from app.services.reviews.shape import criteria_of, stars_of
from app.services.settings import get_setting
from app.services.store_page.common import profile_ids_of, tunis_month
from app.services.store_page.facts import facts, month_keys, store_keys
from app.services.turns import compute_turns, entries_of, turn_info


class ReputationService:
    def __init__(self, session: AsyncSession, redis=None):
        self.s = session
        self.redis = redis

    async def _int(self, key: str) -> int:
        return int(await get_setting(self.s, key))

    async def reputation(
        self, user: User, *, reviews_filter: str = "all", reviews_sort: str = "newest"
    ) -> ReputationOut:
        ref = await require_my_verified_store(self.s, user)
        profile = ref.profile
        keys = await store_keys(self.s, profile)  # read once, handed to every part
        ids = keys.profile_ids
        record = await facts(self.s, profile.id, redis=self.redis, keys=keys)
        rows_max = await self._int("store_reputation_rows_max")
        disputes = PublicDisputes(self.s, get_crypto())
        return ReputationOut(
            public=ReputationPublicOut(tier=record.evidence_state, facts=record),
            months=await self._months(ids, keys.identifiers),
            disputes=await self._disputes(disputes, profile.id, rows_max),
            reviews=(await self._reviews(ids, rows_max, reviews_filter, reviews_sort))[0],
            review_counts=await listing.counts(self.s, ids),
            cards=await self._cards(user, profile.id),
        )

    # ---------- month by month ----------

    async def _months(
        self, profile_ids: list[uuid.UUID], identifier_ids: list[uuid.UUID]
    ) -> list[ReputationMonthOut]:
        """The last months, oldest first, zeros included. The orders are counted in the month the
        buyer received them (the facts record counts the same way), the disputes in the month they
        were published."""
        keys = month_keys(datetime.now(TUNIS).date(), await self._int("store_reputation_months"))
        received = tunis_month(Order.buyer_received_at)
        orders = {
            m: (finished, yes, no)
            for m, finished, yes, no in (
                await self.s.execute(
                    select(
                        received,
                        func.count(),
                        func.count().filter(
                            Order.outcome_shown_at.is_not(None), Order.as_pictured.is_(True)
                        ),
                        func.count().filter(
                            Order.outcome_shown_at.is_not(None), Order.as_pictured.is_(False)
                        ),
                    )
                    .where(
                        Order.store_profile_id.in_(profile_ids),
                        finished_sql(),
                        received >= keys[0],
                    )
                    .group_by(received)
                )
            ).all()
        }
        published = tunis_month(_published_sql())
        claims = {
            m: (opened, answered, resolved)
            for m, opened, answered, resolved in (
                await self.s.execute(
                    select(
                        published,
                        func.count(),
                        func.count().filter(answered_sql()),
                        func.count().filter(Claim.status == "resolved_by_agreement"),
                    )
                    .where(
                        listed_sql(),
                        Claim.direction == "buyer_to_seller",
                        Claim.target_identifier_id.in_(identifier_ids),
                        published >= keys[0],
                    )
                    .group_by(published)
                )
            ).all()
        }
        out = []
        for key in keys:
            finished, yes, no = orders.get(key, (0, 0, 0))
            opened, answered, resolved = claims.get(key, (0, 0, 0))
            out.append(
                ReputationMonthOut(
                    month=key,
                    orders_finished=finished,
                    went_well=max(finished - no, 0),
                    as_pictured_yes=yes,
                    as_pictured_no=no,
                    disputes_opened=opened,
                    disputes_answered=answered,
                    disputes_resolved=resolved,
                )
            )
        return out

    # ---------- the public disputes ----------

    async def _disputes(
        self, disputes: PublicDisputes, profile_id: uuid.UUID, limit: int
    ) -> list[ReputationDisputeOut]:
        """The store's public disputes, newest activity first: the masked card of section 2, and
        whose turn it is (the store's own deadline when the turn is its)."""
        page = await disputes.of_store(profile_id, None, limit)
        if not page.items:
            return []
        numbers = [c.case_number for c in page.items]
        claims = {
            c.case_number: c
            for c in await self.s.scalars(select(Claim).where(Claim.case_number.in_(numbers)))
        }
        entries = await entries_of(self.s, [c.id for c in claims.values()])
        rounds = await self._int("thread_max_rounds_per_side")
        days = await self._int("thread_turn_window_days")
        out = []
        for card in page.items:
            claim = claims[card.case_number]
            turns = compute_turns(claim, entries.get(claim.id, []), rounds)
            info = turn_info(claim, "respondent", turns, turn_days=days)
            mine = info.holder == "respondent"
            out.append(
                ReputationDisputeOut(
                    claim_id=claim.id,
                    case_number=card.case_number,
                    title=card.title.text,
                    title_withheld=card.title.withheld,
                    public_state=card.public_state,  # type: ignore[arg-type]
                    status=card.status,
                    answered=card.answered,
                    to_answer=mine,
                    deadline=info.deadline if mine else None,
                    opened_at=card.published_at,
                )
            )
        return out

    # ---------- the reviews ----------

    async def reviews_page(
        self,
        user: User,
        *,
        filter_name: str = "all",
        sort: str = "newest",
        cursor: str | None = None,
        limit: int | None = None,
    ) -> ReputationReviewsPageOut:
        """The Avis tab: a page of the store's published reviews (filter, sort, cursor) and the
        count of each filter. The counts ignore the filter that is on."""
        ref = await require_my_verified_store(self.s, user)
        ids = await profile_ids_of(self.s, ref.profile)
        size = max(1, min(limit or await self._int("store_reputation_reviews_page_size"), 50))
        items, next_cursor = await self._reviews(ids, size, filter_name, sort, cursor)
        return ReputationReviewsPageOut(
            counts=await listing.counts(self.s, ids), items=items, next_cursor=next_cursor
        )

    async def _reviews(
        self,
        profile_ids: list[uuid.UUID],
        limit: int,
        filter_name: str = "all",
        sort: str = "newest",
        cursor: str | None = None,
    ) -> tuple[list[ReputationReviewOut], str | None]:
        """Published reviews of verified purchases, in the order asked, as buyers wrote them. A
        text or an answer with a label word stays hidden (the marks stay), as on the public
        page."""
        rows, next_cursor = await listing.page(
            self.s,
            select(StoreRating, Order.reference).outerjoin(Order, Order.id == StoreRating.order_id),
            profile_ids,
            filter_name=filter_name,
            sort=sort,
            cursor=cursor,
            size=limit,
        )
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        # the owner never votes: no viewer
        shapes = await shape_extras(self.s, [r for r, _ in rows])
        out = []
        for rating, reference in rows:
            hide_text = uses_label_words(rating.comment, words)
            hide_reply = uses_label_words(rating.store_reply, words)
            out.append(
                ReputationReviewOut(
                    **shapes[rating.id].model_dump(),
                    rating_id=rating.id,
                    order_reference=reference,
                    stars=stars_of(rating),
                    criteria=criteria_of(rating),
                    text=None if hide_text else rating.comment,
                    text_hidden=hide_text,
                    created_at=rating.created_at,
                    replied=bool(rating.store_reply),
                    reply_text=None if hide_reply else rating.store_reply,
                    reply_hidden=hide_reply,
                )
            )
        return out, next_cursor

    # ---------- the trust cards ----------

    async def _cards(self, user: User, profile_id: uuid.UUID) -> list[CardOut]:
        """The store's live trust cards, as `GET /stores/cards` gives them."""
        rows = await self.s.scalars(
            select(TrustCard)
            .where(
                and_(
                    TrustCard.owner_user_id == user.id,
                    TrustCard.profile_id == profile_id,
                    TrustCard.revoked_at.is_(None),
                )
            )
            .order_by(TrustCard.created_at, TrustCard.id)
        )
        return [CardOut.of(c) for c in rows]
