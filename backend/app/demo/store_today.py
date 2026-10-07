"""The demo's "Aujourd'hui" and automatic rules (build map DSH-1, DSH-2, ACC-8, section 9a): what
Chic Store's first tab of "Ma boutique" shows, every kind of task at least once.

What the scenes before already leave in Chic's queue: a confirmed order to ship (Amira's sac), three
reviews without a reply, a question without an answer (Karim's, about Gabès), products nearly out of
stock. This scene adds what was missing, as data (`TODAY_ORDERS`, one more order is one more row):
- an order placed and not confirmed yet (Youssef's, it cancels itself in the evening): a task to
  confirm;
- Karim's confirmed order to Gabès: a task to ship, and one "call before" (the store's rule);
- an order Salma received, waiting for the store's "tout s'est bien passé ?": a task with a
  deadline (it goes automatic after `order_outcome_days`);
- a public dispute against Chic, filed by Mehdi: every required check passes, but the amount he
  typed is not in his screenshot and his photo went through an editor, so it goes public at once as
  "Non vérifié" (weight 0, the same road as the Promo Nabeul one): a task to answer, with a
  deadline.
Then Chic's rules: `call_before` Gabès, through the real service (logged like any change).
`auto_confirm_in_stock` stays off: the end-to-end order flow confirms Chic's orders by hand; the
presenter switches it on live in "Ma boutique", tab Réglages. The Monday summary runs once, so the
stores with something to say have their `store.weekly_summary` line in the bell.

Invented people and stores only.
"""

from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.api.v1.store_today_schemas import StoreRulesIn
from app.core.tz import TUNIS
from app.demo import art
from app.demo.market import DEMO_PRODUCTS
from app.demo.market_orders import DemoOrder, _place, _walk
from app.models.catalogue import Product
from app.services.ai import fasttrack
from app.services.settings import get_setting
from app.services.store_today.rules_service import StoreRulesService
from app.services.store_today.weekly import run_weekly_summary

# Chic Store's rules, as the settings page saves them.
CHIC_RULES = {"call_before": ["gabes"]}

TODAY_ORDERS = [
    # placed 4 hours ago, not confirmed yet: it cancels itself 24 h after it was placed
    DemoOrder(
        "youssef_chic_placed",
        "youssef",
        "chic_owner",
        [("chemise", {"colour": "white", "size_clothes": "m"}, 1)],
        placed=4,
    ),
    # confirmed, to Gabès: to ship, and the store asked to call before sending there
    DemoOrder(
        "karim_chic_gabes",
        "karim",
        "chic_owner",
        [("robe", {"colour": "camel", "size_clothes": "m"}, 1)],
        placed=9,
        steps=[("confirmed", 7)],
    ),
    # received three days ago, the store has not said how it went
    DemoOrder(
        "salma_chic_received",
        "salma",
        "chic_owner",
        [("chemise", {"colour": "white", "size_clothes": "m"}, 1)],
        placed=140,
        steps=[("confirmed", 136), ("shipped", 120), ("delivered", 100)],
        tracking=("CE-5611", "colisexpress"),
        received=76,
        as_pictured=True,
    ),
]


def _placed_to_cancel_tonight(placed: float, confirm_hours: float, now: datetime) -> float:
    """Hours ago for the order that "cancels itself tonight": it cancels `confirm_hours` after it
    was placed, and the queue's "Ce soir" group holds the deadlines before the end of the Tunis
    day. The row asks for the first order to be 4 hours old (a deadline 20 h from now); that is
    "tomorrow" whenever the seed runs after 04:00 Tunis time, so the deadline is pulled back inside
    today."""
    local = now.astimezone(TUNIS)
    midnight = datetime.combine(local.date() + timedelta(days=1), datetime.min.time(), tzinfo=TUNIS)
    left = (midnight - local).total_seconds() / 3600  # hours until the end of today
    ahead = confirm_hours - placed  # the deadline, from now
    if ahead < left:
        return placed
    return confirm_hours - max(left * 0.5, 0.25)


async def build_store_today(seeder, stores: dict[str, str], edited: Callable[[bytes, str], bytes]):
    """Writes the extra orders, the public dispute, Chic's rules and runs the Monday summary once,
    then the cheat lines. `edited`: the seed's "saved again by a photo editor" helper."""
    s = seeder.s
    now = datetime.now(UTC)
    chic = await seeder.profile(stores["chic"])
    owner = seeder.users["chic_owner"]

    products: dict[str, Product] = {}
    for spec in DEMO_PRODUCTS:
        if spec.store == "chic_owner":
            products[spec.key] = await s.scalar(
                select(Product).where(Product.profile_id == chic.id, Product.name == spec.name)
            )
    window = int(await get_setting(s, "order_contact_access_days"))
    made = {}
    confirm_hours = float(await get_setting(s, "order_confirm_hours"))
    for spec in TODAY_ORDERS:
        if spec.key == "youssef_chic_placed":
            spec = replace(spec, placed=_placed_to_cancel_tonight(spec.placed, confirm_hours, now))
        order = await _place(seeder, spec, products, now)
        await _walk(seeder, spec, order, now, window)
        made[spec.key] = order

    dispute = await _dispute(seeder, stores, edited)
    seeder.chic_unverified = dispute  # the dispute Chic has to answer (None if it did not publish)

    rules = await StoreRulesService(s).update(owner, StoreRulesIn(**CHIC_RULES))
    told = await run_weekly_summary(s, force=True)
    await s.flush()

    seeder.report.append(
        "Store today: Chic Store's queue holds every kind of task (an order to confirm, one to "
        "ship to Gabès with its 'call before', a delivered order waiting for 'how it went', a "
        "question, a review, a public dispute to answer, products nearly out of stock); its rules: "
        f"{'confirm at once' if rules.auto_confirm_in_stock else 'confirm by hand'}, call before "
        f"{', '.join(g.name.fr for g in rules.call_before)}; the Monday summary ran once ({told} "
        f"store{'s' if told != 1 else ''} told)"
    )
    seeder.cheat += [
        (
            "Step 32: Chic Store's queue of the day (every kind of task, soonest first)",
            "GET /api/v1/me/store/today (as chic_owner): groups tonight, tomorrow, anytime; tiles",
        ),
        (
            "Step 32: the search bar (an order by its reference, a product by name or hashtag)",
            "GET /api/v1/me/store/search?q=robe (as chic_owner); q=ORD- lists orders",
        ),
        (
            "Step 32: Chic's automatic rules (call before Gabès; 'confirm at once' goes on live)",
            "GET /api/v1/me/store/rules (as chic_owner); PUT the same shape to change them "
            "({message_on_ship, photo_before_ship, weekly_summary}: the other switches)",
        ),
        (
            "Step 32: with 'confirm at once' on, an order is confirmed at once (note 'auto:')",
            "PUT /api/v1/me/store/rules {auto_confirm_in_stock: true} (as chic_owner), then "
            "POST /api/v1/me/orders/market (as a buyer) -> status confirmed; the buyer is told "
            "(order.confirmed with auto: true); GET /api/v1/me/store/orders/{id} steps[].auto",
        ),
        (
            "Step 32: the 'call before' task (Karim's confirmed order to Gabès)",
            f"GET /api/v1/me/store/today -> kind call_before for {made['karim_chic_gabes'].id}",
        ),
        (
            "Step 32: ship an order with the rule 'Votre colis est parti' on",
            "PUT /api/v1/me/store/rules {message_on_ship: true}, then POST "
            f"/api/v1/me/store/orders/{made['karim_chic_gabes'].id}/ship {{tracking_number}}: the "
            "message is in the order's conversation (GET /api/v1/me/conversations)",
        ),
        (
            "Step 32: the Monday summary (kind store.weekly_summary in the owners' bell)",
            "runs Mondays at 9 h Tunis time (ran once with the seed); GET /api/v1/me/notifications",
        ),
    ]
    if dispute is not None:
        seeder.cheat.append(
            (
                "Step 32: the public dispute Chic has to answer (Mehdi's, Non vérifié)",
                f"GET /api/v1/public/disputes/{dispute.case_number}",
            )
        )


async def _dispute(seeder, stores: dict[str, str], edited):
    """Mehdi's dispute against Chic, published at once as "Non vérifié" (see the module doc)."""
    claim = await seeder.claim(
        seeder.users["buyer_mehdi"],
        {"type": "profile", "value": stores["chic"]},
        type_code="wrong_variant",
        title="Jupe commandée en M, reçue en S",
        text_="Commandit jupe plissée noire taille M men el page, 58 DT w 7 DT livraison. "
        "Jatni taille S, ma tkhallach 3al jiha mta3 el taille. Bé3ath l-etiquette w ma "
        "jawbounich.",
        kinds=[
            (
                "chat_screenshot",
                art.chat_screenshot(
                    "chic.store.demo",
                    [
                        ("them", "Bonjour, la jupe plissée noire est bien disponible en M"),
                        ("me", "taille M svp"),
                        ("them", "58 DT + livraison 7 DT, paiement au livreur"),
                        ("me", "ok, je commande"),
                        ("me", "jatni taille S, chnoua el 7al?"),
                        ("me", "ba3athtlek photo mta3 l'étiquette"),
                    ],
                    time="11:07",
                ),
            ),
            ("item_photo", edited(art.product_photo(27, "JUPE S"), "Snapseed 2.21")),
        ],
        amount="65.000",
        days_ago=5,
        filed_ago=timedelta(minutes=25),
    )
    outcome = await fasttrack.analyze_claim(seeder.s, claim.id, seeder.crypto, wait=False)
    await seeder.s.refresh(claim)
    if outcome != "published_unverified":
        reasons = (claim.ai_checks or {}).get("reasons")
        seeder.mismatches.append(f"Chic dispute (Non vérifié): {outcome} ({reasons})")
        return None
    return claim
