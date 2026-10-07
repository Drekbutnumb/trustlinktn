"""The demo's Marché orders (build map section 7a): every state an order can be in, for Amira and
two other demo buyers, across five of the demo stores, so each side of the order screens has
something to show: the store's tabs (to confirm, to ship, to hand over, on the way, to answer,
done), the buyer's "Mes commandes", the contact log, the buyer's record, the basket.

Data first: `DEMO_ORDERS` is plain rows, so one more order is one more row. `build_market_orders`
writes them as the ordering leaves them (the rows are written directly so the dates are real past
dates), then moves each one with `order_flow.move()` (the dates, the events, the stock given back
for a cancelled, declined, returned or not picked up order): the same moves the app makes. The stock
of the products is taken by each order accordingly; the notifications are the ones the app sends.

Invented people and stores only: the buyers' addresses are made up, no real number is used.
"""

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import event, select

from app.models.catalogue import Product, ProductVariant
from app.models.commerce import BasketLine, Carrier, Order, OrderEvent, OrderLine
from app.models.images import Notification
from app.services.market_orders.common import CONTEST_NOTE
from app.services.market_orders.contact import encrypt_contact
from app.services.order_flow import move
from app.services.orders import new_reference
from app.services.settings import get_setting
from app.services.store_delivery import StoreDeliveryService

# Where each demo buyer lives: governorate, city, address, name on the parcel, second number.
BUYERS = {
    "amira": ("tunis", "Tunis", "Rue des Orangers 14, Lafayette", "Amira B.", None),
    "youssef": ("sfax", "Sfax", "Avenue des Oliviers 8, Sfax Ville", "Youssef M.", "+21654000111"),
    "salma": ("sousse", "Sousse", "Rue des Dattiers 3, Khezama", "Salma T.", None),
    # lives in Gabès: the buyer who asked "Vous livrez à Gabès ?" under Chic's robe (step 20); his
    # order is written by app/demo/store_today.py
    "karim": ("gabes", "Gabès", "Rue Habib Bourguiba 21, Gabès Ville", "Karim T.", None),
}


@dataclass
class DemoOrder:
    """One demo order. Hours are "hours ago": `placed` when it was placed, each step when it
    happened. `lines`: (product key, options, quantity). `received`: when the buyer said so;
    `answers`: (as pictured, store went well, shown at) for "how it went" (None = not answered)."""

    key: str
    buyer: str
    store: str  # persona key of the store owner
    lines: list[tuple[str, dict[str, str], int]]
    placed: float
    steps: list[tuple[str, float]] = field(default_factory=list)
    mode: str = "carrier"
    tracking: tuple[str, str] | None = None  # (number, carrier code)
    received: float | None = None
    as_pictured: bool | None = None
    store_went_well: bool | None = None
    shown: float | None = None
    contest: tuple[str, float] | None = None  # (the buyer's words, hours ago)
    decline: str | None = None  # a code of the setting `order_decline_reasons`
    by_buyer: bool = False  # the last step is the buyer's (a cancel)


DEMO_ORDERS = [
    # ----- Amira: every state of a Marché order, one store at a time. No delivered order at Chic
    # Store: its facts (4 delivered orders) are the ones the demo script tells. -----
    DemoOrder(
        "amira_received",
        "amira",
        "techmonastir_owner",
        [("ecouteurs", {}, 1)],
        placed=216,
        steps=[("confirmed", 210), ("shipped", 196), ("delivered", 150)],
        tracking=("AR72031", "aramex"),
        received=130,
        as_pictured=True,
        store_went_well=True,
        shown=125,
    ),
    DemoOrder("amira_placed", "amira", "darrayhana_owner", [("parfum", {"free": "50 ml"}, 1)], 3),
    DemoOrder(
        "amira_confirmed",
        "amira",
        "chic_owner",
        [("sac", {"colour": "camel"}, 1)],
        placed=22,
        steps=[("confirmed", 20)],
    ),
    DemoOrder(
        "amira_shipped",
        "amira",
        "boissousse_owner",
        [("table", {"finish": "natural"}, 1)],
        placed=72,
        steps=[("confirmed", 68), ("shipped", 48)],
        tracking=("AR88213", "aramex"),
    ),
    DemoOrder(
        "amira_pickup",
        "amira",
        "darrayhana_owner",
        [("creme", {}, 2)],
        placed=26,
        steps=[("confirmed", 20)],
        mode="pickup",
    ),
    # ----- Youssef: a parcel that arrived, a parcel that came back (he contests it), a pickup
    # nobody came for -----
    DemoOrder(
        "youssef_delivered",
        "youssef",
        "techmonastir_owner",
        [("montre", {}, 1)],
        placed=100,
        steps=[("confirmed", 96), ("shipped", 72), ("delivered", 24)],
        tracking=("AR90412", "aramex"),
    ),
    DemoOrder(
        "youssef_returned",
        "youssef",
        "boissousse_owner",
        [("etagere", {"format": "standard"}, 1)],
        placed=240,
        steps=[("confirmed", 236), ("shipped", 200), ("returned", 72)],
        tracking=("AR61177", "aramex"),
        contest=(
            "Le livreur n'a pas appelé avant de passer, j'étais chez moi toute la journée.",
            60,
        ),
    ),
    DemoOrder(
        "youssef_not_picked_up",
        "youssef",
        "darrayhana_owner",
        [("creme", {}, 1)],
        placed=150,
        steps=[("confirmed", 144), ("not_picked_up", 48)],
        mode="pickup",
    ),
    # ----- Salma: received and waiting for the store's answer, cancelled, declined -----
    DemoOrder(
        "salma_to_answer",
        "salma",
        "promo_owner",
        [("plateau", {}, 1)],
        placed=130,
        steps=[("confirmed", 126), ("shipped", 110), ("delivered", 96)],
        tracking=("AR55290", "aramex"),
        received=72,
        as_pictured=True,
    ),
    DemoOrder(
        "salma_cancelled",
        "salma",
        "chic_owner",
        [("jupe", {"size_clothes": "m"}, 1)],
        placed=30,
        steps=[("cancelled", 26)],
        by_buyer=True,
    ),
    DemoOrder(
        "salma_declined",
        "salma",
        "techmonastir_owner",
        [("samsung", {"colour": "black", "storage": "128"}, 1)],
        placed=50,
        steps=[("declined", 46)],
        decline="out_of_stock",
    ),
]

# Amira's basket: two lines in two stores (one of them with its size still to choose).
DEMO_BASKET = [
    ("amira", "chemise", {"colour": "white"}, 1),
    ("amira", "etagere", {"format": "compact"}, 1),
]


def _at(now: datetime, hours: float) -> datetime:
    return now - timedelta(hours=hours)


# An order's history is append-only (the database refuses to change an event), so a past move must
# be written with its past date. `order_flow.move()` writes the event itself: while a move runs
# inside `happening_at(when)`, the events it inserts carry `when`. Only the demo seed imports this.
_WHEN: ContextVar[datetime | None] = ContextVar("demo_order_event_time", default=None)


@event.listens_for(OrderEvent, "before_insert")
def _date_the_event(mapper, connection, row: OrderEvent) -> None:
    when = _WHEN.get()
    if when is not None and row.created_at is None:
        row.created_at = when


@contextmanager
def happening_at(when: datetime):
    token = _WHEN.set(when)
    try:
        yield
    finally:
        _WHEN.reset(token)


async def _tell(session, user_id, kind: str, payload: dict, when: datetime, read: bool) -> None:
    session.add(
        Notification(
            user_id=user_id,
            kind=kind,
            payload=payload,
            created_at=when,
            read_at=when + timedelta(hours=1) if read else None,
        )
    )


async def _variant(session, product: Product, options: dict[str, str]) -> ProductVariant:
    rows = await session.scalars(
        select(ProductVariant).where(
            ProductVariant.product_id == product.id, ProductVariant.removed_at.is_(None)
        )
    )
    return next(v for v in rows if dict(v.options or {}) == options)


async def _place(seeder, spec: DemoOrder, products: dict[str, Product], now: datetime) -> Order:
    """The order as the ordering leaves it: lines as ordered, the stock taken, the delivery
    contact encrypted, the store told."""
    s = seeder.s
    buyer, owner = seeder.who(spec.buyer), seeder.users[spec.store]
    governorate, city, address, recipient, phone2 = BUYERS[spec.buyer]
    first = products[spec.lines[0][0]]
    pickup = spec.mode == "pickup"
    quote = await StoreDeliveryService(s).quote(
        first.profile_id, governorate, first.parcel_size_code
    )
    fee = Decimal("0.000") if pickup else Decimal(quote.fee)
    placed = _at(now, spec.placed)
    subtotal, lines, items = Decimal("0.000"), [], []
    for key, options, quantity in spec.lines:
        product = products[key]
        variant = await _variant(s, product, options)
        variant.stock -= quantity  # the order takes its stock
        price = Decimal(product.promo_price or product.price)
        subtotal += price * quantity
        lines.append(
            OrderLine(
                product_id=product.id,
                variant_id=variant.id,
                options=options,
                name=product.name,
                unit_price=price,
                quantity=quantity,
            )
        )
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
    order = Order(
        reference=new_reference(),
        store_profile_id=first.profile_id,
        seller_user_id=owner.id,
        buyer_identifier_id=buyer.phone_identifier_id,
        buyer_user_id=buyer.id,
        buyer_confirmed_at=placed,  # the buyer placed it: nothing left to confirm on their side
        items=items,
        total=subtotal + fee,
        payment_method="cod",
        city=None if pickup else city,
        confirm_token=f"demo-{spec.key}",
        source="market",
        delivery_mode_code=spec.mode,
        governorate_code=None if pickup else governorate,
        delivery_encrypted=encrypt_contact(
            seeder.crypto,
            address=None if pickup else address,
            recipient=None if pickup else recipient,
            phone2=None if pickup else phone2,
        ),
        delivery_note=None if pickup else "Appeler avant de passer, merci.",
        subtotal=subtotal,
        fee=fee,
        expected_on=(placed + timedelta(days=quote.delay_days or 0)).date(),
        consent_at=placed,
        commitment_at=placed,
        created_at=placed,
    )
    s.add(order)
    await s.flush()
    for line in lines:
        line.order_id = order.id
        s.add(line)
    s.add(
        OrderEvent(
            order_id=order.id,
            status="pending_confirmation",
            actor_user_id=buyer.id,
            note="placed by the buyer",
            created_at=placed,
        )
    )
    await s.flush()
    await _tell(s, owner.id, "order.placed", {"order_id": str(order.id)}, placed, spec.placed > 24)
    return order


async def _walk(seeder, spec: DemoOrder, order: Order, now: datetime, window: int) -> None:
    """The order's steps through `move()`, then what the buyer and the store said."""
    s = seeder.s
    buyer, owner = seeder.who(spec.buyer), seeder.users[spec.store]
    carrier = None
    if spec.tracking is not None:
        number, code = spec.tracking
        carrier = await s.get_one(Carrier, code)
        order.tracking_number, order.carrier_code = number, carrier.code
        order.delivery_company = carrier.name
    for to, hours in spec.steps:
        when = _at(now, hours)
        actor = buyer if spec.by_buyer and to == "cancelled" else owner
        note = (
            "cancelled by the buyer"
            if actor is buyer
            else f"declined: {spec.decline}"
            if to == "declined"
            else None
        )
        with happening_at(when):
            await move(s, order, to, actor_user_id=actor.id, note=note, now=when)
        if to in ("delivered", "returned", "not_picked_up"):
            order.access_until = when + timedelta(days=window)
        told = {"order_id": str(order.id)}
        read = hours > 24
        if to == "shipped" and carrier is not None:
            told["carrier_code"] = carrier.code
        if to == "declined":
            told["reason"] = spec.decline or "other"
        if to == "cancelled" and actor is buyer:
            await _tell(s, owner.id, "order.cancelled", told, when, read)
        else:
            await _tell(s, buyer.id, f"order.{to}", told, when, read)
    if spec.received is not None:
        when = _at(now, spec.received)
        order.buyer_received_at = when
        s.add(
            OrderEvent(
                order_id=order.id,
                status="delivered",
                actor_user_id=buyer.id,
                note="received, confirmed by the buyer",
                created_at=when,
            )
        )
        await s.flush()
    if spec.as_pictured is not None:
        order.as_pictured = spec.as_pictured
        order.as_pictured_at = _at(now, spec.shown or spec.received or 0)
    if spec.store_went_well is not None:
        order.store_went_well = spec.store_went_well
        order.store_answered_at = _at(now, spec.shown or 0)
    if spec.shown is not None:
        order.outcome_shown_at = _at(now, spec.shown)
    if spec.contest is not None:
        words, hours = spec.contest
        s.add(
            OrderEvent(
                order_id=order.id,
                status=order.status,
                actor_user_id=buyer.id,
                note=f"{CONTEST_NOTE}: {words}",
                created_at=_at(now, hours),
            )
        )
        await s.flush()
        await _tell(
            s, owner.id, "order.contested", {"order_id": str(order.id)}, _at(now, hours), True
        )
    await s.flush()


async def build_market_orders(seeder, products: dict[str, Product]) -> dict[str, Order]:
    """Writes the demo orders and the basket (see the module docstring); returns the orders by key.
    Runs at the end of `build_market`: it needs the stores' products, delivery and open state."""
    s = seeder.s
    now = datetime.now(UTC)
    window = int(await get_setting(s, "order_contact_access_days"))
    made: dict[str, Order] = {}
    for spec in DEMO_ORDERS:
        order = await _place(seeder, spec, products, now)
        await _walk(seeder, spec, order, now, window)
        made[spec.key] = order

    for who, key, options, quantity in DEMO_BASKET:
        s.add(
            BasketLine(
                user_id=seeder.who(who).id,
                product_id=products[key].id,
                options=options,
                quantity=quantity,
            )
        )
    await s.flush()
    by_state: dict[str, int] = {}
    for order in made.values():
        by_state[order.status] = by_state.get(order.status, 0) + 1
    seeder.report.append(
        f"Marché orders: {len(made)} orders of 3 buyers in {len(by_state)} states "
        f"({', '.join(f'{n} {state}' for state, n in sorted(by_state.items()))}), "
        f"{len(DEMO_BASKET)} basket lines for Amira in 2 stores, a pickup order at Dar Rayhana "
        "(to hand over), a returned parcel the buyer contests, stock taken accordingly"
    )
    seeder.cheat += [
        (
            "Step 21: Amira's received order (both how-it-went answers)",
            str(made["amira_received"].id),
        ),
        ("Step 21: Amira's placed order, waiting for Dar Rayhana", str(made["amira_placed"].id)),
        ("Step 21: Amira's order Chic has to ship", str(made["amira_confirmed"].id)),
        ("Step 21: Amira's shipped order with a tracking number", str(made["amira_shipped"].id)),
        ("Step 21: pickup order at Dar Rayhana (hand over)", str(made["amira_pickup"].id)),
        (
            "Step 21: delivered, the buyer is asked 'reçue ?' (Youssef)",
            str(made["youssef_delivered"].id),
        ),
        ("Step 21: returned parcel the buyer contests (Youssef)", str(made["youssef_returned"].id)),
        ("Step 21: Promo Nabeul answers how it went (Salma)", str(made["salma_to_answer"].id)),
        ("Step 21: the store's orders", "GET /api/v1/me/store/orders (as chic_owner)"),
    ]
    return made
