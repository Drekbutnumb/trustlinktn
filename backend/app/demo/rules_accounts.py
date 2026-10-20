import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import text, update

from app.demo import art
from app.demo.personas import PHONES
from app.models.claims import Claim
from app.models.commerce import Order
from app.models.system import AuditLog
from app.services.ai import fasttrack, watcher
from app.services.orders import OrderService

MODE = "https://www.facebook.com/mode.sfax.demo"
RECYCLED = "21 840 220"
BUYER_FIRST_DAYS = 6
STORE_AFTER_DAYS = 2
RECYCLED_DAYS = 40
STAFF_VIEWS = 24
STAFF_OUTSIDE = 3


async def _backdate(seeder, claim_id: uuid.UUID, days: float) -> None:
    s = seeder.s
    await s.flush()
    await s.execute(text("ALTER TABLE claims DISABLE TRIGGER claims_guard"))
    await s.execute(
        update(Claim)
        .where(Claim.id == claim_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=days))
        .execution_options(synchronize_session=False)
    )
    await s.execute(text("ALTER TABLE claims ENABLE TRIGGER claims_guard"))
    await s.flush()


async def _revenge(seeder) -> Claim:
    u = seeder.users
    first = await seeder.claim(
        u["buyer_mehdi"],
        {"type": "profile", "value": MODE},
        type_code=None,
        title="Veste payée d'avance, jamais livrée",
        text_="J'ai payé 20 DT d'avance par D17 comme demandé, la veste n'est jamais arrivée et "
        "la page ne répond plus.",
        kinds=[
            (
                "chat_screenshot",
                art.chat_screenshot(
                    "Mode Sfax",
                    [("them", "20 DT d17 9bal"), ("me", "c bon b3atht"), ("me", "win el colis?")],
                    time="18:20",
                ),
            )
        ],
        amount="20.000",
        days_ago=BUYER_FIRST_DAYS + 1,
    )
    await _backdate(seeder, first.id, BUYER_FIRST_DAYS)
    orders = OrderService(seeder.s, seeder.redis, seeder.crypto)
    created = await orders.create(
        u["mode_owner"],
        store_url=None,
        buyer_phone=PHONES["buyer_mehdi"],
        items=[{"name": "Veste en jean", "qty": 1, "unit_price": "89.000"}],
        payment_method="cod",
        delivery_company="ColisExpress",
        tracking_number=None,
        city="Sfax",
        note=None,
        ip=None,
    )
    order = created.order
    await orders.set_status(u["mode_owner"], order.id, "confirmed", None, None)
    await orders.set_status(u["mode_owner"], order.id, "shipped", None, "AR4107")
    await orders.set_status(u["mode_owner"], order.id, "refused", None, None)
    revenge = await seeder.claim(
        u["mode_owner"],
        {"type": "phone", "value": PHONES["buyer_mehdi"]},
        type_code="refused_on_delivery",
        direction="seller_to_buyer",
        title="Colis refusé à la livraison",
        text_="Le client a refusé le colis de la veste à la porte, frais de retour à notre charge.",
        kinds=[
            ("chat_screenshot", art.chat_screenshot("Client", [("them", "ok nconfirmi")])),
            (
                "delivery_slip",
                art.tracking_screenshot("ColisExpress", "AR4107", "Refusé par le client"),
            ),
        ],
        amount="89.000",
        days_ago=STORE_AFTER_DAYS + 1,
        order_id=order.id,
    )
    await _backdate(seeder, revenge.id, STORE_AFTER_DAYS)
    await seeder.s.refresh(revenge)
    await fasttrack.store_checks(seeder.s, revenge, seeder.crypto)
    found = next(
        (
            c
            for c in (revenge.ai_checks or {}).get("checks", [])
            if c.get("code") == "filed_after_being_reported"
        ),
        None,
    )
    if not found or found.get("detail_code") != "reported_before":
        seeder.mismatches.append("rules: the revenge check did not find the buyer's claim")
    return revenge


async def _recycled(seeder) -> Claim:
    u = seeder.users
    claim = await seeder.claim(
        u["buyer_karim"],
        {"type": "phone", "value": RECYCLED},
        type_code=None,
        title="Téléphone payé sur Tayara, jamais envoyé",
        text_="Annonce Tayara d'un téléphone d'occasion : j'ai envoyé 150 DT, plus de réponse.",
        kinds=[
            (
                "chat_screenshot",
                art.chat_screenshot(
                    "Vendeur Tayara", [("them", "ab3ath 150 w nab3athlek"), ("me", "b3atht")]
                ),
            )
        ],
        amount="150.000",
        days_ago=RECYCLED_DAYS + 1,
    )
    await seeder.approve(claim)
    await _backdate(seeder, claim.id, RECYCLED_DAYS)
    return claim


async def _staff_access(seeder) -> None:
    s = seeder.s
    mod2 = seeder.users["moderator2"]
    now = datetime.now(UTC)
    for i in range(STAFF_VIEWS):
        outside = i < STAFF_OUTSIDE
        s.add(
            AuditLog(
                actor_id=mod2.id,
                action="evidence.view_original",
                target_type="evidence",
                target_id=str(uuid.uuid4()),
                detail={
                    "reason": "quality_review" if outside else "open_case",
                    "auto": not outside,
                },
                created_at=now - timedelta(hours=3, minutes=i * 5),
            )
        )
    await s.flush()
    await watcher.run(s)


async def build_rules_accounts(seeder) -> None:
    revenge = await _revenge(seeder)
    recycled = await _recycled(seeder)
    await _staff_access(seeder)
    refused = seeder.refused_claims[0]
    order = await seeder.s.get(Order, revenge.order_id)
    order_ref = order.reference if order else "-"
    seeder.report.append(
        "Rules: a store's claim filed after the buyer reported it (fact for the moderator), a "
        f"report about {RECYCLED} dated {RECYCLED_DAYS} days before the number's next holder, "
        f"a nightly staff access review ({STAFF_VIEWS} originals opened by moderator2)"
    )
    seeder.cheat += [
        ("Rules R1: Mode Sfax's claim filed after Mehdi reported it", str(revenge.id)),
        ("Rules R1: the order it is about", str(order_ref)),
        ("Rules R2: the report about 21 840 220 before its next holder", str(recycled.id)),
        ("Rules R3: a closed case of moderator (moderator2 needs a reason)", str(refused.id)),
    ]
