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

AUTO_PREFIX = "auto:"
AUTO_CONFIRM_NOTE = f"{AUTO_PREFIX} every line in stock"
DEFAULT_PREPARATION = "h24"


@dataclass(frozen=True)
class Rules:
    auto_confirm_in_stock: bool = False
    message_on_ship: bool = False
    call_before: tuple[str, ...] = ()
    photo_before_ship: bool = False
    preparation_default: str = DEFAULT_PREPARATION
    night_reply: bool = False


def parse_rules(raw: dict[str, Any] | None) -> Rules:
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
    raw = await session.scalar(
        select(StoreDetails.rules).where(StoreDetails.profile_id == profile_id)
    )
    return parse_rules(raw)


def is_auto(note: str | None) -> bool:
    return bool(note) and note.startswith(AUTO_PREFIX)  # type: ignore[union-attr]


async def auto_confirm_if_wanted(
    session: AsyncSession, order: Order, seller_user_id: uuid.UUID
) -> bool:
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
