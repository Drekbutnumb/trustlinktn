"""Marché orders for the tests of the store's side (section 7a, part B): the rows are written
directly (no checkout service), as the ordering would leave them: lines as ordered, the stock taken,
the delivery contact encrypted, the buyer's phone as the order's identifier."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.core.crypto import get_crypto
from app.models.catalogue import Product, ProductVariant
from app.models.commerce import Order, OrderEvent, OrderLine
from app.models.users import User
from app.services.market_orders.contact import encrypt_contact
from app.services.order_flow import move

BUYER_ADDRESS = "12 rue des Jasmins, Ariana"
BUYER_NAME = "Amira Test"
BUYER_PHONE2 = "+21655123456"


async def make_market_order(
    session,
    *,
    store_profile_id: uuid.UUID,
    store_user_id: uuid.UUID,
    buyer_user_id: uuid.UUID,
    lines: list[tuple[Product, dict[str, str], int]],
    mode: str = "carrier",
    governorate: str = "ariana",
    fee: str = "7.000",
    created_ago: timedelta = timedelta(hours=1),
    steps: tuple[str, ...] = (),
    step_ago: timedelta = timedelta(0),
    reference: str | None = None,
) -> Order:
    """A placed Marché order for the buyer, then moved through `steps` with `move()` (each step is
    stamped `step_ago` before now). Each line takes its quantity from the variant of its options."""
    buyer = await session.get_one(User, buyer_user_id)
    subtotal = Decimal(0)
    items = []
    now = datetime.now(UTC)
    order = Order(
        reference=reference or f"ORD-{uuid.uuid4().hex[:6].upper()}",
        store_profile_id=store_profile_id,
        seller_user_id=store_user_id,
        buyer_identifier_id=buyer.phone_identifier_id,
        buyer_user_id=buyer_user_id,
        buyer_confirmed_at=now - created_ago,  # the buyer placed it: nothing left to confirm
        items=[],
        total=0,
        confirm_token=uuid.uuid4().hex,
        source="market",
        delivery_mode_code=mode,
        governorate_code=None if mode == "pickup" else governorate,
        city=None if mode == "pickup" else "Ariana",
        delivery_encrypted=encrypt_contact(
            get_crypto(),
            address=None if mode == "pickup" else BUYER_ADDRESS,
            recipient=None if mode == "pickup" else BUYER_NAME,
            phone2=None if mode == "pickup" else BUYER_PHONE2,
        ),
        delivery_note="Sonner deux fois",
        fee=Decimal(fee) if mode != "pickup" else Decimal("0.000"),
        expected_on=(now + timedelta(days=2)).date() if mode != "pickup" else None,
        consent_at=now - created_ago,
        commitment_at=now - created_ago,
        created_at=now - created_ago,
    )
    session.add(order)
    await session.flush()
    for product, options, quantity in lines:
        variants = (
            await session.scalars(
                select(ProductVariant).where(ProductVariant.product_id == product.id)
            )
        ).all()
        variant = next(v for v in variants if (v.options or {}) == options)
        variant.stock -= quantity
        price = Decimal(product.price)
        subtotal += price * quantity
        items.append(
            {
                "name": product.name,
                "size": options.get("size_clothes"),
                "color": options.get("colour"),
                "options": options,
                "qty": quantity,
                "unit_price": f"{price:.3f}",
            }
        )
        session.add(
            OrderLine(
                order_id=order.id,
                product_id=product.id,
                variant_id=variant.id,
                options=options,
                name=product.name,
                unit_price=price,
                quantity=quantity,
            )
        )
    order.items = items
    order.subtotal = subtotal
    order.total = subtotal + order.fee
    session.add(
        OrderEvent(
            order_id=order.id,
            status="pending_confirmation",
            actor_user_id=buyer_user_id,
            note="placed by the buyer",
        )
    )
    await session.flush()
    for step in steps:
        await move(session, order, step, actor_user_id=store_user_id, now=now - step_ago)
    await session.commit()
    return order
