# The multiplication sign of the dimensions is intended (French typography):
# ruff: noqa: RUF001
"""The demo's conversations (build map section 7b): what the Messages page shows, for Amira (the
buyer of the demo) and for chic_owner (the store): the conversation of Amira's order at Chic Store
with the order's own steps inside it, a photo and a number masked; questions about products, one
answered in Derja (the "Traduire" button), one where Mode Sfax asks to be paid first (flagged: the
buyer reads a warning), one waiting for the store ("à répondre"), a few answered ones that give
Chic Store its reply time; and one closed conversation (an order finished 8 days ago: readable,
nobody can write in it).

Data first: `TALKS` is plain rows, so one more conversation is one more row. `build_conversations`
writes them through the real service (`ConversationService.open` / `send` / `mark_read`), so the
guards, the unread counts, the notifications and the closing are the ones the app has; only the
dates are in the past (`at`). Invented people and stores only: no real number is used.
"""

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
    """One message: who writes it (`buyer` | `store`), how many hours ago, what, and a picture when
    it carries one: "parcel:<photo key>", the order packed for the courier (art.packed_parcel, the
    item a real photo of app/demo/photos, the label the order's)."""

    side: str
    ago: float
    text: str | None
    photo: str | None = None


@dataclass
class Talk:
    """One demo conversation. `about`: ("product", product key) or ("order", order key).
    `buyer_read` / `store_read`: hours ago each side last read (None: as writing left it)."""

    key: str
    buyer: str  # a buyer persona key of the seed (WHO)
    store: str  # persona key of the store's account
    about: tuple[str, str]
    says: list[Say] = field(default_factory=list)
    buyer_read: float | None = None
    store_read: float | None = None


# Chic Store's ready replies (the Messages drawing's three, and one with the variables): French,
# whatever the demo account's language, so the demo reads well.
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
    # Amira's order at Chic Store (placed 22 h ago, confirmed 20 h ago): the order's steps sit
    # between the messages. Her number is masked as she writes it; the store sends a photo.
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
        buyer_read=19.5,  # she read the confirmation; the photo of the parcel is new
    ),
    # Amira asked before ordering the perfume: the store answers in Derja ("Traduire").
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
    # Mode Sfax asks to be paid first: flagged, the buyer reads a warning (never blocked).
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
    # Waiting for chic_owner: the buyer wrote last ("à répondre"), one unread.
    Talk(
        "salma_chic",
        "salma",
        "chic_owner",
        ("product", "robe"),
        [Say("buyer", 5, "Bonjour, elle existe en taille XL ? Et la longueur fait combien ?")],
    ),
    # Three answered questions of the last week: with Amira's order they give Chic Store its
    # reply time (the median of the waits, about 2 h).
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
    # Ines's order of the order book at Tech Monastir, finished 8 days ago: its conversation is
    # closed (still readable, nobody can write).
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
    """Ines's order of the order book at Tech Monastir (typed by the store, confirmed by the buyer
    on WhatsApp): delivered 10 days ago. The buyer says "received" later, once the conversation has
    its messages (a finished order would refuse them: they are written in the past)."""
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
    """The picture of a message (Say.photo): "parcel:<photo key>" = the order packed for the
    courier, its label with the store's name, the order's reference and where it goes."""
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
    # a real photo of a parcel being taped, the order's label on it (photos/colis.jpg); the drawn
    # box with the item inside only when that photo is missing
    parcel = art.real_photo("colis")
    return art.labelled_parcel(parcel, lines) if parcel else art.packed_parcel(item, lines)


async def build_conversations(
    seeder, products: dict[str, Product], orders: dict[str, Order]
) -> dict[str, Conversation]:
    """Writes the demo conversations (see the module docstring); returns them by key. Runs after
    the demo orders: it needs them, the stores' products and their open state."""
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
        for say in sorted(talk.says, key=lambda m: -m.ago):  # oldest first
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

    # The buyer of the order book says "received" 8.5 days ago: 7 days later the conversation
    # closes (the order timers do it every few minutes; here it is done once, at once).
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
    """A `message.new` line is read when its recipient read the conversation after it."""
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
