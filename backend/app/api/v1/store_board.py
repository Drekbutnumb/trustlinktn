"""A store's delivery board and reputation (build map DLV-4 and DSH-9, section 9a; drawing
`dashboard-desktop`, tabs Livraison and Réputation). Shapes: `store_board_schemas.py`. Logic:
`app/services/store_board/`.

- `GET /me/store/delivery/board`                     carriers, parcels on the way, parcels that come
                                                     back, the carriers' money;
- `POST /me/store/orders/{order_id}/remitted`        the carrier paid this parcel's cash back;
- `POST /me/store/orders/{order_id}/came-back`       a returned parcel reached the shop again;
- `GET /me/store/reputation`                         what the public sees, month by month, public
                                                     disputes, reviews, trust cards;
- `GET /me/store/reputation/reviews`                 the Avis tab: filtered, sorted, paged.

The zones and fees of the delivery stay `GET|PUT /me/store/delivery`; the moves of an order stay in
`store_orders.py`. Every route is the verified store owner's (`404 no_store`, `403
store_not_verified`): a store account that is not verified yet has a buyer's rights only.

Hard rules: no money passes through the site; no phone or address of a buyer; nothing here is the
trust score, and the store can neither edit nor hide a dispute or a review.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.review_schemas import ReviewFilterQ, ReviewsFilterQ, ReviewSortQ
from app.api.v1.store_board_schemas import (
    CameBackOut,
    DeliveryBoardOut,
    RemitIn,
    RemittedOut,
    ReputationOut,
    ReputationReviewsPageOut,
)
from app.services.store_board.delivery import DeliveryBoardService
from app.services.store_board.reputation import ReputationService

router = APIRouter(prefix="/api/v1", tags=["my store"])


@router.get(
    "/me/store/delivery/board", response_model=DeliveryBoardOut, summary="My store's delivery board"
)
async def get_my_delivery_board(user: CurrentUser, session: DbSession) -> DeliveryBoardOut:
    """The verified store owner. The four sections of "Livraison": `carriers` (the companies it
    works with: parcels on their way, delivered parcels whose cash they hold, the amounts, and the
    part waiting more than `cash_waiting_days` (7) days), `transit` (parcels shipped and not
    delivered, with the days since), `returns` (parcels that come back: marked on their way, then
    "came back"), and `cash` (what companies hold, what they paid back in the last 30 days, and the
    parcels waiting, oldest first, at most `cash_orders_max` (50), to tick one by one). Cash waiting
    is a parcel delivered, paid at delivery and carried by a company, not paid back yet. Nothing
    here shows a buyer's phone or address.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await DeliveryBoardService(session).board(user)


@router.post(
    "/me/store/orders/{order_id}/remitted",
    response_model=RemittedOut,
    summary="Mark a parcel's cash as paid back",
)
async def mark_order_remitted(
    order_id: uuid.UUID, user: CurrentUser, session: DbSession, body: RemitIn | None = None
) -> RemittedOut:
    """The verified store owner. The carrier paid back the cash of this parcel: the date and the
    amount are kept (default: what the buyer paid at the door; never more). One tick per parcel.
    No money passes through TrustLinkTN: this only records what the store was paid.

    Errors: `404 no_store`, `403 store_not_verified`, `404 not_found` (not an order of this
    store), `409 not_remittable` (the order is not delivered, not paid at delivery, or not carried
    by a company), `409 already_remitted`, `422 invalid_amount` (more than the buyer paid)."""
    amount = body.amount if body else None
    out = await DeliveryBoardService(session).remitted(user, order_id, amount)
    await session.commit()
    return out


@router.post(
    "/me/store/orders/{order_id}/came-back",
    response_model=CameBackOut,
    summary="Mark a returned parcel as back at the shop",
)
async def mark_order_came_back(
    order_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> CameBackOut:
    """The verified store owner. A returned (or refused) parcel reached the shop again: the date
    is kept and the quantities of its lines go back on sale if they were not yet (a Marché order).
    Twice is fine: the first date stays.

    Errors: `404 no_store`, `403 store_not_verified`, `404 not_found` (not an order of this
    store), `409 not_returned` (the order is not a parcel on its way back)."""
    out = await DeliveryBoardService(session).came_back(user, order_id)
    await session.commit()
    return out


@router.get("/me/store/reputation", response_model=ReputationOut, summary="My store's reputation")
async def get_my_reputation(
    user: CurrentUser,
    session: DbSession,
    redis: RedisDep,
    reviews_filter: ReviewsFilterQ = "all",
    reviews_sort: ReviewSortQ = "newest",
) -> ReputationOut:
    """The verified store owner. Exactly what the public sees: `public` (the evidence-state tier
    and the facts record of its public page), `months` (the last 6 months, oldest first: orders
    received and how they went, public disputes published, answered, settled), `disputes` (its
    public disputes, masked, with the deadline of its turn), `reviews` (its published reviews of
    verified purchases, as buyers wrote them: answered or not; the first `store_reputation_rows_max`
    rows, in the order of `reviews_sort` and narrowed by `reviews_filter`, see `GET
    /me/store/reputation/reviews` for pages), `review_counts` (how many reviews each filter holds)
    and `cards` (its trust cards). The store can answer a dispute in its thread and a review under
    it, never edit or hide them. No field is the trust score.

    Errors: `404 no_store`, `403 store_not_verified`, `422 invalid_input` (an unknown filter or
    sort)."""
    return await ReputationService(session, redis).reputation(
        user, reviews_filter=reviews_filter, reviews_sort=reviews_sort
    )


@router.get(
    "/me/store/reputation/reviews",
    response_model=ReputationReviewsPageOut,
    summary="My store's reviews, filtered and sorted",
)
async def list_my_reputation_reviews(
    user: CurrentUser,
    session: DbSession,
    filter_: ReviewFilterQ = "all",
    sort: ReviewSortQ = "newest",
    cursor: Annotated[str | None, Query(max_length=512, description="next_cursor")] = None,
    limit: Annotated[int | None, Query(ge=1, le=50, description="reviews per page")] = None,
) -> ReputationReviewsPageOut:
    """The verified store owner. The Avis tab of "Réputation": the store's published reviews of
    verified purchases as buyers wrote them (answered or not, the store's one answer shows), a page
    at a time. `filter` is `all`, `photos` (a photo a moderator checked) or `not_as_described`;
    `sort` is `newest` or `useful` ("Les plus utiles": "utile" votes, then newest);
    `next_cursor` belongs to the sort it came from. `counts` says how many reviews each filter
    holds, whatever filter is on. Each review names its `product` (the first line of its order,
    when the Marché still shows it). "Utile" only orders the list: it never touches a tier, a
    fact or a rating; the store can answer a review once, never edit or hide it.

    Errors: `404 no_store`, `403 store_not_verified`, `422 invalid_cursor`, `invalid_input` (an
    unknown filter or sort)."""
    return await ReputationService(session).reviews_page(
        user, filter_name=filter_, sort=sort, cursor=cursor, limit=limit
    )
