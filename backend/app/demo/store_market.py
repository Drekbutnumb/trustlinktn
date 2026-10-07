"""The demo's market tab, watch and stock (build map DSH-6, DSH-7, DSH-8, section 9b): what Chic
Store's tabs "Marché" ("Les prix", "La demande", "Veille", "Hashtags") and "Produits" ("Stock",
"Sorties") show.

- **Close products.** Three products of other open stores whose names look like Chic's: Mode Sfax's
  linen dress (cheaper than Chic's, and it just went down from 95 DT: the alert "a close product
  went under mine" waits for the worker), Mode Sfax's linen shirt (dearer), Promo Nabeul's leather
  bag (dearer than Chic's promotion price). Chic's dress is above the median, the shirt below.
- **Searches.** What buyers looked for during 30 days, week by week so the hashtags' trend shows
  (`robe` and `lin` go up), with three searches that find nothing ("robe lin grande taille",
  "chemise lin noire", "ensemble lin deux pieces"). Words only: no account, no device.
- **A waiting list.** Four readers wait for the beige XL of Chic's linen dress (sold out): Chic
  sees "4", never who, and tells them all with one reception.
- **The watch.** Chic follows Mode Sfax and Promo Nabeul; their products' events of the last days
  (put online, a price that went down, a size back in stock) are what "Veille" lists.
- **A release.** One scheduled product of Chic (in three days) for "Sorties"; the products put
  online in the last days come from the Marché scene.

Data first: `CLOSE_PRODUCTS`, `SEARCHES`, `WAITING` and `EVENTS` are plain rows. Invented stores,
products and people only.
"""

import random
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.demo.market import DemoProduct, _product
from app.models.catalogue import MarketSearch, Product, ProductEvent
from app.models.community import StoreFollow
from app.models.system import OutboxJob
from app.services.catalogue.alerts import AlertService
from app.services.store_market.close_alert import notify_close_cheaper, queue_close_cheaper

SEED = 35
ROBE = "Robe lin beige, coupe droite"  # Chic Store's dress (app/demo/market.py)
GOVERNORATES = ["tunis", "tunis", "ariana", "sfax", "sousse", "nabeul", "bizerte"]

# Products of other open stores, close to Chic's. `drop`: (old price, new price, days ago).
CLOSE_PRODUCTS = [
    DemoProduct(
        "robe_mode",
        "mode_owner",
        "Robe en lin beige, coupe droite",
        "82.000",
        "fashion",
        "dress",
        "Robe droite en lin, couleur beige, fermeture à glissière dans le dos. Elle taille "
        "normalement.",
        40,
        {("s",): 2, ("m",): 4, ("l",): 3, ("xl",): 0},
        axes=("size_clothes",),
        hashtags=["lin", "robe", "sfax"],
        facts=[("material", "Matière", "100 % lin"), ("fit", "Coupe", "droite")],
        drop=("95.000", "82.000", 1),
    ),
    DemoProduct(
        "chemise_mode",
        "mode_owner",
        "Chemise lin blanc, col classique",
        "69.000",
        "fashion",
        "top",
        "Chemise en lin blanc, col classique, manches longues retroussables.",
        75,
        {("s",): 2, ("m",): 3, ("l",): 3},
        axes=("size_clothes",),
        hashtags=["lin", "chemise", "sfax"],
        facts=[("material", "Matière", "100 % lin")],
    ),
    DemoProduct(
        "sac_promo",
        "promo_owner",
        "Sac cuir camel, grandes anses",
        "135.000",
        "fashion",
        "bag",
        "Grand sac en cuir camel, doublure en coton, deux poches intérieures.",
        100,
        {(): 3},
        hashtags=["sac", "cuir", "nabeul"],
        facts=[("material", "Matière", "cuir véritable")],
    ),
]

# Chic Store's product put online in three days (the "Sorties" calendar).
SCHEDULED = DemoProduct(
    "robe_bleue",
    "chic_owner",
    "Robe lin bleu ciel, manches courtes",
    "92.000",
    "fashion",
    "dress",
    "Robe en lin bleu ciel, manches courtes, ceinture à nouer. Nouvelle série de l'été.",
    6,
    {("s",): 3, ("m",): 5, ("l",): 4},
    axes=("size_clothes",),
    hashtags=["lin", "robe", "ete"],
    facts=[("material", "Matière", "100 % lin")],
    status="scheduled",
)
SCHEDULED_IN_DAYS = 3

# (words, products found, category, how many times: this week, the week before, the 16 days
# before). Words are what the Marché logs: normalised, without prices or sizes.
SEARCHES = [
    ("robe lin", 7, "fashion", (16, 9, 12)),
    ("chemise lin", 5, "fashion", (7, 5, 7)),
    ("sac cuir", 3, "fashion", (5, 4, 5)),
    ("jupe plisse", 2, "fashion", (3, 2, 3)),
    ("parfum jasmin", 3, "beauty", (7, 6, 5)),
    ("telephone samsung", 3, "electronics", (8, 7, 9)),
    ("ecouteurs", 2, "electronics", (3, 2, 2)),
    ("panier osier", 1, "home", (3, 2, 1)),
    # Searches that find nothing: "cherché, mais introuvable".
    ("robe lin grande taille", 0, "fashion", (8, 4, 2)),
    ("chemise lin noire", 0, "fashion", (5, 3, 1)),
    ("ensemble lin deux pieces", 0, "fashion", (4, 2, 1)),
]

# Readers who wait for the beige XL of Chic's dress (sold out).
WAITING = ["amira", "salma", "ines", "mehdi"]
WAITING_FOR = {"size_clothes": "xl"}

# Events of the followed stores' products (product name, kind, data, days ago): put online, a price
# that went down, a size back in stock. The price drop of Mode Sfax's dress is already written by
# its product (`drop`).
EVENTS = [
    ("Chemise lin blanc, col classique", "back_in_stock", {"options": {"size_clothes": "l"}}, 2),
    ("Veste en jean, coupe large", "back_in_stock", {"options": {"size_clothes": "xl"}}, 2.5),
    ("Sac cuir camel, grandes anses", "back_in_stock", {"options": {}}, 1.2),
    ("Robe en lin beige, coupe droite", "sold_out", {"options": {"size_clothes": "xl"}}, 4),
]


def _moment(rng: random.Random, first: float, last: float, now: datetime) -> datetime:
    """A moment between `first` and `last` days ago, more often in the evening."""
    days = rng.uniform(first, last)
    moment = now - timedelta(days=days)
    hour = rng.choices(range(24), weights=[1] * 8 + [3] * 8 + [6] * 4 + [8] * 4)[0]
    moment = moment.replace(hour=hour, minute=rng.randrange(60))
    return moment if moment <= now else moment - timedelta(days=1)


async def build_store_market(seeder, stores: dict[str, str]) -> None:
    """Writes the demo's close products, searches, waiting list, follows and events, then the
    alert (see the module docstring). Runs after the Marché, the saved page's alerts and the
    delivery scenes: it needs Chic's, Mode Sfax's and Promo Nabeul's products."""
    s = seeder.s
    now = datetime.now(UTC)
    mode = await seeder.profile(stores["mode"])
    promo = await seeder.profile(stores["promo"])
    profiles = {"mode_owner": mode.id, "promo_owner": promo.id}

    made: dict[str, Product] = {}
    for spec in CLOSE_PRODUCTS:
        made[spec.key] = await _product(seeder, spec, profiles)
    chic = await seeder.profile(stores["chic"])
    scheduled = await _product(seeder, SCHEDULED, {"chic_owner": chic.id})
    scheduled.release_at = now + timedelta(days=SCHEDULED_IN_DAYS)

    # The history of the followed stores' products.
    by_name = {
        p.name: p
        for p in await s.scalars(select(Product).where(Product.profile_id.in_([mode.id, promo.id])))
    }
    for name, kind, data, days in EVENTS:
        s.add(
            ProductEvent(
                product_id=by_name[name].id,
                kind=kind,
                data=data,
                created_at=now - timedelta(days=days),
            )
        )

    # Chic follows Mode Sfax and Promo Nabeul: "Veille".
    owner = seeder.users["chic_owner"]
    for profile in (mode, promo):
        s.add(StoreFollow(user_id=owner.id, profile_id=profile.id))

    # What buyers searched, week by week (a fixed random seed: the same numbers every run).
    rng = random.Random(SEED)
    searches = 0
    for words, found, category, (week, before, older) in SEARCHES:
        for count, first, last in ((week, 0.05, 6.9), (before, 7.05, 13.9), (older, 14.05, 29.5)):
            for _ in range(count):
                s.add(
                    MarketSearch(
                        q=words,
                        results=found,
                        category_code=category,
                        governorate_code=rng.choice(GOVERNORATES),
                        created_at=_moment(rng, first, last, now),
                    )
                )
                searches += 1

    # Four readers wait for the beige XL of Chic's dress (its stock is 0): a count, never who.
    robe = await s.scalar(select(Product).where(Product.name == ROBE))
    for name in WAITING:
        await AlertService(s).put(seeder.who(name), robe.id, WAITING_FOR)
    await s.flush()
    # The price of Mode Sfax's dress just went down under Chic's: the alert is told once for the
    # pair and the day. The check's row is the memory and is marked as sent (the seed truncates
    # the outbox at the end; nothing runs in the background), and Chic's bell gets the notice now.
    # (The history lines written above do not write the check: it is asked for here.)
    queued = await queue_close_cheaper(s, made["robe_mode"].id, Decimal("95.000"))
    await s.flush()
    rows = await s.scalars(
        select(OutboxJob).where(
            OutboxJob.job_type == "market.close_cheaper",
            OutboxJob.payload["close_product_id"].astext == str(made["robe_mode"].id),
        )
    )
    for row in rows:
        row.dispatched_at = now
        await notify_close_cheaper(
            s,
            uuid.UUID(row.payload["user_id"]),
            uuid.UUID(row.payload["product_id"]),
            uuid.UUID(row.payload["close_product_id"]),
        )
    await s.flush()

    seeder.report.append(
        f"Store market tab: {len(CLOSE_PRODUCTS)} products of other stores close to Chic's (Mode "
        "Sfax's dress went down 95 → 82 DT, under Chic's 89 DT: "
        f"{queued} alert in Chic's bell), {searches} Marché searches over 30 days "
        f"({sum(1 for q in SEARCHES if q[1] == 0)} that find nothing), {len(WAITING)} readers "
        "wait for the XL of Chic's dress, Chic follows 2 stores, 1 product scheduled"
    )
    seeder.cheat += [
        (
            "Step 35: Chic Store's market tab (its prices against close products, what buyers "
            "search, three searches that find nothing, 4 readers waiting for the XL, hashtags)",
            "GET /api/v1/me/store/market (as chic_owner)",
        ),
        (
            "Step 35: the watch (Mode Sfax and Promo Nabeul followed: a price that went down, a "
            "size back in stock, close to Chic's dress)",
            "GET /api/v1/me/store/watch (as chic_owner)",
        ),
        (
            "Step 35: the close-product alert for the dress (in Chic's bell: market.close_cheaper, "
            "told once per pair and day)",
            "GET /api/v1/me/notifications (as chic_owner)",
        ),
        (
            "Step 35: lower a dearer close product under Chic's price live and watch the alert "
            "(Mode Sfax's shirt, 69 DT, under Chic's 65 DT: the check runs at once, the worker "
            "tells)",
            'PATCH /api/v1/me/store/products/<id> {"price": "59.000"} (as mode_owner; the shirt, '
            "id from GET /api/v1/me/store/products)",
        ),
        (
            "Step 35: Chic's stock (cells, pace, days left; 4 readers wait for the beige XL)",
            "GET /api/v1/me/store/stock (as chic_owner)",
        ),
        (
            "Step 35: receive stock for the XL: the 4 readers are told (product.back_in_stock)",
            f"POST /api/v1/me/store/products/{robe.id}/reception "
            '{"cells": [{"options": {"colour": "beige", "size_clothes": "xl"}, "quantity": 6}]} '
            "(as chic_owner)",
        ),
        (
            "Step 35: the releases calendar (one product in 3 days, the latest products with "
            "their first week)",
            "GET /api/v1/me/store/releases (as chic_owner)",
        ),
    ]
