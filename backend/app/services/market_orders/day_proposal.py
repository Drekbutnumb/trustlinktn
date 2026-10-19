import json
from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_order_schemas import OrderAnotherDayOut
from app.models.commerce import Order, OrderEvent
from app.services.conversations.guards import mask_numbers

ANOTHER_DAY_NOTE = "another_day"
EXPECTED_CHANGED_NOTE = "expected_changed"
DAY_STATES = ("confirmed", "shipped")


def _payload(note: str) -> dict:
    try:
        data = json.loads(note.partition(": ")[2])
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


async def pending_proposal(session: AsyncSession, order: Order) -> OrderAnotherDayOut | None:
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
    for event in events:
        note = event.note or ""
        if note.startswith(f"{EXPECTED_CHANGED_NOTE}:"):
            return None
        data = _payload(note)
        try:
            day = date.fromisoformat(str(data.get("day")))
        except ValueError:
            continue
        words = data.get("note")
        return OrderAnotherDayOut(
            day=day,
            note=mask_numbers(str(words))[0] if words else None,
            at=event.created_at,
        )
    return None


def day_event_note(kind: str, data: dict[str, str | None]) -> str:
    return f"{kind}: {json.dumps(data, ensure_ascii=False)}"
