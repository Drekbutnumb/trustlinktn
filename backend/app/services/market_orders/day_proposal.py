"""The proposed day on an order (section 9c, K1): what the buyer asked with "Je ne serai pas là"
and the store has not answered yet.

Two order events carry the exchange (append-only, the order's state stays as it was):

- `another_day`: written by the buyer's move (D4), followed by a JSON {"day", "note"};
- `expected_changed`: written by the store's move (K2), followed by a JSON {"old", "new"}; it
  answers every proposal written before it.

The proposal shown is the newest `another_day` event that no later `expected_changed` answers, and
only while the order can still change its day (confirmed or shipped). Her words are shown masked
(a phone number is never kept in clear, and is masked again here for an older row).
"""

import json
from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_order_schemas import OrderAnotherDayOut
from app.models.commerce import Order, OrderEvent
from app.services.conversations.guards import mask_numbers

ANOTHER_DAY_NOTE = "another_day"  # followed by a JSON {"day": "YYYY-MM-DD", "note": text | null}
EXPECTED_CHANGED_NOTE = "expected_changed"  # followed by a JSON {"old": day | null, "new": day}
DAY_STATES = ("confirmed", "shipped")  # the states in which the day can still be moved


def _payload(note: str) -> dict:
    """The JSON that follows the event's kind (an empty dict when it cannot be read)."""
    try:
        data = json.loads(note.partition(": ")[2])
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


async def pending_proposal(session: AsyncSession, order: Order) -> OrderAnotherDayOut | None:
    """The buyer's newest proposal of another day that the store has not answered (or `None`)."""
    if order.status not in DAY_STATES:
        return None
    events = await session.scalars(
        select(OrderEvent)
        .where(
            OrderEvent.order_id == order.id,
            or_(
                OrderEvent.note.like(f"{ANOTHER_DAY_NOTE}:%"),
                OrderEvent.note.like(f"{EXPECTED_CHANGED_NOTE}:%"),
            ),
        )
        .order_by(OrderEvent.created_at.desc(), OrderEvent.id.desc())
    )
    for event in events:  # newest first: the first one of either kind decides
        note = event.note or ""
        if note.startswith(f"{EXPECTED_CHANGED_NOTE}:"):
            return None
        data = _payload(note)
        try:
            day = date.fromisoformat(str(data.get("day")))
        except ValueError:
            continue  # not a proposal that can be read: look at the older one
        words = data.get("note")
        return OrderAnotherDayOut(
            day=day,
            note=mask_numbers(str(words))[0] if words else None,
            at=event.created_at,
        )
    return None


def day_event_note(kind: str, data: dict[str, str | None]) -> str:
    """The note of a day event: its kind, then its JSON."""
    return f"{kind}: {json.dumps(data, ensure_ascii=False)}"
