# The multiplication sign of the dimensions is intended (French typography):
# ruff: noqa: RUF001
"""The demo's saved page (build map 8c, SAV-1 and SAV-2): what Amira keeps and what changed since,
for the screen "Enregistrés" (`saved-desktop`).

Amira keeps three products: the linen dress, saved before its price dropped from 99 to 89 DT (the
page says "10 DT de moins", a fact, never a deal), a connected watch that was sold out and came back
in stock, and an olive-wood tray with a private note. Two lists, "Cadeaux" (the watch) and "Pour la
maison" (the tray); a note on a saved post; the two posts she already saved (the community scene);
Chic Store, which she follows since before three of its products went online; and one public dispute
she follows (the first one she is not a party to), followed the day after it was published, so what
moved since shows. Nothing is looked at yet: the strip "Depuis votre dernière visite" counts the
news until she opens the page and `POST /me/saved/seen` clears it.

The saves are rows of the tables each kind lives in (backdated, like the Marché's own saves); the
price when saved goes through `record_price_at_save`, the lists and notes through the real services
(`SavedListService`, `SavedService`), so the rules (a note of 200 characters, a list name, only her
own) are the app's own. Data first: `PRODUCTS` is plain rows. Invented products and people only.
"""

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
    key: str  # the demo product (app/demo/market.py)
    saved_hours_ago: float  # when she saved it (never before it was published)
    price_when_saved: str  # what it cost then
    list_name: str | None = None
    note: str | None = None
    alert_price: bool = False
    # (event kind, hours ago): what happened to it since (the product's own history)
    events: tuple[tuple[str, float], ...] = ()


PRODUCTS = (
    # Saved 90 minutes after it went online, an hour before the price dropped (99 -> 89 DT).
    SavedProduct("robe", 1.5, "99.000", alert_price=True),
    # Sold out four days ago, back in stock yesterday: "de retour en stock".
    SavedProduct(
        "montre",
        60,
        "89.000",
        list_name="Cadeaux",
        note="Idée cadeau pour mon frère : garantie boutique de 6 mois, reconditionnée et testée.",
        events=(("sold_out", 96), ("back_in_stock", 5)),
    ),
    # Nothing happened to this one: a saved thing with a note and a list, no news.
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
# Chic Store: followed before three of its products went online (the dress, the shirt, the bag).
STORE_FOLLOWED_HOURS_AGO = 40
# The disputes she may follow, in order: the first she is not a party to.
DISPUTES = ("c4", "c1", "c5", "unverified", "unpaid", "fast_tracked")
DISPUTE_MAX_DAYS = 4


async def build_saved(seeder) -> None:
    """Writes Amira's saved page (see the module docstring)."""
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
        except ConflictError:  # she is a party to it: it is already in her disputes
            continue
        row = await s.scalar(
            select(DisputeFollow).where(
                DisputeFollow.user_id == amira.id, DisputeFollow.claim_id == claim.id
            )
        )
        # followed the day after it was published (at most a few days ago), so what moved shows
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
