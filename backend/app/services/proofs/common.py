"""What the locker and the recorder share: their errors, the settings they read, who an order
belongs to (one rule for a Marché order and an order-book order), and the files a claim may take."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence
from app.models.commerce import Order
from app.models.messaging import TicketAttachment
from app.models.users import User
from app.services.my_store import require_my_verified_store
from app.services.settings import get_setting

SIDES = ("buyer", "store")


class ProofConflictError(AppError):
    status_code = 409
    code = "conflict"


async def int_setting(session: AsyncSession, key: str) -> int:
    return int(await get_setting(session, key))


def check_side(side: str) -> str:
    if side not in SIDES:
        raise ValidationFailedError("side is buyer or store", code="invalid_side")
    return side


async def order_of(session: AsyncSession, user: User, order_id: uuid.UUID, side: str) -> Order:
    """The order, seen from `side`: the buyer's own order (her account, or her number on an
    order-book order), or an order of the account's verified store (`404 no_store` / `403
    store_not_verified` first). Anything else is `404 order_not_found`."""
    order = await session.get(Order, order_id)
    if order is not None and side == "store":
        ref = await require_my_verified_store(session, user)
        if order.store_profile_id == ref.profile.id:
            return order
    elif order is not None and (
        order.buyer_user_id == user.id or order.buyer_identifier_id == user.phone_identifier_id
    ):
        return order
    raise NotFoundError("order not found", code="order_not_found")


async def ticket_files(session: AsyncSession, ids: list[uuid.UUID]) -> set[uuid.UUID]:
    """Files sent with a ticket: they stay with the ticket (private to staff), never in a claim."""
    if not ids:
        return set()
    return set(
        await session.scalars(
            select(TicketAttachment.evidence_id).where(TicketAttachment.evidence_id.in_(ids))
        )
    )


def attachable(ev: Evidence, on_tickets: set[uuid.UUID]) -> bool:
    """Can this file still go into a claim in one tap? The claim's own rule
    (`ClaimService.usable_evidence`): uploaded, not part of a claim yet, not a ticket's."""
    return ev.status == "uploaded" and ev.entry_id is None and ev.id not in on_tickets
