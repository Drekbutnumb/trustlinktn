# ruff: noqa: RUF001

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.demo import art
from app.models.catalogue import Product
from app.models.commerce import Order, OrderEvent
from app.models.images import Notification
from app.models.messaging import Conversation
from app.models.stores import StoreDetails
from app.services.community.media import MediaService
from app.services.conversations.closing import close_conversations
from app.services.conversations.ready_replies import ReadyReplyService
from app.services.conversations.service import ConversationService
from app.services.orders import new_reference


@dataclass
class Say:
    side: str
    ago: float
    text: str | None
    photo: str | None = None


@dataclass
class Talk:
    key: str
    buyer: str
    store: str
    about: tuple[str, str]
    says: list[Say] = field(default_factory=list)
    buyer_read: float | None = None
    store_read: float | None = None


CHIC_REPLIES = [
    ("Disponible", "Oui, disponible."),
    ("Délai d'envoi", "Envoi sous 24 h, livraison en 2 à 3 jours."),
    ("Guide des tailles", "Le guide des tailles est sur la fiche du produit."),
    (
        "Commande confirmée",
        "Bonjour {pseudo}, votre commande {commande} est confirmée : le livreur passe le {jour}.",
    ),
]

TALKS = [
    Talk(
        "amira_chic_order",
        "amira",
        "chic_owner",
        ("order", "amira_confirmed"),
        [
            Say(
                "buyer",
                21.5,
                "Bonjour, vous pouvez livrer après 17 h ? Je travaille la journée. "
                "Mon numéro est le 22 510 101 si besoin.",
            ),
            Say("store", 19.8, "Bonjour Amira, c'est noté pour le livreur : après 17 h."),
            Say(
                "store",
                1.5,
                "Votre sac part demain matin. Voici la photo du colis préparé.",
                photo="parcel:sac",
            ),
        ],
        buyer_read=19.5,
    ),
    Talk(
        "amira_rayhana",
        "amira",
        "darrayhana_owner",
        ("product", "parfum"),
        [
            Say("buyer", 40, "Bonjour, le parfum part avant l'Aïd si je commande aujourd'hui ?"),
            Say("store", 39.5, "Ey, tawa nab3thouh fi 48 se3a. Yousel 9bal el 3id."),
        ],
        buyer_read=39,
    ),
    Talk(
        "amira_tech",
        "amira",
        "techmonastir_owner",
        ("product", "montre"),
        [
            Say("buyer", 30, "Bonjour, la montre est compatible avec un téléphone Android ?"),
            Say(
                "store",
                28,
                "Oui, elle fonctionne avec Android 8 et plus, et avec iOS 14 et plus. "
                "Garantie boutique de 12 mois.",
            ),
        ],
        buyer_read=27,
    ),
    Talk(
        "youssef_mode",
        "youssef",
        "mode_owner",
        ("product", "veste"),
        [
            Say("buyer", 26, "Bonjour, la veste existe en taille L ?"),
            Say(
                "store",
                25,
                "Oui, la taille L est disponible. Pour la réserver, payez d'avance 30 DT par "
                "D17, on envoie ensuite.",
            ),
        ],
    ),
    Talk(
        "salma_chic",
        "salma",
        "chic_owner",
        ("product", "robe"),
        [Say("buyer", 5, "Bonjour, elle existe en taille XL ? Et la longueur fait combien ?")],
    ),
    Talk(
        "karim_chic",
        "karim",
        "chic_owner",
        ("product", "chemise"),
        [
            Say("buyer", 72, "Bonjour, la chemise se rétrécit au lavage ?"),
            Say("store", 70.5, "Non, le lin est lavé avant la coupe. Lavage à 30° conseillé."),
        ],
        buyer_read=70,
    ),
    Talk(
        "ines_chic",
        "ines",
        "chic_owner",
        ("product", "jupe"),
        [
            Say("buyer", 120, "Bonjour, la jupe a des poches ?"),
            Say("store", 118, "Oui, deux poches dans les coutures."),
        ],
        buyer_read=117,
    ),
    Talk(
        "mehdi_chic",
        "mehdi",
        "chic_owner",
        ("product", "sac"),
        [
            Say("buyer", 144, "Bonjour, le sac tient un ordinateur de 13 pouces ?"),
            Say("store", 141, "Oui, il mesure 32 × 24 cm : un portable de 13 pouces y tient."),
        ],
        buyer_read=140,
    ),
    Talk(
        "ines_tech_closed",
        "ines",
        "techmonastir_owner",
        ("order", "ines_book"),
        [
            Say("buyer", 13.5 * 24, "Bonjour, vous envoyez avec quel transporteur ?"),
            Say("store", 13.4 * 24, "Avec Aramex : le livreur vous appelle avant de passer."),
            Say("buyer", 8.5 * 24, "Bien reçu, tout marche. Merci."),
            Say("store", 8.4 * 24, "Merci à vous, bonne écoute."),
        ],
        buyer_read=8.3 * 24,
    ),
]


async def _book_order(seeder, products: dict[str, Product], now: datetime) -> Order:
    s = seeder.s
    ines, owner = seeder.who("ines"), seeder.users["techmonastir_owner"]
    product = products["ecouteurs"]
    price = product.price
    day = timedelta(days=1)
    order = Order(
        reference=new_reference(),
        store_profile_id=product.profile_id,
        seller_user_id=owner.id,
        buyer_identifier_id=ines.phone_identifier_id,
        buyer_user_id=ines.id,
        buyer_confirmed_at=now - 14 * day,
        items=[
            {
                "name": product.name,
                "size": None,
                "color": "noir",
                "qty": 1,
                "unit_price": f"{price:.3f}",
            }
        ],
        total=price,
        payment_method="cod",
        city="Sousse",
        delivery_company="Aramex",
        carrier_code="aramex",
        tracking_number="AR66012",
        confirm_token="demo-ines_book",
        source="book",
        status="delivered",
        delivered_at=now - 10 * day,
        created_at=now - 14 * day,
    )
    s.add(order)
    await s.flush()
    for status, ago, note in (
        ("pending_confirmation", 14, "recorded by the store"),
        ("confirmed", 13.9, "confirmed by the buyer"),
        ("shipped", 12, None),
        ("delivered", 10, None),
    ):
        s.add(
            OrderEvent(
                order_id=order.id,
                status=status,
                actor_user_id=owner.id,
                note=note,
                created_at=now - ago * day,
            )
        )
    await s.flush()
    return order


def _picture(spec: str, order: Order | None, store: str | None) -> bytes:
    kind, _, key = spec.partition(":")
    item = art.real_photo(key)
    assert kind == "parcel" and item is not None and order is not None, spec
    label = [
        store or "",
        order.reference,
        f"→ {order.city}" if order.city else "Retrait",
        "Payé à la livraison" if order.payment_method == "cod" else "",
    ]
    lines = [line for line in label if line]
    parcel = art.real_photo("colis")
    return art.labelled_parcel(parcel, lines) if parcel else art.packed_parcel(item, lines)


async def build_conversations(
    seeder, products: dict[str, Product], orders: dict[str, Order]
) -> dict[str, Conversation]:
    s = seeder.s
    now = datetime.now(UTC)
    orders = {**orders, "ines_book": await _book_order(seeder, products, now)}
    svc = ConversationService(s, None, s3_public=seeder.s3_public, bucket=seeder.bucket)
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    made: dict[str, Conversation] = {}
    replies = ReadyReplyService(s)
    for title, body in CHIC_REPLIES:
        await replies.create(products["robe"].profile_id, title, body)
    for talk in TALKS:
        buyer, store = seeder.who(talk.buyer), seeder.users[talk.store]
        kind, key = talk.about
        target = (
            {"product_id": products[key].id} if kind == "product" else {"order_id": orders[key].id}
        )
        conv, _ = await svc.open(buyer, **target)
        for say in sorted(talk.says, key=lambda m: -m.ago):
            who = buyer if say.side == "buyer" else store
            photo = None
            if say.photo:
                order = orders.get(key) if kind == "order" else None
                store_name = order and await s.scalar(
                    select(StoreDetails.name).where(
                        StoreDetails.profile_id == order.store_profile_id
                    )
                )
                data = _picture(say.photo, order, store_name)
                photo = await seeder.community_photo(media, who, data)
            await svc.send(who, conv.id, say.text, photo, at=now - timedelta(hours=say.ago))
        if talk.buyer_read is not None:
            await svc.mark_read(buyer, conv.id, at=now - timedelta(hours=talk.buyer_read))
        if talk.store_read is not None:
            await svc.mark_read(store, conv.id, at=now - timedelta(hours=talk.store_read))
        made[talk.key] = conv

    book = orders["ines_book"]
    book.buyer_received_at = now - timedelta(hours=8.5 * 24)
    s.add(
        OrderEvent(
            order_id=book.id,
            status="delivered",
            actor_user_id=book.buyer_user_id,
            note="received, confirmed by the buyer",
            created_at=book.buyer_received_at,
        )
    )
    await s.flush()
    closed = await close_conversations(s, now)
    await _read_bell(s)
    await s.flush()

    store_rows = [t for t in TALKS if t.store == "chic_owner"]
    seeder.report.append(
        f"Conversations: {len(made)} ({sum(t.about[0] == 'order' for t in TALKS)} of an order, "
        f"{sum(t.about[0] == 'product' for t in TALKS)} questions): Amira's order at Chic Store "
        "(steps inside, a photo, a number masked), a Derja answer to translate, Mode Sfax asking "
        f"to be paid first (flagged), one question waiting for chic_owner, {len(store_rows)} "
        f"conversations in Chic Store's inbox (and its {len(CHIC_REPLIES)} ready replies), "
        f"{closed} closed (order finished 8 days ago)"
    )
    seeder.cheat += [
        (
            "Step 22: Amira's order conversation with Chic Store (steps inside, a photo, a number "
            "masked, 1 unread)",
            str(made["amira_chic_order"].id),
        ),
        (
            "Step 22: Amira's question to Dar Rayhana (a Derja answer: 'Traduire')",
            str(made["amira_rayhana"].id),
        ),
        ("Step 22: Amira's question to Tech Monastir (answered)", str(made["amira_tech"].id)),
        (
            "Step 22: Mode Sfax asks Youssef to pay first (flagged: the buyer sees a warning)",
            str(made["youssef_mode"].id),
        ),
        (
            "Step 22: a question waiting for chic_owner ('à répondre', unread)",
            str(made["salma_chic"].id),
        ),
        (
            "Step 22: closed conversation (order finished 8 days ago: readable, nobody can write)",
            str(made["ines_tech_closed"].id),
        ),
        (
            "Step 22: the Messages list (as buyer_amira, chic_owner, mode_owner)",
            "GET /api/v1/me/conversations",
        ),
        (
            "Step 22: Chic Store's reply time (4 answered questions)",
            "GET /api/v1/me/conversations/<id> as buyer_amira: store_facts.reply_hours",
        ),
    ]
    return made


async def _read_bell(session) -> None:
    reads = {}
    for conv in await session.scalars(select(Conversation)):
        reads[(str(conv.id), conv.buyer_user_id)] = conv.buyer_read_at
        reads[(str(conv.id), conv.store_user_id)] = conv.store_read_at
    for n in await session.scalars(select(Notification).where(Notification.kind == "message.new")):
        read_at = reads.get((n.payload.get("conversation_id"), n.user_id))
        if read_at is not None and read_at >= n.created_at:
            await session.execute(
                update(Notification)
                .where(Notification.id == n.id)
                .values(read_at=n.created_at + timedelta(minutes=30))
            )
