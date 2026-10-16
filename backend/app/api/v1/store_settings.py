"""A store's own settings (build map ACC-8, section 8b-2; drawing `settings-desktop`, store view):
the switches of its settings page, pause / resume, close with an SMS code, reopen. Shapes:
`store_settings_schemas.py`. Logic: `app/services/store_settings/`.

Every route is the verified store owner's (`404 no_store`, `403 store_not_verified`): a store
account that is not verified yet has a buyer's rights only.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.api.deps import CurrentUser, DbSession, get_auth_service
from app.api.v1.auth import client_ip
from app.api.v1.store_settings_schemas import (
    StoreCloseIn,
    StoreCloseStartOut,
    StoreHolidaysIn,
    StoreSettingsOut,
    StoreSettingsPatchIn,
)
from app.core.crypto import get_crypto
from app.services.auth import AuthService
from app.services.store_settings.holidays import StoreHolidayService
from app.services.store_settings.lifecycle import StoreLifecycleService
from app.services.store_settings.view import StoreSettingsService

router = APIRouter(prefix="/api/v1", tags=["my store"])

Auth = Annotated[AuthService, Depends(get_auth_service)]


@router.get("/me/store/settings", response_model=StoreSettingsOut, summary="My store's settings")
async def get_my_store_settings(user: CurrentUser, session: DbSession) -> StoreSettingsOut:
    """The verified store owner. Where the store stands (`in_preparation`, `open`, `paused`,
    `closed` with `reopen_until`), what it sells (the categories of its published products), the
    switches of its settings page (`show_phone_without_click`, `public_questions`,
    `daily_summary`), the delivery modes `pickup` and `own_delivery`, its own business number
    (E.164, never the owner's phone) and what the page needs to link to it (`profile_id`, `slug`).

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await StoreSettingsService(session, get_crypto()).get(user)


@router.patch(
    "/me/store/settings", response_model=StoreSettingsOut, summary="Change my store's settings"
)
async def update_my_store_settings(
    body: StoreSettingsPatchIn, user: CurrentUser, session: DbSession
) -> StoreSettingsOut:
    """The verified store owner. Saves the switches sent: `show_phone_without_click` (the
    business number on the public page without a click), `public_questions` (off: a question under
    a product answers `403 public_questions_off`; a private question stays), `daily_summary` (the
    morning summary), `pickup` and `own_delivery` (the delivery modes of the same names). Every
    change is logged. Returns the settings.

    Errors: `404 no_store`, `403 store_not_verified`, `409 delivery_not_set` (a delivery mode
    while the store has not set its delivery)."""
    out = await StoreSettingsService(session, get_crypto()).update(user, body)
    await session.commit()
    return out


@router.post("/me/store/pause", response_model=StoreSettingsOut, summary="Pause my store")
async def pause_my_store(user: CurrentUser, auth: Auth) -> StoreSettingsOut:
    """The verified store owner. `open` -> `paused`: the store and its products stay on the Marché
    and its page, but nobody can add a product to a basket or place a new order
    (`409 store_paused`); the orders already placed go on. Returns the settings.

    Errors: `404 no_store`, `403 store_not_verified`, `409 store_not_open`."""
    out = await StoreLifecycleService(auth).pause(user)
    await auth.s.commit()
    return out


@router.post("/me/store/resume", response_model=StoreSettingsOut, summary="Resume my store")
async def resume_my_store(user: CurrentUser, auth: Auth) -> StoreSettingsOut:
    """The verified store owner. `paused` -> `open`. Returns the settings.

    Errors: `404 no_store`, `403 store_not_verified`, `409 store_not_paused`."""
    out = await StoreLifecycleService(auth).resume(user)
    await auth.s.commit()
    return out


@router.post(
    "/me/store/close/start",
    response_model=StoreCloseStartOut,
    summary="Ask for the code to close my store",
)
async def start_store_close(request: Request, user: CurrentUser, auth: Auth) -> StoreCloseStartOut:
    """The verified store owner. Texts a 6-digit code to the owner's own number (the account's
    phone, never the store's business number). `POST /me/store/close` takes it back.

    Errors: `404 no_store`, `403 store_not_verified`, `409 store_not_open` (only an open or
    paused store can close), `409 store_closed`, `429 rate_limited` (the sign-up's code limits)."""
    challenge_id, expires_at = await StoreLifecycleService(auth).close_start(
        user, client_ip(request)
    )
    await auth.s.commit()
    return StoreCloseStartOut(challenge_id=challenge_id, expires_at=expires_at)


@router.post("/me/store/close", response_model=StoreSettingsOut, summary="Close my store")
async def close_my_store(body: StoreCloseIn, user: CurrentUser, auth: Auth) -> StoreSettingsOut:
    """The verified store owner, with the typed store name (case and spaces ignored) and the code
    texted by `POST /me/store/close/start`. The store closes: its products leave the Marché and the
    baskets, no new order (`409 store_closed`), the orders in progress go on to the end. Its page
    stays public with its facts, reviews and disputes (status `closed`). It can be reopened for
    `store_reopen_days` (30) days. Returns the settings.

    Errors: `404 no_store`, `403 store_not_verified`, `409 store_not_open`, `409 store_closed`,
    `422 name_mismatch` (the code is not used), `401 otp_invalid` (wrong code, expired, replaced by
    a newer one, or not this account's), `401 otp_locked`."""
    out = await StoreLifecycleService(auth).close(user, body.challenge_id, body.code, body.name)
    await auth.s.commit()
    return out


@router.post("/me/store/reopen", response_model=StoreSettingsOut, summary="Reopen my store")
async def reopen_my_store(user: CurrentUser, auth: Auth) -> StoreSettingsOut:
    """The verified store owner. `closed` -> `open`, within `store_reopen_days` (30) days of the
    closing. Returns the settings.

    Errors: `404 no_store`, `403 store_not_verified`, `409 store_not_closed`, `409
    reopen_window_over`."""
    out = await StoreLifecycleService(auth).reopen(user)
    await auth.s.commit()
    return out


@router.put(
    "/me/store/holidays", response_model=StoreSettingsOut, summary="Plan my store's holidays"
)
async def plan_my_store_holidays(
    body: StoreHolidaysIn, user: CurrentUser, session: DbSession
) -> StoreSettingsOut:
    """The verified store owner. "Congés prévus": from `first_day` to `last_day` (Tunis days, both
    included) the store pauses itself (`paused_by: holiday`): it stays visible, nobody can place a
    new order, the orders already placed go on; it reopens by itself the day after. A range that
    holds today pauses an open store at once. A store the owner paused herself stays paused when
    the holidays end. Replaces the planned holidays; logged. Returns the settings.

    Errors: `404 no_store`, `403 store_not_verified`, `409 store_not_open` (in preparation or
    closed), `422 holidays_invalid` (the last day before the first or already over, more than
    `store_holiday_max_days` days, a first day in the past)."""
    out = await StoreHolidayService(session, get_crypto()).plan(user, body.first_day, body.last_day)
    await session.commit()
    return out


@router.delete(
    "/me/store/holidays", response_model=StoreSettingsOut, summary="Cancel my store's holidays"
)
async def cancel_my_store_holidays(user: CurrentUser, session: DbSession) -> StoreSettingsOut:
    """The verified store owner. No holidays any more; a store they paused reopens now. Returns
    the settings.

    Errors: `404 no_store`, `403 store_not_verified`."""
    out = await StoreHolidayService(session, get_crypto()).cancel(user)
    await session.commit()
    return out
