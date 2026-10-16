"""A store's automatic rules, as data (`store_details.rules`, ACC-8; tab Réglages > Règles
automatiques), and the one rule that acts when an order is placed.

`rules` is JSONB: `{"auto_confirm_in_stock": bool, "message_on_ship": bool, "call_before":
[governorate codes], "photo_before_ship": bool, "preparation_default": a code of the lookup
`preparation_delays`}`; a missing key = off (the delay: 24 h). The default delay is the one a new
product starts with (Réglages, "Délai de préparation"; section 9c). The four rules and where each
one acts:
- `auto_confirm_in_stock`: `auto_confirm_if_wanted`, called by the checkout once the order is
  written (a placed Marché order whose every line is in stock is confirmed at once, as if the store
  clicked: the same move, the same notice to the buyer; its event says `auto: ...`);
- `message_on_ship`: `ship_message.tell_parcel_left`, called when the store ships an order;
- `call_before`: the `call_before` task of `GET /me/store/today`;
- `photo_before_ship`: `photo_asked` on the packing list (`GET /me/store/orders/packing`);
- `night_reply` (2026-10-16): `night_reply.answer_at_night`, called when a buyer writes.

This module is imported by the checkout and by the store's orders: it reads the rules and moves an
order, nothing else (the routes that change the rules are in `rules_service.py`).
"""

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import ProductVariant
from app.models.commerce import Order, OrderLine
from app.models.stores import StoreDetails
from app.services.inbox import notify_user
from app.services.order_flow import move

# The note of the order event an automatic confirmation writes: the store's page and the order's
# steps say `auto: true` for a note that starts with it (`is_auto`).
AUTO_PREFIX = "auto:"
AUTO_CONFIRM_NOTE = f"{AUTO_PREFIX} every line in stock"
DEFAULT_PREPARATION = "h24"  # a store that chose nothing: its products leave within 24 hours


@dataclass(frozen=True)
class Rules:
    auto_confirm_in_stock: bool = False
    message_on_ship: bool = False
    call_before: tuple[str, ...] = ()
    photo_before_ship: bool = False
    preparation_default: str = DEFAULT_PREPARATION
    # Réglages > Ouverture (2026-10-16): one automatic answer per conversation and quiet window,
    # written apart from the messages (`night_reply.py`); never the store's own answer.
    night_reply: bool = False


def parse_rules(raw: dict[str, Any] | None) -> Rules:
    """The rules of a `store_details.rules` value (missing or odd keys = off)."""
    raw = raw or {}
    codes = raw.get("call_before")
    return Rules(
        auto_confirm_in_stock=raw.get("auto_confirm_in_stock") is True,
        message_on_ship=raw.get("message_on_ship") is True,
        call_before=tuple(str(c) for c in codes) if isinstance(codes, list) else (),
        photo_before_ship=raw.get("photo_before_ship") is True,
        night_reply=raw.get("night_reply") is True,
        preparation_default=(
            raw["preparation_default"]
            if isinstance(raw.get("preparation_default"), str)
            else DEFAULT_PREPARATION
        ),
    )


async def rules_of(session: AsyncSession, profile_id: uuid.UUID) -> Rules:
    """The store's rules (all off for a store with no details row yet)."""
    raw = await session.scalar(
        select(StoreDetails.rules).where(StoreDetails.profile_id == profile_id)
    )
    return parse_rules(raw)


def is_auto(note: str | None) -> bool:
    """An order event written by one of the store's automatic rules."""
    return bool(note) and note.startswith(AUTO_PREFIX)  # type: ignore[union-attr]


async def auto_confirm_if_wanted(
    session: AsyncSession, order: Order, seller_user_id: uuid.UUID
) -> bool:
    """A Marché order just placed is confirmed at once when the store asked for it and every one of
    its lines is in stock (its variant is live: the stock was checked and taken by the checkout).
    The same move and the same notice to the buyer as a click on "Confirmer"; the event note starts
    with `auto:`. The caller commits. True when it confirmed."""
    if order.source != "market" or order.status != "pending_confirmation":
        return False
    if not (await rules_of(session, order.store_profile_id)).auto_confirm_in_stock:
        return False
    lines = list(await session.scalars(select(OrderLine).where(OrderLine.order_id == order.id)))
    if not lines or any(line.variant_id is None for line in lines):
        return False
    live = set(
        await session.scalars(
            select(ProductVariant.id).where(
                ProductVariant.id.in_([line.variant_id for line in lines]),
                ProductVariant.removed_at.is_(None),
            )
        )
    )
    if any(line.variant_id not in live for line in lines):
        return False
    await move(session, order, "confirmed", actor_user_id=seller_user_id, note=AUTO_CONFIRM_NOTE)
    await notify_user(
        session, order.buyer_user_id, "order.confirmed", {"order_id": str(order.id), "auto": True}
    )
    return True
