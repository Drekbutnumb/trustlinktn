"""The saved page's alerts and the store's extras (build map SAV-3, SAV-4): saved searches (the
words and filters of a Marché search, with "new results" as an alert), "Prix à suivre" (the
products of other stores a verified store saved, with their price history) and "Chez vous" (how
many times a store's own products were saved this week).

Everything here is private to the member; a store only ever sees counts of saves, never who. The
alerts themselves are notifications (`saved.price_drop`, `saved.search_new`), written by a daily
job. Logic lives in `app.services.saved_alerts`; these routes only translate. Shapes:
`saved_alerts_schemas.py`.
"""

import uuid

from fastapi import APIRouter, Request, Response

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.api.v1.saved_alerts_schemas import (
    MySavedSearchesOut,
    MySavedSearchIn,
    MySavedSearchOut,
    MySavedSearchPatchIn,
    StoreSavesWeekOut,
    StoreWatchOut,
)
from app.services.saved_alerts.saves_week import saves_this_week
from app.services.saved_alerts.searches import SavedSearchService
from app.services.saved_alerts.watch import WatchService

router = APIRouter(prefix="/api/v1", tags=["saved alerts"])


# ---------- saved searches ----------


@router.get(
    "/me/saved/searches",
    response_model=MySavedSearchesOut,
    summary="My saved searches",
)
async def list_my_saved_searches(user: CurrentUser, session: DbSession) -> MySavedSearchesOut:
    """Signed-in, active member. My saved Marché searches, newest first: the query, the results
    now (`last_count`), how many of them are new since my last look (`new_results`) and whether I
    am told of new ones (`alert_new`). Private: nobody else sees them. `limit` is how many I can
    keep."""
    out = await SavedSearchService(session).list_mine(user)
    await session.commit()  # the stored counts follow
    return out


@router.post(
    "/me/saved/searches",
    response_model=MySavedSearchOut,
    status_code=201,
    summary="Save a search",
)
async def create_my_saved_search(
    body: MySavedSearchIn, user: CurrentUser, session: DbSession
) -> MySavedSearchOut:
    """Signed-in, active member. Keeps the words and filters of a Marché search (`query`: `q`,
    `category`, `governorate`, `price_min`, `price_max`, `sort`; at least the words, a category or a
    price). I have just looked at it: nothing is new yet. With `alert_new` (the default) I am told,
    once a day at most, when it has new results (`saved.search_new`).

    Errors: `409 too_many_searches` (setting `saved_searches_max`), `409 search_already_saved`,
    `422 search_empty`, `phone_number_not_allowed`, `unknown_category`, `unknown_governorate`,
    `invalid_price_range`."""
    out = await SavedSearchService(session).create(user, body)
    await session.commit()
    return out


@router.patch(
    "/me/saved/searches/{search_id}",
    response_model=MySavedSearchOut,
    summary="Change a saved search",
)
async def update_my_saved_search(
    search_id: uuid.UUID, body: MySavedSearchPatchIn, user: CurrentUser, session: DbSession
) -> MySavedSearchOut:
    """Signed-in, active member. Renames one of my saved searches, switches its alert on or off
    (`alert_new`) or writes a private note; only what is sent changes (`name: null` takes the name
    from the words again, `note: null` clears it).

    Errors: `404 search_not_found` (not mine, or taken off my list)."""
    out = await SavedSearchService(session).update(user, search_id, body)
    await session.commit()
    return out


@router.delete(
    "/me/saved/searches/{search_id}",
    status_code=204,
    summary="Delete a saved search",
)
async def delete_my_saved_search(
    search_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> Response:
    """Signed-in, active member. Takes a saved search off my list (kept, never shown again; it
    stops alerting).

    Errors: `404 search_not_found` (not mine, or already taken off)."""
    await SavedSearchService(session).delete(user, search_id)
    await session.commit()
    return Response(status_code=204)


# ---------- the store's extras ----------


@router.get(
    "/me/saved/watch",
    response_model=StoreWatchOut,
    summary="Prix à suivre: the products of other stores I saved",
)
async def list_my_saved_watch(
    request: Request,
    user: CurrentUser,
    session: DbSession,
    settings: AppSettings,
    redis: RedisDep,
) -> StoreWatchOut:
    """Signed-in, active member with a verified store. "Prix à suivre": the products of other stores
    my account saved, as any buyer sees them (the card, today's price), newest saved first. Each
    comes with its `price_history` (oldest first: the first price, each change, the price now) and
    `nearest_own` (my own published product of the same category with the closest price, or null).
    A product no longer shown on the Marché drops out. Nothing is ranked or judged.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await WatchService(
        session,
        user,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    ).watch()


@router.get(
    "/me/store/saves-week",
    response_model=StoreSavesWeekOut,
    summary="Chez vous: how many times my products were saved this week",
)
async def get_my_store_saves_week(user: CurrentUser, session: DbSession) -> StoreSavesWeekOut:
    """Signed-in, active member with a verified store. How many times the store's own products were
    saved in the last 7 Tunis days (`week_start` is the first one): the total and a count per
    product, most saved first. Counts only, never who saved.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await saves_this_week(session, user)
