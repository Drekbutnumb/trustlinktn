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
READERS = 260
VIEWS_NOW = 720
VIEWS_BEFORE = 540
OPENED = 0.22

PLACES = [
    ("market_feed", 36),
    ("community_post", 26),
    ("market_search", 20),
    ("store_page", 10),
    ("home", 8),
]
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
HOURS = [0.2] * 6 + [1, 1, 2, 2, 3, 3, 4, 4, 3, 2, 3, 4, 5, 6, 8, 9, 7, 3]
PRODUCT_WEIGHTS = {
    "Robe lin beige, coupe droite": 34,
    "Chemise en lin blanc": 22,
    "Jupe plissée noire": 22,
    "Sac cuir camel, anses réglables": 14,
}
OTHER_WEIGHT = 6

SEARCHES = [
    ("robe lin", 6, "fashion", None, 5),
    ("chemise lin", 4, "fashion", "tunis", 3),
    ("sac cuir", 2, "fashion", None, 2),
    ("jupe plissee", 3, "fashion", "sfax", 2),
    ("lin", 12, None, None, 4),
]

CARRIER = "colisexpress"
EXTRA_NUMBERS = ["+21621800106", "+21621800107", "+21621800108"]


@dataclass
class Extra:
    key: str
    buyer: int
    item: str
    total: str
    status: str
    shipped: float
    done: float
    governorate: str
    city: str
    tracking: str
    payment: str = "cod"
    note: str | None = None
    back: float | None = None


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
FEE = Decimal("7.000")


def _weighted(rng: random.Random, rows: list[tuple[str, int]]) -> str:
    return rng.choices([r[0] for r in rows], weights=[r[1] for r in rows])[0]


def _reader(i: int, tag: str = "reader") -> str:
    return get_crypto().hmac("view_demo", f"{tag}-{i}").hex()


def _moment(rng: random.Random, day_from: int, day_to: int, now: datetime) -> datetime:
    while True:
        day = tunis_today() - timedelta(days=rng.randrange(day_from, day_to))
        hour = rng.choices(range(24), weights=HOURS)[0]
        moment = datetime.combine(day, time(hour, rng.randrange(60), rng.randrange(60)), TUNIS)
        if moment <= now:
            return moment


async def _views(seeder, chic, now: datetime) -> tuple[int, int]:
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
    for i in range(4):
        for product in rng.sample(products, 2):
            made.append(
                row(product, _reader(i, "saved"), "saved", "tunis", _moment(rng, 0, 30, now), True)
            )
            now_rows += 1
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
