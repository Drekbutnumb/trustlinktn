"""Four moves of an order that the drawings show (section 9c, D4 to D6 and K2).

- **The buyer, "Je ne serai pas là"** (D4): on a confirmed or shipped order she gives another day
  for the delivery. An order event `another_day` (the day and her words), a message from her in the
  order's conversation (opened if there is none yet; the usual guards: label words refused, numbers
  masked), and the store is told. The buyer never moves the expected day: the store confirms a new
  one by its own move (K2, below).
- **The store cancels a confirmed order** (D5): before it is shipped, with a reason code of the
  setting `order_store_cancel_reasons`. The order is `cancelled`, the stock goes back on sale, the
  buyer is told with the code. The event note starts `cancelled by the store`, so the fact
  "cancelled by the store" is told apart from the buyer's own cancel (`cancelled by the buyer`),
  like a decline.
- **The store says the buyer refused the parcel** (D6): a shipped order becomes `refused` (the state
  already exists and counts with the returns everywhere: the board's "came back", Analyse, the
  buyer's record); the stock goes back as for a return and the buyer is told (she may contest it).

- **The store sets the expected day** (K2): on a confirmed or shipped order, a day from today to
  `order_expected_max_days` ahead. It answers the buyer's proposal (the order's `another_day`
  becomes null), is kept as an order event `expected_changed` (the old day and the new one) and the
  buyer is told (`order.expected_changed`).

All four answer `409 order_state_invalid` (with the order's `status`) in any other state.
"""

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

# Order events that keep the order's state: their note starts like this (append-only history). The
# day events (`another_day`, `expected_changed`) are in `day_proposal.py`.
CANCELLED_BY_STORE_NOTE = "cancelled by the store"  # followed by ": <reason code>"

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
    """She will not be there: the day she gives, kept as an event, said to the store in the order's
    conversation, and the store is told (`order.another_day`). `404 not_found` (not her order),
    `409 order_state_invalid`, `422 day_invalid` / `day_too_far` / `note_too_long`, then the
    conversation's own errors (`422 accusation_not_allowed`, `409 conversation_closed`, `429`)."""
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
    # the usual message guards: a label word is refused (422), a phone number is masked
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
    """The store's three moves of this section, on top of the store's order service."""

    async def cancel(self, user: User, order_id: uuid.UUID, reason: str) -> StoreOrderItemOut:
        """The store cancels a confirmed order that has not left yet. `409 order_state_invalid`,
        `422 reason_invalid` (not a code of `order_store_cancel_reasons`)."""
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
        """The buyer refused the parcel at the door: a shipped order becomes `refused` (a fact kept
        on the account like a return: she may contest it). `409 order_state_invalid`."""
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
        """The store sets the day it expects to deliver (it may be the day the buyer proposed). A
        day from today to `order_expected_max_days` ahead; written as an order event
        `expected_changed` (the old and the new day) that answers the buyer's proposal, and the
        buyer is told. The same day again with no proposal waiting changes nothing (no event, nobody
        told). `409 order_state_invalid`, `422 day_invalid` / `day_too_far`."""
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
