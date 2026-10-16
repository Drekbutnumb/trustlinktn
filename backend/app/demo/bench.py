"""The demo's category bench (section 9c, B1 and B3): what "Vous et votre catégorie" shows under
Chic Store's tab "Marché", "Les prix": its reply time, delivery days and "comme sur la photo" share
against the other stores of its category (fashion).

- **Six more stores of fashion**, invented ("Boutique Nour", "Dar Yasmine"...), each verified and
  open with one product and five finished Marché orders over the last 60 days: how fast the store
  answered the buyer's first message (its reply time), how many days from placed to delivered, and
  what the buyer said to "comme sur la photo ?" (a mix: from five "oui" to three of five). Their
  owners and three invented buyers are accounts of the seed that nobody signs in with (they are not
  personas: the dev switcher stays short).
- **Chic Store gets two finished orders with an answer** (received 40 and 55 days ago, the cash
  paid back by ColisExpress long ago, so its delivery board is unchanged): one "oui" and one "non"
  (the store said it went well). Its own share is 50 % against about 90 % in the category; its
  reply time (about 1 h 50) and its delivery days (about 2) are better than the median. A mix, as
  the drawing shows.
- **Why it is real data**: nothing here is a cached number. Orders, their events and the
  conversations (the buyer writes, the store answers after a known time) are rows like the app's, so
  the bench is computed from them (`GET /me/store/market/bench`, 10 minutes of cache).

Data first: `BENCH_STORES` and `CHIC_SALES` are plain rows. The numbers come from a fixed random
seed (`SEED`): the same every run. Invented stores and people only.
"""

import random
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, update

from app.demo.market import DEMO_PRODUCTS, DemoProduct, _open_store, _product
from app.demo.personas import DEMO_EMAIL_DOMAIN
from app.models.catalogue import Product
from app.models.commerce import Order, OrderEvent, OrderLine
from app.models.messaging import Conversation, ConversationMessage
from app.models.users import User
from app.services.conversations.closing import close_conversations
from app.services.email import email_hmac, encrypt_email
from app.services.market_orders.contact import encrypt_contact
from app.services.orders import new_reference
from app.services.settings import get_setting

SEED = 36
DEMO_CARRIER = "colisexpress"  # the demo's fictional delivery company (seed.py)
SALES_PER_STORE = 5
SALE_AGES = (6, 17, 28, 41, 55)  # days ago the buyer received the parcel (jittered)


@dataclass(frozen=True)
class BenchStore:
    """An invented store of fashion. `reply`: minutes the store usually takes to answer a buyer's
    first message; `days`: days from placed to delivered; `yes`: how many of its five buyers said
    "comme sur la photo: oui"."""

    url: str
    name: str
    tagline: str
    kind: str
    tags: list[str]
    tint: str
    ships: str
    product: tuple[str, str, list[str], str]  # name, price, hashtags, description
    reply: int
    days: float
    yes: int


# Names share no word with Chic's products on purpose: they are not "close products" (step 35).
BENCH_STORES = [
    BenchStore(
        "https://www.instagram.com/nour.boutique.demo/",
        "Boutique Nour",
        "Foulards et accessoires choisis à Sousse.",
        "resell",
        ["foulard", "accessoire", "sousse"],
        "olive",
        "sousse",
        (
            "Foulard en soie imprimé",
            "48.000",
            ["foulard", "soie"],
            "Foulard carré en soie, motif fleuri, bords roulottés à la main.",
        ),
        35,
        1.6,
        5,
    ),
    BenchStore(
        "https://www.facebook.com/dar.yasmine.demo",
        "Dar Yasmine",
        "Caftans et tenues de fête brodés à la main.",
        "make",
        ["caftan", "broderie", "fete"],
        "prune",
        "tunis",
        (
            "Caftan brodé bleu nuit",
            "185.000",
            ["caftan", "broderie"],
            "Caftan long en crêpe bleu nuit, broderie dorée au col et aux poignets.",
        ),
        80,
        2.4,
        4,
    ),
    BenchStore(
        "https://www.instagram.com/souk.mode.tunis.demo/",
        "Souk Mode Tunis",
        "Prêt-à-porter du quotidien, nouveautés chaque semaine.",
        "resell",
        ["pull", "maille", "tunis"],
        "ardoise",
        "tunis",
        (
            "Pull maille côtelée gris",
            "72.000",
            ["pull", "maille"],
            "Pull en maille côtelée, col rond, coupe ample. Se lave en machine à 30°.",
        ),
        150,
        2.9,
        5,
    ),
    BenchStore(
        "https://www.facebook.com/maison.lina.demo",
        "Maison Lina",
        "Vêtements d'intérieur et de saison, cousus à Monastir.",
        "make",
        ["kimono", "coton", "monastir"],
        "sable",
        "monastir",
        (
            "Kimono léger fleuri",
            "64.000",
            ["kimono", "coton"],
            "Kimono en coton léger, imprimé fleuri, deux poches, ceinture à nouer.",
        ),
        190,
        3.2,
        4,
    ),
    BenchStore(
        "https://www.instagram.com/atelier.salwa.demo/",
        "Atelier Salwa",
        "Ceintures et petite maroquinerie en cuir, faites à Nabeul.",
        "make",
        ["ceinture", "cuir", "nabeul"],
        "terracotta",
        "nabeul",
        (
            "Ceinture tressée marron",
            "55.000",
            ["ceinture", "tresse"],
            "Ceinture en cuir tressé marron, boucle en laiton, trois longueurs.",
        ),
        260,
        3.8,
        3,
    ),
    BenchStore(
        "https://www.facebook.com/chez.hana.demo",
        "Chez Hana",
        "Mode femme en petites séries, envoi soigné.",
        "resell",
        ["pantalon", "viscose", "bizerte"],
        "ocean",
        "bizerte",
        (
            "Pantalon large en viscose",
            "79.000",
            ["pantalon", "viscose"],
            "Pantalon large en viscose, taille haute élastiquée, deux poches.",
        ),
        420,
        4.6,
        4,
    ),
]

# Chic Store's two finished orders with an answer: (its product key, days ago the buyer received it,
# days from placed to delivered, "comme sur la photo ?").
CHIC_SALES = [("jupe", 40, 2.1, True), ("chemise", 55, 2.8, False)]

# Three invented buyers share the orders (phone, nickname, name).
BUYERS = [
    ("21 810 101", "leila.k", "Leila K."),
    ("21 810 102", "sami.r", "Sami R."),
    ("21 810 103", "wafa.m", "Wafa M."),
]
# Number of accounts this scene adds to the seed (owners + buyers): the seed's own test counts them.
BENCH_USERS = len(BENCH_STORES) + len(BUYERS)
BENCH_PRODUCTS = len(BENCH_STORES)
BENCH_CONVERSATIONS = len(BENCH_STORES) * SALES_PER_STORE


def owner_key(store: BenchStore) -> str:
    return f"bench_{store.name.lower().replace(' ', '_')}_owner"


async def _account(seeder, key: str, phone: str, nickname: str, label: str, kind: str) -> User:
    """An account of the seed that is not a persona (nobody signs in with it): the same row the
    seed makes for a persona."""
    s = seeder.s
    ident, _ = await seeder.identity.add("phone", phone, source="demo")
    now = datetime.now(UTC)
    email = f"{nickname}@{DEMO_EMAIL_DOMAIN}"
    user = User(
        phone_identifier_id=ident.id,
        role_code="user",
        display_name=nickname,
        nickname=nickname,
        full_name_encrypted=seeder.crypto.encrypt(label, aad="full_name"),
        email_hmac=email_hmac(seeder.crypto, email),
        email_encrypted=encrypt_email(seeder.crypto, email),
        email_verified_at=now,
        password_hash=seeder.demo_password_hash,
        password_changed_at=now,
        account_type=kind,
    )
    s.add(user)
    await s.flush()
    await s.execute(
        update(User).where(User.id == user.id).values(created_at=now - timedelta(days=150))
    )
    await s.refresh(user)
    seeder.users[key] = user
    return user


def _spread(rng: random.Random, centre: float, share: float) -> float:
    """A value within `share` (0..1) of the centre."""
    return centre * rng.uniform(1 - share, 1 + share)


async def _sale(
    seeder,
    profile_id,
    owner: User,
    buyer: User,
    product: Product,
    *,
    ago: float,
    days: float,
    answer: bool | None,
    reply_minutes: int | None,
    window: int,
    now: datetime,
    number: int,
) -> Order:
    """One finished Marché order as the app leaves it (events included) and, when the store took
    `reply_minutes` to answer the buyer, its conversation. Rows are written directly so every date
    is a real past date."""
    s = seeder.s
    received = now - timedelta(days=ago)
    delivered = received - timedelta(hours=1)
    placed = delivered - timedelta(days=days)
    confirmed = placed + timedelta(hours=2)
    shipped = placed + timedelta(days=days * 0.35)
    price = Decimal(product.price)
    fee = Decimal("7.000")
    order = Order(
        reference=new_reference(),
        store_profile_id=profile_id,
        seller_user_id=owner.id,
        buyer_identifier_id=buyer.phone_identifier_id,
        buyer_user_id=buyer.id,
        buyer_confirmed_at=placed,
        items=[{"name": product.name, "qty": 1, "unit_price": f"{price:.3f}", "options": {}}],
        total=price + fee,
        payment_method="cod",
        city="Tunis",
        confirm_token=f"demo-bench-{number}",
        source="market",
        status="delivered",
        delivery_mode_code="carrier",
        governorate_code="tunis",
        delivery_encrypted=encrypt_contact(
            seeder.crypto,
            address="Rue des Jasmins 12, El Menzah",  # the city is its own field
            recipient=buyer.display_name or "Acheteur",
            phone2=None,
        ),
        subtotal=price,
        fee=fee,
        expected_on=(placed + timedelta(days=days)).date(),
        consent_at=placed,
        commitment_at=placed,
        created_at=placed,
        confirmed_at=confirmed,
        shipped_at=shipped,
        delivered_at=delivered,
        buyer_received_at=received,
        # a parcel of ColisExpress (the demo's company) whose cash the store got back 3 days later:
        # nothing waits at the carrier, so the delivery board of step 33 is as it was
        carrier_code=DEMO_CARRIER,
        delivery_company="ColisExpress",
        tracking_number=f"CE-{9000 + number}",
        remitted_at=delivered + timedelta(days=3),
        remitted_amount=price + fee,
        access_until=delivered + timedelta(days=window),
        closed_at=None,
        as_pictured=answer,
        as_pictured_at=received + timedelta(hours=2) if answer is not None else None,
        store_went_well=True if answer is not None else None,
        store_answered_at=received + timedelta(hours=3) if answer is not None else None,
        outcome_shown_at=received + timedelta(hours=3) if answer is not None else None,
    )
    s.add(order)
    await s.flush()
    s.add(
        OrderLine(
            order_id=order.id,
            product_id=product.id,
            options={},
            name=product.name,
            unit_price=price,
            quantity=1,
        )
    )
    for status, actor, when, note in (
        ("pending_confirmation", buyer, placed, "placed by the buyer"),
        ("confirmed", owner, confirmed, None),
        ("shipped", owner, shipped, None),
        ("delivered", owner, delivered, None),
        ("delivered", buyer, received, "received, confirmed by the buyer"),
    ):
        s.add(
            OrderEvent(
                order_id=order.id, status=status, actor_user_id=actor.id, note=note, created_at=when
            )
        )
    if reply_minutes is not None:
        asked = placed + timedelta(hours=3)
        answered = asked + timedelta(minutes=reply_minutes)
        conversation = Conversation(
            kind_code="order",
            buyer_user_id=buyer.id,
            store_profile_id=profile_id,
            store_user_id=owner.id,
            order_id=order.id,
            last_message_at=answered,
            buyer_read_at=answered,
            store_read_at=answered,
        )
        s.add(conversation)
        await s.flush()
        for author, side, text, when in (
            (buyer, "buyer", "Bonjour, vous livrez bien le jour annoncé ?", asked),
            (owner, "store", "Bonjour, oui : le colis part demain, vous serez appelé.", answered),
        ):
            s.add(
                ConversationMessage(
                    conversation_id=conversation.id,
                    author_user_id=author.id,
                    side=side,
                    body=text,
                    created_at=when,
                )
            )
    await s.flush()
    return order


async def build_bench(seeder, stores: dict[str, str]) -> None:
    """Writes the six stores, their sales and Chic's two (see the module docstring). Runs after the
    Marché and the scenes that read Chic's numbers: nothing before it depends on it. `stores`:
    persona key -> page url (Chic's)."""
    s = seeder.s
    now = datetime.now(UTC)
    rng = random.Random(SEED)
    window = int(await get_setting(s, "order_contact_access_days"))

    buyers = [
        await _account(seeder, f"bench_buyer_{i}", phone, nick, name, "buyer")
        for i, (phone, nick, name) in enumerate(BUYERS, start=1)
    ]
    counter = 0
    made = 0
    for number, store in enumerate(BENCH_STORES, start=1):
        owner = await _account(
            seeder,
            owner_key(store),
            f"21 810 2{number:02d}",
            f"bench.shop{number}",
            f"{store.name} (category bench)",
            "store",
        )
        await _open_store(
            seeder,
            (
                store.url,
                owner_key(store),
                store.name,
                store.tagline,
                store.kind,
                ["fashion"],
                store.tags,
                store.tint,
                store.ships,
                "exchange_7d",
                {"fee_plan_code": "flat", "flat_fee": Decimal("7.000"), "default_delay_days": 2},
                {},
                120,
            ),
        )
        profile = await seeder.profile(store.url)
        name, price, hashtags, description = store.product
        product = await _product(
            seeder,
            DemoProduct(
                f"bench_{number}",
                owner_key(store),
                name,
                price,
                "fashion",
                None,
                description,
                24 * 45,
                {(): 8},
                hashtags=hashtags,
            ),
            {owner_key(store): profile.id},
        )
        answers = [True] * store.yes + [False] * (SALES_PER_STORE - store.yes)
        rng.shuffle(answers)
        for age, answer in zip(SALE_AGES, answers, strict=True):
            counter += 1
            await _sale(
                seeder,
                profile.id,
                owner,
                buyers[counter % len(buyers)],
                product,
                ago=age + rng.uniform(-2, 2),
                days=round(_spread(rng, store.days, 0.15), 1),
                answer=answer,
                reply_minutes=max(5, round(_spread(rng, store.reply, 0.25) / 5) * 5),
                window=window,
                now=now,
                number=counter,
            )
            made += 1

    # Chic Store: two finished orders with an answer, one "oui" and one "non".
    chic = await seeder.profile(stores["chic"])
    chic_owner = seeder.users["chic_owner"]
    by_key = {spec.key: spec for spec in DEMO_PRODUCTS if spec.store == "chic_owner"}
    for key, ago, days, answer in CHIC_SALES:
        counter += 1
        product = await s.scalar(
            select(Product).where(Product.profile_id == chic.id, Product.name == by_key[key].name)
        )
        await _sale(
            seeder,
            chic.id,
            chic_owner,
            buyers[counter % len(buyers)],
            product,
            ago=ago,
            days=days,
            answer=answer,
            reply_minutes=None,  # Chic's reply time stays the one of its own conversations
            window=window,
            now=now,
            number=counter,
        )

    # The finished orders' conversations close a week later, as the order timers do.
    closed = await close_conversations(s, now)
    await s.flush()

    seeder.report.append(
        f"Category bench: {len(BENCH_STORES)} more stores of fashion ({made} finished Marché "
        "orders over 60 days, reply times from 35 min to 7 h, delivery from 1.6 to 4.6 days, "
        f"'comme sur la photo' from 3 of 5 to 5 of 5), Chic Store gets {len(CHIC_SALES)} "
        f"finished orders with an answer (one 'oui', one 'non'); {closed} order conversations "
        "closed"
    )
    seeder.cheat += [
        (
            "Step 36: Chic Store against its category (fashion: median, 10th and 90th percentile "
            "of 7 stores; Chic replies and delivers faster than the median, its 'comme sur "
            "la photo' share is 50 % against about 90 %)",
            "GET /api/v1/me/store/market/bench (as chic_owner)",
        ),
        (
            "Step 36: another store reads the same category with its own numbers (a store of the "
            "bench, e.g. Boutique Nour: bench.shop1, 21 810 201)",
            "sign in with the number 21 810 201, then GET /api/v1/me/store/market/bench",
        ),
        (
            "Step 36: a store alone in its category shows 'moins de 5' (Dar Rayhana, beauty, or "
            "Tech Monastir, electronics): no median, low or high, only what is its own",
            "GET /api/v1/me/store/market/bench (as darrayhana_owner)",
        ),
    ]
