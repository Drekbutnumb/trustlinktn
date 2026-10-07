"""The demo's delivery board and reputation (build map DLV-4, DSH-9, section 9a): what Chic
Store's "Livraison" tab shows — cash waiting at ColisExpress (one parcel for more than 7 days), cash
paid back, parcels on the way, a returned parcel not back yet and one that came back — and what its
"Réputation" tab reads (the reviews, disputes and facts come from the scenes before).

Data first: `PARCELS` is plain rows, one more parcel is one more row. They are order-book orders
(the store typed them, a buyer without an account), written directly so the dates are real past
dates. They are not confirmed by the buyer: the facts record and the delivery company's numbers
(which count confirmed orders only) are the ones the demo script tells. Chic Store's four delivered
orders of step 8 are cash waiting too (delivered, paid at delivery, ColisExpress).

Invented store, people and numbers only; ColisExpress is the demo's fictional company.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.models.commerce import Order, OrderEvent
from app.services.orders import new_reference

CARRIER = "colisexpress"
# Invented buyers of the order book: numbers with no account (the store typed them).
BUYER_NUMBERS = ["+21621800101", "+21621800102", "+21621800103", "+21621800104", "+21621800105"]


@dataclass
class Parcel:
    """One demo parcel of Chic Store. Days are "days ago". `status`: delivered | shipped |
    returned | refused. `remitted`: (days ago, amount) when the carrier paid the cash back;
    `back`: days ago the returned parcel reached the shop (None: not back yet)."""

    key: str
    buyer: int  # index in BUYER_NUMBERS
    item: str
    total: str
    status: str
    shipped: float
    done: float | None = None  # delivered / returned / refused, days ago
    governorate: str = "tunis"
    city: str = "Tunis"
    tracking: str | None = None
    remitted: tuple[float, str] | None = None
    back: float | None = None


PARCELS = [
    # cash waiting: one for more than 7 days (late), one recent
    Parcel(
        "late", 0, "Robe lin beige", "126.000", "delivered", 12, 10, "sousse", "Sousse", "CE-5101"
    ),
    Parcel(
        "recent",
        1,
        "Chemise en lin blanc",
        "64.500",
        "delivered",
        5,
        3,
        "ariana",
        "Ariana",
        "CE-5102",
    ),
    # cash paid back (in the last 30 days)
    Parcel(
        "paid_1",
        2,
        "Sac cuir camel",
        "89.000",
        "delivered",
        17,
        15,
        "tunis",
        "Tunis",
        "CE-5103",
        remitted=(6, "89.000"),
    ),
    Parcel(
        "paid_2",
        3,
        "Pantalon lin écru",
        "140.000",
        "delivered",
        14,
        12,
        "sfax",
        "Sfax",
        "CE-5104",
        remitted=(4, "140.000"),
    ),
    # on the way: one to Gabès, three days ago
    Parcel("transit", 4, "Jupe plissée", "72.000", "shipped", 3, None, "gabes", "Gabès", "CE-5105"),
    # parcels that come back: one not back yet, one that reached the shop
    Parcel("returned", 0, "Veste en jean", "98.000", "returned", 8, 3, "sfax", "Sfax", "CE-5106"),
    Parcel(
        "refused",
        1,
        "Écharpe en soie",
        "45.000",
        "refused",
        9,
        6,
        "nabeul",
        "Nabeul",
        "CE-5107",
        back=2,
    ),
]


def _ago(now: datetime, days: float | None) -> datetime | None:
    return None if days is None else now - timedelta(days=days)


async def build_store_board(seeder, stores: dict[str, str]) -> None:
    """Writes the demo parcels of Chic Store and the cheat lines (see the module docstring). Runs
    after the order book scenes: it adds its own parcels, touching none of theirs."""
    s = seeder.s
    now = datetime.now(UTC)
    chic = await seeder.profile(stores["chic"])
    owner = seeder.users["chic_owner"]
    numbers = []
    for raw in BUYER_NUMBERS:
        ident, _ = await seeder.identity.add("phone", raw, source="demo")
        numbers.append(ident)
    for p in PARCELS:
        shipped, done = _ago(now, p.shipped), _ago(now, p.done)
        order = Order(
            reference=new_reference(),
            store_profile_id=chic.id,
            seller_user_id=owner.id,
            buyer_identifier_id=numbers[p.buyer].id,
            items=[{"name": p.item, "qty": 1, "unit_price": p.total}],
            total=Decimal(p.total),
            payment_method="cod",
            delivery_company="ColisExpress",
            carrier_code=CARRIER,
            tracking_number=p.tracking,
            city=p.city,
            governorate_code=p.governorate,
            status=p.status,
            confirm_token=f"demo-board-{p.key}",
            source="book",
            created_at=shipped - timedelta(days=2),
            confirmed_at=shipped - timedelta(days=1),
            shipped_at=shipped,
            delivered_at=done if p.status == "delivered" else None,
            closed_at=done if p.status in ("returned", "refused") else None,
            remitted_at=_ago(now, p.remitted[0]) if p.remitted else None,
            remitted_amount=Decimal(p.remitted[1]) if p.remitted else None,
            return_received_at=_ago(now, p.back),
        )
        s.add(order)
        await s.flush()
        history = [("pending_confirmation", shipped - timedelta(days=2))]
        history += [("confirmed", shipped - timedelta(days=1)), ("shipped", shipped)]
        if done is not None:
            history.append((p.status, done))
        for status, when in history:
            s.add(
                OrderEvent(
                    order_id=order.id, status=status, actor_user_id=owner.id, created_at=when
                )
            )
    await s.flush()

    seeder.report.append(
        f"Delivery board: {len(PARCELS)} ColisExpress parcels for Chic Store (cash waiting, one "
        "for more than 7 days; cash paid back; one on the way to Gabès; one returned parcel not "
        "back yet and one that came back), on top of its four delivered orders (cash waiting too)"
    )
    seeder.cheat += [
        (
            "Step 33: Chic Store's delivery board (parcels, returns, the carrier's money)",
            "GET /api/v1/me/store/delivery/board (as chic_owner): cash.orders lists what "
            "ColisExpress holds, oldest first",
        ),
        (
            "Step 33: tick a parcel as paid back, then watch it leave the cash list",
            "POST /api/v1/me/store/orders/{order_id}/remitted {amount?} (as chic_owner), the id "
            "from cash.orders; a second tick answers 409 already_remitted",
        ),
        (
            "Step 33: tick the returned parcel as back at the shop",
            "POST /api/v1/me/store/orders/{order_id}/came-back (as chic_owner), the id from "
            "returns where came_back is false",
        ),
        (
            "Step 33: Chic Store's reputation (public state, months, disputes, reviews, cards)",
            "GET /api/v1/me/store/reputation (as chic_owner): exactly what its public page shows",
        ),
    ]
