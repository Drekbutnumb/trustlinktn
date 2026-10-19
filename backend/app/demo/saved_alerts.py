from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.api.v1.saved_alerts_schemas import MySavedSearchIn, MySavedSearchQueryIn
from app.models.catalogue import Product, ProductEvent
from app.models.community import Reaction
from app.models.saved import SavedDetail, SavedSearch
from app.services.saved_alerts.price_alerts import queue_price_drops
from app.services.saved_alerts.searches import SavedSearchService

SEARCHES = [
    (
        "amira",
        "robe lin",
        MySavedSearchQueryIn(q="robe lin", price_max=Decimal("80")),
        True,
        "Pour l'été, taille M.",
        6,
        4,
    ),
    ("amira", "panier osier", MySavedSearchQueryIn(q="panier osier"), False, None, 3, 3),
]

WATCHED = [
    ("Veste en jean, coupe large", 3, "110.000", False),
    ("Jean droit brut", 1, "105.000", True),
]
PRICE_DROPS = [("Jean droit brut", "105.000", "95.000", 2)]

WEEK_SAVES = [
    ("karim", "Robe lin beige, coupe droite", 1),
    ("ines", "Robe lin beige, coupe droite", 3),
    ("mehdi", "Sac cuir camel, anses réglables", 2),
    ("youssef", "Chemise en lin blanc", 0),
    ("salma", "Jupe plissée noire", 5),
    ("karim", "Chemise en lin blanc", 9),
]


async def _product(seeder, name: str) -> Product:
    return await seeder.s.scalar(select(Product).where(Product.name == name))


async def _save(seeder, user, product: Product, days_ago: float) -> bool:
    exists = await seeder.s.scalar(
        select(Reaction.id).where(
            Reaction.user_id == user.id,
            Reaction.target_type == "product",
            Reaction.target_id == product.id,
            Reaction.kind == "save",
        )
    )
    if exists is not None:
        return False
    seeder.s.add(
        Reaction(
            user_id=user.id,
            target_type="product",
            target_id=product.id,
            kind="save",
            created_at=datetime.now(UTC) - timedelta(days=days_ago),
        )
    )
    return True


async def build_saved_alerts(seeder) -> None:
    s = seeder.s
    now = datetime.now(UTC)

    service = SavedSearchService(s)
    made = []
    for who, name, query, alert, note, created, looked in SEARCHES:
        out = await service.create(
            seeder.who(who), MySavedSearchIn(name=name, query=query, alert_new=alert)
        )
        row = await s.get(SavedSearch, out.id)
        row.note = note
        row.created_at = now - timedelta(days=created)
        row.last_seen_at = now - timedelta(days=looked)
        made.append((who, row))
    await s.flush()
    fresh = {}
    for who, row in made:
        out = (await service.list_mine(seeder.who(who))).items
        fresh[row.name] = next(i for i in out if i.id == row.id)

    for name, old, new, days in PRICE_DROPS:
        product = await _product(seeder, name)
        product.price = Decimal(new)
        s.add(
            ProductEvent(
                product_id=product.id,
                kind="price_changed",
                data={"old": old, "new": new},
                created_at=now - timedelta(days=days),
            )
        )
    await s.flush()

    chic = seeder.who("chic")
    for name, days, at_save, alert in WATCHED:
        product = await _product(seeder, name)
        await _save(seeder, chic, product, days)
        detail = await s.scalar(
            select(SavedDetail).where(
                SavedDetail.user_id == chic.id,
                SavedDetail.target_type == "product",
                SavedDetail.target_id == product.id,
            )
        )
        if detail is None:
            s.add(
                SavedDetail(
                    user_id=chic.id,
                    target_type="product",
                    target_id=product.id,
                    price_at_save=Decimal(at_save),
                    alert_price=alert,
                )
            )

    for who, name, days in WEEK_SAVES:
        await _save(seeder, seeder.who(who), await _product(seeder, name), days)
    await s.flush()

    queued = await queue_price_drops(s)
    await s.flush()

    robe = fresh["robe lin"]
    seeder.report.append(
        f"Saved page: Amira keeps {len(SEARCHES)} searches ('robe lin' has {robe.new_results} new "
        f"results since her last look), Chic Store watches {len(WATCHED)} products of Mode Sfax "
        f"(the jeans went down 105 → 95 DT), {len(WEEK_SAVES) - 1} saves of Chic's products this "
        f"week; {queued} price-drop notice(s) wait for the worker"
    )
    seeder.cheat += [
        (
            "Step 29: Amira's saved searches ('robe lin' with 2 new results since her last look, "
            "'panier osier' with its alert off)",
            "GET /api/v1/me/saved/searches (as buyer_amira)",
        ),
        (
            "Step 29: switch a saved search's alert off, add a note, delete it (soft)",
            'PATCH /api/v1/me/saved/searches/<id> {"alert_new": false, "note": "..."}',
        ),
        (
            "Step 29: Chic Store's 'Prix à suivre' (two Mode Sfax products, the jeans' price "
            "history 105 → 95 DT, its nearest own product)",
            "GET /api/v1/me/saved/watch (as chic_owner)",
        ),
        (
            "Step 29: Chic Store's 'Chez vous' (saves of its products this week: counts only)",
            "GET /api/v1/me/store/saves-week (as chic_owner)",
        ),
        (
            "Step 29: the price-drop notice for Chic Store's alert on the jeans (told once, after "
            "the worker ran: saved.price_drop)",
            "GET /api/v1/me/notifications (as chic_owner)",
        ),
        (
            "Step 29: change a price live and watch the alert (the price check runs at once)",
            'PATCH /api/v1/me/store/products/<id> {"price": ...} (as mode_owner)',
        ),
    ]
