"""A store's delivery board and reputation to test against (section 9a, DLV-4 and DSH-9): an open
verified store, and parcels written directly as a carrier leaves them (delivered, shipped,
returned), with their cash. Carriers are the lookup rows the migrations give (`aramex`, `intigo`);
no lookup row is changed. People and stores are invented."""

import itertools
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.models.commerce import Order
from app.models.users import User
from tests.db.market_world import API, buyer, code, open_store, relax_limits

__all__ = [
    "API",
    "BOARD",
    "buyer",
    "carrier_order",
    "code",
    "get_board",
    "open_store",
    "relax_limits",
    "remit",
]

BOARD = f"{API}/me/store/delivery/board"
_REFS = itertools.count(1)


async def carrier_order(
    session,
    shop,
    buyer_id: uuid.UUID,
    *,
    status: str = "delivered",
    carrier: str | None = "aramex",
    total: str = "96.000",
    ago: timedelta = timedelta(days=2),
    payment: str = "cod",
    mode: str | None = None,
    source: str = "book",
    governorate: str | None = "tunis",
    **fields,
) -> Order:
    """An order of the shop as a carrier leaves it, `ago` since its last move: `delivered`
    (delivered_at), `shipped` (shipped_at), `returned` / `refused` (closed_at). `mode`: the delivery
    mode (None = a book order's, which a carrier carries)."""
    now = datetime.now(UTC)
    when = now - ago
    ident = await session.scalar(select(User.phone_identifier_id).where(User.id == buyer_id))
    row = dict(
        reference=f"ORD-B{next(_REFS):05d}",
        store_profile_id=shop.profile.id,
        seller_user_id=shop.user_id,
        buyer_identifier_id=ident,
        buyer_user_id=buyer_id,
        buyer_confirmed_at=when - timedelta(days=3),
        items=[],
        total=Decimal(total),
        confirm_token=uuid.uuid4().hex[:24],
        source=source,
        status=status,
        payment_method=payment,
        delivery_mode_code=mode,
        governorate_code=governorate,
        city="Tunis" if governorate else None,
        carrier_code=carrier,
        created_at=when - timedelta(days=4),
        confirmed_at=when - timedelta(days=3),
        shipped_at=when - timedelta(days=1) if status != "confirmed" else None,
        delivered_at=when if status == "delivered" else None,
        closed_at=when if status in ("returned", "refused") else None,
    )
    if status == "shipped":
        row["shipped_at"] = when
    order = Order(**{**row, **fields})
    session.add(order)
    await session.commit()
    return order


async def get_board(api, headers) -> dict:
    r = await api.get(BOARD, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def remit(api, headers, order: Order, amount: str | None = None):
    return await api.post(
        f"{API}/me/store/orders/{order.id}/remitted",
        json={} if amount is None else {"amount": amount},
        headers=headers,
    )
