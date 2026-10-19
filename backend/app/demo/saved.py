# ruff: noqa: RUF001

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, update

from app.demo.market import DEMO_PRODUCTS
from app.models.catalogue import Product, ProductEvent
from app.models.claims import DisputeFollow
from app.models.community import Reaction, StoreFollow
from app.services.claims import ConflictError
from app.services.dispute_follows import DisputeFollowService
from app.services.public_disputes import published_at
from app.services.saved.details import record_price_at_save
from app.services.saved.items import SavedService
from app.services.saved.lists import SavedListService


@dataclass
class SavedProduct:
    key: str
    saved_hours_ago: float
    price_when_saved: str
    list_name: str | None = None
    note: str | None = None
    alert_price: bool = False
    events: tuple[tuple[str, float], ...] = ()


PRODUCTS = (
    SavedProduct("robe", 1.5, "99.000", alert_price=True),
    SavedProduct(
        "montre",
        60,
        "89.000",
        list_name="Cadeaux",
        note="Idée cadeau pour mon frère : garantie boutique de 6 mois, reconditionnée et testée.",
        events=(("sold_out", 96), ("back_in_stock", 5)),
    ),
    SavedProduct(
        "plateau",
        30,
        "42.000",
        list_name="Pour la maison",
        note="Pour le salon : vérifier qu'il tient sur la table basse (40 × 28 cm).",
    ),
)
LISTS = ("Cadeaux", "Pour la maison")
POST_NOTE = ("chic_dress", "Le guide des tailles est dans les commentaires.")
STORE_FOLLOWED_HOURS_AGO = 40
DISPUTES = ("c4", "c1", "c5", "unverified", "unpaid", "fast_tracked")
DISPUTE_MAX_DAYS = 4


async def build_saved(seeder) -> None:
    s, now = seeder.s, datetime.now(UTC)
    amira = seeder.who("amira")
    by_name = {spec.key: spec.name for spec in DEMO_PRODUCTS}
    products: dict[str, Product] = {}
    for item in PRODUCTS:
        product = await s.scalar(select(Product).where(Product.name == by_name[item.key]))
        assert product is not None, item.key
        products[item.key] = product
        saved = await s.scalar(
            select(Reaction).where(
                Reaction.user_id == amira.id,
                Reaction.target_type == "product",
                Reaction.target_id == product.id,
                Reaction.kind == "save",
            )
        )
        if saved is None:
            saved = Reaction(
                user_id=amira.id, target_type="product", target_id=product.id, kind="save"
            )
            s.add(saved)
        saved.created_at = now - timedelta(hours=item.saved_hours_ago)
        for kind, hours in item.events:
            data = {"options": {}, "total": 0 if kind == "sold_out" else 5}
            s.add(
                ProductEvent(
                    product_id=product.id,
                    kind=kind,
                    data=data,
                    created_at=now - timedelta(hours=hours),
                )
            )
        await s.flush()
        await record_price_at_save(s, amira.id, product.id, Decimal(item.price_when_saved))
    await s.flush()

    lists = SavedListService(s)
    made = {name: await lists.create(amira, name) for name in LISTS}
    saved_page = SavedService(
        s, amira, s3_public=seeder.s3_public, bucket=seeder.bucket, redis=seeder.redis
    )
    for item in PRODUCTS:
        await saved_page.update(
            "product",
            str(products[item.key].id),
            list_id=made[item.list_name].id if item.list_name else None,
            note=item.note,
            alert_price=True if item.alert_price else None,
        )
    post_key, post_note = POST_NOTE
    await saved_page.update("post", str(seeder.posts[post_key].id), note=post_note)

    chic = seeder.stores["chic"]
    followed = await s.execute(
        update(StoreFollow)
        .where(StoreFollow.user_id == amira.id, StoreFollow.profile_id == chic.id)
        .values(created_at=now - timedelta(hours=STORE_FOLLOWED_HOURS_AGO))
    )
    if not followed.rowcount:
        s.add(
            StoreFollow(
                user_id=amira.id,
                profile_id=chic.id,
                created_at=now - timedelta(hours=STORE_FOLLOWED_HOURS_AGO),
            )
        )

    dispute = None
    for name in DISPUTES:
        claim = getattr(seeder, name, None)
        if claim is None or claim.case_number is None:
            continue
        try:
            await DisputeFollowService(s, seeder.crypto).follow(amira, claim.case_number)
        except ConflictError:
            continue
        row = await s.scalar(
            select(DisputeFollow).where(
                DisputeFollow.user_id == amira.id, DisputeFollow.claim_id == claim.id
            )
        )
        row.created_at = min(
            now,
            max(published_at(claim) + timedelta(minutes=1), now - timedelta(days=DISPUTE_MAX_DAYS)),
        )
        dispute = claim
        break
    await s.flush()

    page = await saved_page.page(limit=60)
    seeder.report.append(
        f"Saved page: Amira keeps {page.counts.product} products (the dress whose price dropped "
        "from 99 to 89 DT, the watch back in stock, a tray with a note), "
        f"{page.counts.post} posts, {page.counts.store} followed store, "
        f"{page.counts.dispute} followed public dispute"
        f"{' (' + dispute.case_number + ')' if dispute is not None else ''}, in "
        f"{len(page.lists)} lists (Cadeaux, Pour la maison); {page.counts.unseen} things changed "
        "since she saved them (nothing looked at yet)"
    )
    seeder.cheat += [
        (
            "Step 28: Amira's saved page: a price drop (99 to 89 DT), a product back in stock, "
            "a store with new products, a dispute that moved; two lists and notes",
            "GET /api/v1/me/saved/items (as buyer_amira)",
        ),
        (
            "Step 28: the dress saved at 99 DT that costs 89 DT now",
            str(products["robe"].id),
        ),
        (
            "Step 28: the watch that came back in stock (list Cadeaux, with a note)",
            str(products["montre"].id),
        ),
        (
            "Step 28: her lists and what is in each",
            "GET /api/v1/me/saved/lists, GET /api/v1/me/saved/items?list=<id> (as buyer_amira)",
        ),
        (
            "Step 28: the badge of Enregistrés, then 'Depuis votre dernière visite' back to zero",
            "GET /api/v1/me/counters (saved_unseen), POST /api/v1/me/saved/seen {}",
        ),
        (
            "Step 28: change a note or a list live (a note of 200 characters at most)",
            'PUT /api/v1/me/saved/items/product/{id} {"note": "...", "list_id": "..."}',
        ),
    ]
