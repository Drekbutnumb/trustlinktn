import uuid
from datetime import UTC, date, datetime, timedelta

from redis.asyncio import Redis

from app.api.v1.store_order_schemas import StoreOrderDetailOut, StoreOrderItemOut
from app.core.errors import ValidationFailedError
from app.core.tz import tunis_today
from app.models.commerce import Order, OrderEvent
from app.models.messaging import Conversation
from app.models.users import User
from app.services.conversations.guards import mask_numbers
from app.services.conversations.service import ConversationService
from app.services.inbox import notify_user
from app.services.market_orders.buyer import BuyerOrders
from app.services.market_orders.day_proposal import (
    ANOTHER_DAY_NOTE,
    DAY_STATES,
    EXPECTED_CHANGED_NOTE,
    day_event_note,
    pending_proposal,
)
from app.services.market_orders.store import OrderStateError, StoreOrderService
from app.services.order_flow import move
from app.services.settings import get_setting

CANCELLED_BY_STORE_NOTE = "cancelled by the store"

ANOTHER_DAY_STATES = DAY_STATES
SAYING = "Je ne serai pas là. Je peux recevoir ma commande le {day}."


async def another_day(
    buyer: BuyerOrders,
    user: User,
    order_id: uuid.UUID,
    day: date,
    note: str | None,
    redis: Redis | None,
) -> tuple[Order, Conversation]:
    session = buyer.s
    order = await buyer.get(user, order_id, lock=True)
    if order.status not in ANOTHER_DAY_STATES:
        raise OrderStateError("another day is asked for a confirmed or shipped order", order)
    today = tunis_today()
    last = today + timedelta(days=int(await get_setting(session, "order_another_day_max_days")))
    if day < today:
        raise ValidationFailedError("choose a day from today on", code="day_invalid")
    if day > last:
        raise ValidationFailedError(f"choose a day before {last:%d/%m/%Y}", code="day_too_far")
    words = " ".join((note or "").split()) or None
    if words is not None:
        limit = int(await get_setting(session, "order_another_day_note_max_chars"))
        if len(words) > limit:
            raise ValidationFailedError(
                f"the note holds at most {limit} characters", code="note_too_long"
            )
    text = SAYING.format(day=f"{day:%d/%m/%Y}") + (f" {words}" if words else "")
    conversation, _ = await ConversationService(session, redis).open(
        user, order_id=order.id, body=text
    )
    kept = {"day": day.isoformat(), "note": mask_numbers(words)[0] if words else None}
    session.add(
        OrderEvent(
            order_id=order.id,
            status=order.status,
            actor_user_id=user.id,
            note=day_event_note(ANOTHER_DAY_NOTE, kept),
        )
    )
    await notify_user(
        session,
        order.seller_user_id,
        "order.another_day",
        {"order_id": str(order.id), "day": day.isoformat()},
    )
    await session.flush()
    return order, conversation


class StoreOrderMoves(StoreOrderService):
    async def cancel(self, user: User, order_id: uuid.UUID, reason: str) -> StoreOrderItemOut:
        order = await self._order(user, order_id, lock=True)
        if order.status != "confirmed":
            raise OrderStateError(
                "only a confirmed order, not shipped yet, can be cancelled", order
            )
        code = reason.strip().lower()
        if code not in [str(r) for r in await get_setting(self.s, "order_store_cancel_reasons")]:
            raise ValidationFailedError("unknown reason", code="reason_invalid")
        await move(
            self.s,
            order,
            "cancelled",
            actor_user_id=user.id,
            note=f"{CANCELLED_BY_STORE_NOTE}: {code}",
        )
        await self._tell_buyer(order, "order.cancelled_by_store", reason=code)
        return await self._one(order)

    async def refused(self, user: User, order_id: uuid.UUID, note: str | None) -> StoreOrderItemOut:
        order = await self._order(user, order_id, lock=True)
        if order.status != "shipped":
            raise OrderStateError("only a shipped order can be refused by the buyer", order)
        now = datetime.now(UTC)
        await move(
            self.s,
            order,
            "refused",
            actor_user_id=user.id,
            note=(note or "").strip() or None,
            now=now,
        )
        await self._open_window(order, now)
        await self._tell_buyer(order, "order.refused")
        return await self._one(order)

    async def set_expected(self, user: User, order_id: uuid.UUID, day: date) -> StoreOrderDetailOut:
        order = await self._order(user, order_id, lock=True)
        if order.status not in DAY_STATES:
            raise OrderStateError("the expected day is set on a confirmed or shipped order", order)
        today = tunis_today()
        last = today + timedelta(days=await self._int("order_expected_max_days"))
        if day < today:
            raise ValidationFailedError("choose a day from today on", code="day_invalid")
        if day > last:
            raise ValidationFailedError(f"choose a day before {last:%d/%m/%Y}", code="day_too_far")
        old = order.expected_on
        proposal = await pending_proposal(self.s, order)
        if day != old or proposal is not None:
            order.expected_on = day
            self.s.add(
                OrderEvent(
                    order_id=order.id,
                    status=order.status,
                    actor_user_id=user.id,
                    note=day_event_note(
                        EXPECTED_CHANGED_NOTE,
                        {"old": old.isoformat() if old else None, "new": day.isoformat()},
                    ),
                )
            )
            await self._tell_buyer(
                order,
                "order.expected_changed",
                expected_on=day.isoformat(),
                previous_expected_on=old.isoformat() if old else None,
            )
            await self.s.flush()
        return await self._detail(user, order, with_record=False)
