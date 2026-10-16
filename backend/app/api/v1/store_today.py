"""A store's "Aujourd'hui", its search bar and its automatic rules (build map DSH-1, DSH-2, ACC-8;
drawing `dashboard-desktop`). Shapes: `store_today_schemas.py`. Logic: `app/services/store_today/`.

Every route is the verified store owner's (`404 no_store`, `403 store_not_verified`): a store
account that is not verified yet has a buyer's rights only. Nothing here carries a buyer's phone or
address (they stay inside one order, logged), and nothing edits the store's facts record.
"""

from typing import Annotated

from fastapi import APIRouter, Path, Query

from app.api.deps import CurrentUser, DbSession
from app.api.v1.store_today_schemas import (
    StoreRulesIn,
    StoreRulesOut,
    StoreSearchOut,
    StoreTabCountsOut,
    TaskSnoozeOut,
    TaskSnoozesClearedOut,
    TodayGlanceOut,
    TodayOut,
    WeeklySummaryPreviewOut,
)
from app.services.store_today.glance import GlanceService
from app.services.store_today.rules_service import StoreRulesService
from app.services.store_today.search import StoreSearchService
from app.services.store_today.snooze import TaskSnoozeService
from app.services.store_today.today import TodayService
from app.services.store_today.weekly import preview as weekly_preview

router = APIRouter(prefix="/api/v1", tags=["my store"])


@router.get("/me/store/today", response_model=TodayOut, summary="My store's queue of the day")
async def get_my_store_today(user: CurrentUser, session: DbSession) -> TodayOut:
    """The verified store owner. Everything that waits for the store, one task each, in three
    groups by Tunis time: `tonight` (a deadline before the end of today, late ones included),
    `tomorrow`, `anytime` (later, or none); a group with no task is left out; soonest deadline
    first, none last. Task kinds: `order_to_confirm` (deadline: when it cancels itself),
    `order_to_ship` and `call_before` (the promised day), `dispute_to_answer` (the turn's
    deadline), `question`, `review_to_answer`, `order_finished` (when "tout s'est bien passé ?"
    goes automatic), `low_stock`. Each task carries the one object it is about (`order`, `claim`,
    `question`, `review`, `product`); a task's `key` is stable. `tiles` count everything, even what
    the lists cut (`store_today_tasks_per_kind`). A buyer's phone and address are never here.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await TodayService(session).get(user)


@router.get("/me/store/search", response_model=StoreSearchOut, summary="Search my store's things")
async def search_my_store(
    user: CurrentUser,
    session: DbSession,
    q: Annotated[str, Query(max_length=80, description="2 characters at least")],
) -> StoreSearchOut:
    """The verified store owner. Its orders by reference (or part of it) and its products by name
    or hashtag, 5 of each at most (`store_search_results`). A query that looks like a phone number
    searches nothing (empty lists): numbers are checked in Vérifier.

    Errors: `404 no_store`, `403 store_not_verified`, `422 query_too_short`."""
    return await StoreSearchService(session).search(user, q)


@router.get("/me/store/rules", response_model=StoreRulesOut, summary="My store's automatic rules")
async def get_my_store_rules(user: CurrentUser, session: DbSession) -> StoreRulesOut:
    """The verified store owner. Its four automatic rules and the Monday summary: a rule that was
    never saved is off (the Monday summary starts on). `auto_confirm_in_stock`: a placed Marché
    order whose every line is in stock is confirmed at once; `message_on_ship`: shipping an order
    writes "Votre colis est parti" in its conversation; `call_before`: governorates whose confirmed
    orders show a "call before" task; `photo_before_ship`: the packing list asks for a photo of each
    parcel (`photo_asked`).

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await StoreRulesService(session).get(user)


@router.put("/me/store/rules", response_model=StoreRulesOut, summary="Set my store's rules")
async def put_my_store_rules(
    body: StoreRulesIn, user: CurrentUser, session: DbSession
) -> StoreRulesOut:
    """The verified store owner. Saves the rules sent (a field left out stays as it is; a full body
    replaces them all; `call_before` is the whole list of governorate codes). Each change is
    logged (`store_detail_changes`). Returns the rules.

    Errors: `404 no_store`, `403 store_not_verified`, `422 invalid_governorate` (a code that is not
    one of the 24 governorates, listed in `unknown`)."""
    out = await StoreRulesService(session).update(user, body)
    await session.commit()
    return out


@router.get(
    "/me/store/today/glance",
    response_model=TodayGlanceOut,
    summary="The top of my store's queue of the day",
)
async def get_my_store_glance(user: CurrentUser, session: DbSession) -> TodayGlanceOut:
    """The verified store owner. What waits in one number and the most urgent task, what moved
    since yesterday at this hour (orders, questions, reviews, parcels delivered), orders today
    against yesterday at the same hour, parcels to ship, the cash the carriers still hold, the reply
    time its public page shows, the last seven days of orders and the seven before. Numbers only.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await GlanceService(session).glance(user)


@router.get(
    "/me/store/tab-counts",
    response_model=StoreTabCountsOut,
    summary="The numbers on my store's tabs",
)
async def get_my_store_tab_counts(user: CurrentUser, session: DbSession) -> StoreTabCountsOut:
    """The verified store owner. The tasks waiting today, the orders to act on (to confirm + to
    ship), the conversations with something unread, the disputes and reviews to answer.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await GlanceService(session).tab_counts(user)


@router.post(
    "/me/store/today/tasks/{task_key}/snooze",
    response_model=TaskSnoozeOut,
    summary="Put a task off until tomorrow",
)
async def snooze_my_store_task(
    user: CurrentUser,
    session: DbSession,
    task_key: Annotated[str, Path(max_length=120, description="a task's `key` (`<kind>:<id>`)")],
) -> TaskSnoozeOut:
    """The verified store owner. "Rappeler demain": the task leaves the queue of the day until
    tomorrow morning (`store_task_snooze_hour`, Tunis time), then comes back by itself. Only the
    kinds without a hard deadline (`store_task_snooze_kinds`: a question, a review, low stock); the
    tiles still count it. Nothing public changes. Put off again: the same answer.

    Errors: `404 no_store`, `403 store_not_verified`, `422 task_not_snoozable`, `404
    task_not_found` (not in the queue now)."""
    out = await TaskSnoozeService(session).snooze(user, task_key)
    await session.commit()
    return out


@router.delete(
    "/me/store/today/snoozes",
    response_model=TaskSnoozesClearedOut,
    summary="Bring the put-off tasks back",
)
async def restore_my_store_tasks(user: CurrentUser, session: DbSession) -> TaskSnoozesClearedOut:
    """The verified store owner. "Les remettre": every task put off comes back in the queue now
    (the rows stay, with `cleared_at`).

    Errors: `404 no_store`, `403 store_not_verified`."""
    restored = await TaskSnoozeService(session).restore_all(user)
    await session.commit()
    return TaskSnoozesClearedOut(restored=restored)


@router.get(
    "/me/store/weekly-summary/preview",
    response_model=WeeklySummaryPreviewOut,
    summary="What my Monday summary says",
)
async def preview_my_weekly_summary(
    user: CurrentUser, session: DbSession
) -> WeeklySummaryPreviewOut:
    """The verified store owner. "Ce que vous recevrez lundi à 9 h": the Monday summary with the
    numbers of the last whole week (Monday to Sunday, Tunis days), when the next one goes out,
    whether the switch is on and whether there would be anything to send. Numbers, ids and names.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await weekly_preview(session, user)
