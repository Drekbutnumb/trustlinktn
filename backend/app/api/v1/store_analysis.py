"""A store's Analyse and Audience tabs (build map DSH-4 and DSH-5, section 9b; drawing
`dashboard-desktop`). Shapes: `store_analysis_schemas.py`. Logic: `app/services/store_analysis/`.

- `POST /market/views`              product views recorded (anyone, signed in or not);
- `GET /me/store/analysis?days=`    the four answers: where the store loses money, what sells, is it
                                    as pictured, is its carrier reliable (and orders by day, hour);
- `GET /me/store/audience?days=`    who saw its products, in numbers: places, governorates, hours,
                                    actions, community posts.

The two `/me/store` routes are the verified store owner's (`404 no_store`, `403
store_not_verified`): a store that is not verified yet has a buyer's rights only. Numbers only:
never who looked or who ordered, a cell under 5 people is hidden, never the trust score, never a
buyer's phone or address.
"""

from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.api.deps import CurrentUser, DbSession, OptionalUser, RedisDep
from app.api.v1.store_analysis_schemas import ProductViewsIn, StoreAnalysisOut, StoreAudienceOut
from app.services.store_analysis.analysis import AnalysisService
from app.services.store_analysis.audience import AudienceService
from app.services.store_analysis.views import Viewer, ViewRecorder

router = APIRouter(prefix="/api/v1")

Days = Annotated[
    int | None,
    Query(ge=1, le=366, description="the period in days: 7, 30 or 90 (the setting; default 30)"),
]


@router.post(
    "/market/views",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Record product views",
    tags=["market"],
)
async def record_product_views(
    body: ProductViewsIn,
    request: Request,
    session: DbSession,
    viewer: OptionalUser,
    redis: RedisDep,
) -> Response:
    """Public, no sign-in needed (a signed-in reader is counted as one person, else the
    `X-Device-Key` header, else the address and browser). The web app says where products were
    seen (`place`: `market_feed`, `market_search`, `store_page`, `community_post`,
    `product_window`, `saved`, `home`), up to 60 `product_ids` on screen, and `opened_id` for the
    product whose window was opened from there; `governorate` is the reader's (default: the one
    saved with the account). What is kept is a keyed hash of the reader, never who: the store sees
    numbers only (Audience, Analyse), with any cell under 5 people hidden. The same reader, product
    and place count once per 30 minutes; a store's own views are not counted; a product the Marché
    does not show is left out without a word. Always `204`.

    Errors: `422 invalid_place`, `422 too_many_products`, `422 nothing_to_record` (no id sent),
    `422 unknown_governorate`; `429 rate_limited`."""
    who = Viewer(
        user=viewer,
        device_key=request.headers.get("x-device-key"),
        ip=request.client.host if request.client else "unknown",
        user_agent=request.headers.get("user-agent", ""),
    )
    await ViewRecorder(session, redis).record(
        who,
        place=body.place,
        product_ids=body.product_ids,
        opened_id=body.opened_id,
        governorate=body.governorate,
    )
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/me/store/analysis",
    response_model=StoreAnalysisOut,
    summary="My store's four answers",
    tags=["my store"],
)
async def get_my_store_analysis(
    user: CurrentUser, session: DbSession, days: Days = None
) -> StoreAnalysisOut:
    """The verified store owner. The store's own figures for the last `days` days (7, 30 or 90;
    default 30), and the period before for comparison: `losses` (parcels sent and those that came
    back, the delivery fees lost, by governorate and by reason when the store said it, and the
    governorates where its rule "call before shipping" is on), `sells` (for each product: the
    people who saw it and opened it, the saves, the orders and the orders per 100 people who saw
    it; under 5 people the views and the rate are hidden: `under_five`), `pictured` ("comme sur la
    photo": the answers that are shown, in all and by product), `carriers` (parcels, returns and
    the median days to deliver, per company), `per_day` (orders per Tunis day, with the same day
    of the period before) and `hours` (orders per hour of the day). Numbers only: no buyer is
    named, no phone, no address.

    Errors: `404 no_store`, `403 store_not_verified`, `422 invalid_period`."""
    return await AnalysisService(session).analysis(user, days)


@router.get(
    "/me/store/audience",
    response_model=StoreAudienceOut,
    summary="My store's audience",
    tags=["my store"],
)
async def get_my_store_audience(
    user: CurrentUser, session: DbSession, days: Days = None
) -> StoreAudienceOut:
    """The verified store owner. Who saw the store's products in the last `days` days (7, 30 or 90;
    default 30), in numbers: `people` (different readers) and `views`, `interactions` (saves of its
    products, "utile" and shares on its posts, questions under its products, new followers),
    `followers`, `deltas` against the period before (in %; followers in units), `places` (where
    products were seen, with the people, views and opens of each), `governorates` (people per
    governorate), `hours` (views per hour of the day), `actions` and `posts` (its community posts
    of the period with their numbers). A place or a governorate with fewer than 5 people is
    `under_five`: no number ("moins de 5"). Never who looked.

    Errors: `404 no_store`, `403 store_not_verified`, `422 invalid_period`."""
    return await AudienceService(session).audience(user, days)
