"""The demo's Analyse and Audience (build map DSH-4, DSH-5, section 9b): what Chic Store's tab
"Analyse" shows ("Quatre réponses" and "Audience").

- **Audience.** Views of Chic's products over 30 days (and 30 days before, so the changes show):
  from the Marché feed, communities, the search, its page and the home, from eight governorates,
  mostly in the evening. Two cells are small on purpose, so the rule "moins de 5" shows: the saved
  page (4 people) and Tataouine (3 people). The readers are made-up keyed hashes, never a person
  (a fixed random seed: the same numbers every run). The saves, questions, followers and posts the
  audience also counts come from the scenes before.
- **A few searches** the Marché logged (`market_searches`: the words, how many products, the
  governorate; no account, no device).
- **Losses.** The parcels of Chic that came back (two from "Livraison") get their delivery fee;
  three more parcels are added: a delivered one and a returned one (the buyer could not be reached)
  to Gabès, so "1 colis sur 3 revient" there, where its rule "call before shipping" is on (scene
  32), and one returned to Tunis (the buyer changed their mind). Written directly, like the
  delivery board's parcels; an order's moves are append-only, so the reasons are in the moves as
  they are written.

Data first: `PLACES`, `GOVERNORATES`, `HOURS`, `SEARCHES` and `EXTRA` are plain rows. Invented
people and stores only; ColisExpress is the demo's fictional company.
"""

import random
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.core.crypto import get_crypto
from app.core.tz import TUNIS, tunis_today
from app.models.catalogue import MarketSearch, Product, ProductView
from app.models.commerce import Order, OrderEvent
from app.services.orders import new_reference

SEED = 34
READERS = 260  # the people of the pool (some come back, some saw several products)
VIEWS_NOW = 720  # views of the last 30 days
VIEWS_BEFORE = 540  # views of the 30 days before: the changes (+ %) come from this
OPENED = 0.22  # the share of views that opened the product's window

# Where a product was seen, and how often (the saved page is added by hand below: 4 people).
PLACES = [
    ("market_feed", 36),
    ("community_post", 26),
    ("market_search", 20),
    ("store_page", 10),
    ("home", 8),
]
# Where the readers live (Tataouine and Kébili are added by hand below: 3 and 1 people).
GOVERNORATES = [
    ("tunis", 33),
    ("sfax", 18),
    ("sousse", 13),
    ("ariana", 10),
    ("nabeul", 8),
    ("bizerte", 6),
    ("monastir", 6),
    ("ben_arous", 6),
]
# Views by hour of the day (Tunis): an evening peak, a quiet night.
HOURS = [0.2] * 6 + [1, 1, 2, 2, 3, 3, 4, 4, 3, 2, 3, 4, 5, 6, 8, 9, 7, 3]
# How much each product is seen (the rest of the catalogue: `OTHER_WEIGHT`).
PRODUCT_WEIGHTS = {
    "Robe lin beige, coupe droite": 34,
    "Chemise en lin blanc": 22,
    "Jupe plissée noire": 22,
    "Sac cuir camel, anses réglables": 14,
}
OTHER_WEIGHT = 6

# (words, products found, category, governorate, how many times)
SEARCHES = [
    ("robe lin", 6, "fashion", None, 5),
    ("chemise lin", 4, "fashion", "tunis", 3),
    ("sac cuir", 2, "fashion", None, 2),
    ("jupe plissee", 3, "fashion", "sfax", 2),
    ("lin", 12, None, None, 4),
]

CARRIER = "colisexpress"
# Invented buyers of the order book: numbers with no account.
EXTRA_NUMBERS = ["+21621800106", "+21621800107", "+21621800108"]


@dataclass
class Extra:
    """One more Chic parcel. Days are "days ago"."""

    key: str
    buyer: int  # index in EXTRA_NUMBERS
    item: str
    total: str
    status: str  # delivered | returned
    shipped: float
    done: float
    governorate: str
    city: str
    tracking: str
    payment: str = "cod"  # a parcel paid in advance leaves no cash at the carrier
    note: str | None = None  # the store's word on a returned parcel
    back: float | None = None  # days ago a returned parcel reached the shop


EXTRA = [
    Extra(
        "gabes_ok",
        0,
        "Chemise en lin blanc",
        "64.500",
        "delivered",
        20,
        17,
        "gabes",
        "Gabès",
        "CE-5201",
        "d17",
    ),
    Extra(
        "gabes_back",
        1,
        "Sac cuir camel",
        "89.000",
        "returned",
        14,
        9,
        "gabes",
        "Gabès",
        "CE-5202",
        note="reason: unreachable",
        back=7,
    ),
    Extra(
        "tunis_back",
        2,
        "Jupe plissée noire",
        "72.000",
        "returned",
        11,
        6,
        "tunis",
        "Tunis",
        "CE-5203",
        note="reason: changed_mind",
        back=4,
    ),
]
FEE = Decimal("7.000")  # Chic's flat delivery fee


def _weighted(rng: random.Random, rows: list[tuple[str, int]]) -> str:
    return rng.choices([r[0] for r in rows], weights=[r[1] for r in rows])[0]


def _reader(i: int, tag: str = "reader") -> str:
    """A made-up reader as the recorder keeps one: a keyed hash (64 hex characters)."""
    return get_crypto().hmac("view_demo", f"{tag}-{i}").hex()


def _moment(rng: random.Random, day_from: int, day_to: int, now: datetime) -> datetime:
    """A Tunis moment between `day_from` and `day_to` days ago (the day, then the hour by weight),
    never in the future."""
    while True:
        day = tunis_today() - timedelta(days=rng.randrange(day_from, day_to))
        hour = rng.choices(range(24), weights=HOURS)[0]
        moment = datetime.combine(day, time(hour, rng.randrange(60), rng.randrange(60)), TUNIS)
        if moment <= now:
            return moment


async def _views(seeder, chic, now: datetime) -> tuple[int, int]:
    """The product views of both periods; returns (rows now, rows before)."""
    rng = random.Random(SEED)
    products = list(
        await seeder.s.scalars(
            select(Product)
            .where(Product.profile_id == chic.id, Product.status == "published")
            .order_by(Product.name)
        )
    )
    weights = [PRODUCT_WEIGHTS.get(p.name, OTHER_WEIGHT) for p in products]
    readers = [(_reader(i), _weighted(rng, GOVERNORATES)) for i in range(READERS)]

    def row(product, key, place, governorate, moment, opened) -> ProductView:
        return ProductView(
            product_id=product.id,
            store_profile_id=chic.id,
            viewer_key=key,
            place=place,
            governorate_code=governorate,
            opened=opened,
            created_at=moment,
        )

    made: list[ProductView] = []
    for count, (start, stop) in ((VIEWS_NOW, (0, 30)), (VIEWS_BEFORE, (30, 60))):
        for _ in range(count):
            key, governorate = rng.choice(readers)
            product = rng.choices(products, weights=weights)[0]
            made.append(
                row(
                    product,
                    key,
                    _weighted(rng, PLACES),
                    governorate,
                    _moment(rng, start, stop, now),
                    rng.random() < OPENED,
                )
            )
    now_rows = VIEWS_NOW
    # four people came from the saved page (so that place shows "moins de 5")
    for i in range(4):
        for product in rng.sample(products, 2):
            made.append(
                row(product, _reader(i, "saved"), "saved", "tunis", _moment(rng, 0, 30, now), True)
            )
            now_rows += 1
    # three people in Tataouine and one in Kébili ("moins de 5" for each governorate)
    for i, code in enumerate(["tataouine"] * 3 + ["kebili"]):
        product = rng.choice(products)
        made.append(
            row(product, _reader(i, code), "market_feed", code, _moment(rng, 0, 30, now), False)
        )
        now_rows += 1
    seeder.s.add_all(made)
    await seeder.s.flush()
    return now_rows, VIEWS_BEFORE


async def _searches(seeder, now: datetime) -> int:
    rng = random.Random(SEED + 1)
    total = 0
    for words, found, category, governorate, times in SEARCHES:
        for _ in range(times):
            seeder.s.add(
                MarketSearch(
                    q=words,
                    results=found,
                    category_code=category,
                    governorate_code=governorate,
                    created_at=_moment(rng, 0, 30, now),
                )
            )
            total += 1
    await seeder.s.flush()
    return total


async def _losses(seeder, chic, now: datetime) -> tuple[int, int]:
    """The delivery fee on Chic's returned parcels, and the extra parcels. Returns (parcels that
    got a fee, parcels added)."""
    s = seeder.s
    owner = seeder.users["chic_owner"]
    came_back = await s.scalars(
        select(Order).where(
            Order.store_profile_id == chic.id,
            Order.status.in_(("returned", "refused")),
            Order.fee.is_(None),
        )
    )
    fees = 0
    for order in came_back:
        order.fee = FEE
        fees += 1
    numbers = [(await seeder.identity.add("phone", raw, source="demo"))[0] for raw in EXTRA_NUMBERS]
    for p in EXTRA:
        shipped, done = now - timedelta(days=p.shipped), now - timedelta(days=p.done)
        order = Order(
            reference=new_reference(),
            store_profile_id=chic.id,
            seller_user_id=owner.id,
            buyer_identifier_id=numbers[p.buyer].id,
            items=[{"name": p.item, "qty": 1, "unit_price": p.total}],
            total=Decimal(p.total),
            fee=FEE,
            payment_method=p.payment,
            delivery_company="ColisExpress",
            carrier_code=CARRIER,
            tracking_number=p.tracking,
            city=p.city,
            governorate_code=p.governorate,
            status=p.status,
            confirm_token=f"demo-analysis-{p.key}",
            source="book",
            created_at=shipped - timedelta(days=2),
            confirmed_at=shipped - timedelta(days=1),
            shipped_at=shipped,
            delivered_at=done if p.status == "delivered" else None,
            closed_at=done if p.status == "returned" else None,
            # a returned parcel reached the shop again
            return_received_at=now - timedelta(days=p.back) if p.back is not None else None,
        )
        s.add(order)
        await s.flush()
        history = [
            ("pending_confirmation", shipped - timedelta(days=2), None),
            ("confirmed", shipped - timedelta(days=1), None),
            ("shipped", shipped, None),
            (p.status, done, p.note),
        ]
        for status, when, note in history:
            s.add(
                OrderEvent(
                    order_id=order.id,
                    status=status,
                    actor_user_id=owner.id,
                    note=note,
                    created_at=when,
                )
            )
    await s.flush()
    return fees, len(EXTRA)


async def build_store_analysis(seeder, stores: dict[str, str]) -> None:
    """Writes the views, the searches and the losses, then the cheat lines (see the module
    docstring). Runs after the scenes that make Chic's orders, saves, questions and posts."""
    now = datetime.now(UTC)
    chic = await seeder.profile(stores["chic"])
    views_now, views_before = await _views(seeder, chic, now)
    searches = await _searches(seeder, now)
    fees, parcels = await _losses(seeder, chic, now)

    seeder.report.append(
        f"Analyse and Audience: {views_now} views of Chic Store's products over 30 days (and "
        f"{views_before} before) from {len(PLACES) + 1} places and {len(GOVERNORATES) + 2} "
        "governorates, mostly in the evening; the saved page and Tataouine are 'moins de 5'; "
        f"{searches} Marché searches; its returned parcels carry their fee and reason "
        f"({fees} fees added) and {parcels} more parcels (Gabès: 1 sur 3 revient)"
    )
    seeder.cheat += [
        (
            "Step 34: Chic Store's audience (where it was seen, governorates, hours, actions)",
            "GET /api/v1/me/store/audience?days=30 (as chic_owner): places and governorates carry "
            "people; the saved page and Tataouine are under_five (no number); days=7 or 90",
        ),
        (
            "Step 34: Chic Store's four answers (losses, what sells, as pictured, carrier)",
            "GET /api/v1/me/store/analysis?days=30 (as chic_owner): losses by governorate (Gabès: "
            "1 parcel of 3 came back) and by reason, call_rule_on ['gabes'], sells with the orders "
            "per 100 people who saw each product, per_day with the period before",
        ),
        (
            "Step 34: a view is recorded live (and counted once in 30 minutes)",
            "POST /api/v1/market/views {place: 'market_feed', product_ids: [id], opened_id?} "
            "(signed out or in; a store's own views are not counted) -> 204; then GET "
            "/api/v1/me/store/audience: one more view",
        ),
    ]
