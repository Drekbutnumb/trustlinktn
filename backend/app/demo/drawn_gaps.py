"""The demo's drawn gaps (section 9c, Part G, "Step 38"): what the last drawings show and the first
demo steps did not have, every row written the way the app writes it.

- **G1 · FAQ proposals.** Three buyers (Ines, Salma, Karim) asked about Chic Store's striped dress,
  in their own words, "existe en taille grand ?", over the last day; the store answered each one.
  The same question three times is a proposal for the store's FAQ (`GET /me/store/faq-proposals`).
  The questions are public product comments, so they go through the product comment service.
- **G2 · "Pour vous".** Nothing is added: Amira follows Chic Store and ordered from it, and Chic has
  two public disputes, so her "Pour vous" order puts them first while "Récents" starts with the
  newest dispute (about another store). The step reads both orders and notes it in the seed's
  mismatches if they ever come out the same.
- **G3 · Shared products.** A big card by Chic Store in the Mode community (its new striped dress)
  and a mini line by Amira in "Avant d'acheter" (the earphones she ordered at Tech Monastir and
  received: "achat vérifié", computed from her finished order). A store shares one product a day
  per community, so the bag Chic shared in Mode a few hours ago is moved to the day before.
- **G4 · The orders board.** An order taken on Facebook, typed in the store's order book, waits for
  the buyer's WhatsApp confirmation (channel `facebook`); and Amira's confirmed order of the bag has
  its parcel photo (a private evidence of the store, the photo the store also sent in the
  conversation).
- **G5 · "Je ne serai pas là".** Amira's shipped order (the coffee table, Atelier Bois Sousse) has
  her `another_day` event and the message in the order's conversation, through the same service as
  the route; the store is told.

Communities are found by what they are (the one tied to the fashion category, the help one), not by
name. Every row is fixed: no random value is drawn here. Invented people and stores only.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.core.tz import tunis_today
from app.demo import art
from app.demo.market import DEMO_PRODUCTS
from app.demo.market_orders import happening_at
from app.models.catalogue import Product, ProductView
from app.models.claims import Evidence
from app.models.commerce import Order
from app.models.community import Community, Post
from app.models.images import Notification
from app.services.catalogue.cards import MarketCards
from app.services.catalogue.comments import ProductCommentService
from app.services.community.media import MediaService
from app.services.community.posts import PostInput, PostService
from app.services.community.ranking import load_weights, rescore_post
from app.services.faq_proposals import FaqProposals
from app.services.market_orders.buyer import BuyerOrders
from app.services.market_orders.order_moves import another_day
from app.services.market_orders.store import StoreOrderService
from app.services.orders import OrderService
from app.services.public_disputes import PublicDisputes
from app.services.store_analysis.views import Viewer

# Posts this step adds (the seed's test counts the community posts with them) and the conversation
# it opens (Amira's, about her shipped order).
DRAWN_POSTS = 2
DRAWN_CONVERSATIONS = 1

# ---------- G1 · the question three buyers asked about Chic's striped dress ----------
FAQ_PRODUCT = "robe_rayee"
# (who, hours ago, the question): the dress was put online 30 hours ago
FAQ_ASKS = [
    ("ines", 26, "La robe rayée existe en taille grand ?"),
    ("karim", 14, "Robe rayée taille grand, elle est dispo ?"),
    ("salma", 5, "La robe rayée existe en taille grand ?"),
]
FAQ_ANSWER = "Oui, elle existe en L : il en reste 2. La taille est élastique, elle s'adapte bien."

# ---------- G3 · products shared in communities ----------


@dataclass(frozen=True)
class Share:
    """A shared product. `community`: ("category", a product category code) for a category
    community, ("help", "") for the help one; `card`: big | mini."""

    who: str  # a WHO name of the seed
    product: str  # a key of DEMO_PRODUCTS
    card: str
    community: tuple[str, str]
    text: str
    hours_ago: float


SHARES = [
    # Chic Store's new dress as a big card (a store: its own product, a category community)
    Share(
        "chic",
        "robe_rayee",
        "big",
        ("category", "fashion"),
        "Nouvelle robe en lin rayé : manches courtes, taille élastique, en S, M et L.",
        30,  # a store may share one product a day per community: the demo's live share stays free
    ),
    # Amira's earphones, a mini line with "achat vérifié" (her order at Tech Monastir arrived)
    Share(
        "amira",
        "ecouteurs",
        "mini",
        ("help", ""),
        "Reçus en trois jours, le boîtier de charge est conforme à la photo. Je les utilise "
        "depuis deux semaines : la batterie tient une journée.",
        7,
    ),
]

# ---------- G4 · the board ----------
BOOK_BUYER = "28 410 701"  # an invented number: the buyer of the order taken on Facebook
BOOK_ITEMS = [{"name": "Sac cuir camel, anses réglables", "qty": 1, "unit_price": "120.000"}]
BOOK_PLACED_HOURS = 3
PHOTO_ORDER = "demo-amira_confirmed"  # Amira's confirmed order of the bag at Chic Store
PHOTO_TAKEN_HOURS = 1.5  # the store packed it and sent her the same photo (step 22)

# ---------- G5 · "Je ne serai pas là" ----------
ANOTHER_DAY_ORDER = "demo-amira_shipped"  # the coffee table at Atelier Bois Sousse, on its way
ANOTHER_DAY_IN_DAYS = 3
ANOTHER_DAY_NOTE = "Je serai chez ma sœur à Sfax jusqu'à jeudi."


async def _product(session, by_name: dict[str, str], key: str) -> Product:
    return await session.scalar(select(Product).where(Product.name == by_name[key]))


async def _faq(seeder, product: Product, comments: ProductCommentService) -> str | None:
    """G1: the three questions (public comments of kind question) and the store's three answers,
    dated over the last day. Returns the question the proposal shows."""
    s, now = seeder.s, datetime.now(UTC)
    owner = seeder.users["chic_owner"]
    made = []
    for who, hours, text in FAQ_ASKS:
        asked = await comments.create(seeder.who(who), product.id, text, kind="question")
        asked.created_at = now - timedelta(hours=hours)
        answer = await comments.create(owner, product.id, FAQ_ANSWER, parent_id=asked.id)
        answer.created_at = now - timedelta(hours=hours - 1)
        made += [(asked, hours), (answer, hours - 1)]
    await s.flush()
    for comment, hours in made:  # the bell lines carry the comments' dates
        await s.execute(
            update(Notification)
            .where(Notification.payload["comment_id"].astext == str(comment.id))
            .values(created_at=now - timedelta(hours=hours))
        )
    proposals = await FaqProposals(s).proposals(owner)
    return proposals[0].question if proposals else None


async def _community(session, kind: str, value: str) -> Community:
    stmt = select(Community).where(Community.archived_at.is_(None))
    if kind == "category":
        stmt = stmt.where(Community.product_category_code == value)
    else:
        stmt = stmt.where(Community.category == "help", Community.product_category_code.is_(None))
    return (await session.scalars(stmt.order_by(Community.created_at, Community.slug))).first()


async def _shares(seeder, by_name: dict[str, str], chic_url: str) -> list[Post]:
    """G3: the two posts, dated a few hours back (all older than the newest demo post, 3 hours)."""
    s, now = seeder.s, datetime.now(UTC)
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    posts = PostService(s, None, media)
    weights = await load_weights(s)
    chic = await seeder.profile(chic_url)

    # A store shares one product a day per community: the bag Chic shared in Mode this morning
    # (step 20) moves to the day before, so a second post of today is allowed.
    earlier = await s.scalars(
        select(Post).where(
            Post.store_profile_id == chic.id,
            Post.kind == "shared_product",
            Post.created_at > now - timedelta(days=1),
        )
    )
    for post in earlier:
        post.created_at = post.last_activity_at = now - timedelta(hours=30)
        rescore_post(post, weights)
    await s.flush()

    made = []
    for share in SHARES:
        community = await _community(s, *share.community)
        product = await _product(s, by_name, share.product)
        post = await posts.create(
            seeder.who(share.who),
            PostInput(
                community=community.slug,
                kind="shared_product",
                title="",
                body=share.text,
                product_id=product.id,
                product_card=share.card,
            ),
        )
        post.created_at = post.last_activity_at = now - timedelta(hours=share.hours_ago)
        rescore_post(post, weights)  # the hot score depends on the age
        made.append(post)
    await s.flush()
    return made


async def _board(seeder) -> tuple[Order, Order]:
    """G4: the order taken on Facebook (typed by Chic, waiting for the buyer's WhatsApp
    confirmation) and the parcel photo on Amira's confirmed order."""
    s, now = seeder.s, datetime.now(UTC)
    owner = seeder.users["chic_owner"]

    placed = now - timedelta(hours=BOOK_PLACED_HOURS)
    with happening_at(placed):  # the order's first step carries its own date
        created = await OrderService(s, seeder.redis, seeder.crypto).create(
            owner,
            store_url=None,
            buyer_phone=BOOK_BUYER,
            items=BOOK_ITEMS,
            payment_method="cod",
            delivery_company="ColisExpress",
            tracking_number=None,
            city="Sfax",
            note=None,
            ip=None,
            carrier_code="colisexpress",
            channel_code="facebook",
        )
    book = created.order
    book.created_at = placed
    await s.flush()

    order = await s.scalar(select(Order).where(Order.confirm_token == PHOTO_ORDER))
    taken = now - timedelta(hours=PHOTO_TAKEN_HOURS)
    evidence = await seeder.evidence(owner, "item_photo", art.product_photo(7, "Colis prêt"))
    await s.execute(update(Evidence).where(Evidence.id == evidence).values(uploaded_at=taken))
    with happening_at(taken):
        await StoreOrderService(s, seeder.crypto, seeder.s3_public, seeder.bucket).set_parcel_photo(
            owner, order.id, evidence
        )
    await s.flush()
    return book, order


async def _another_day(seeder) -> Order:
    """G5: Amira says she will not be there, on her shipped order, through the route's service."""
    s = seeder.s
    amira = seeder.who("amira")
    order = await s.scalar(select(Order).where(Order.confirm_token == ANOTHER_DAY_ORDER))
    cards = MarketCards(s, amira, s3_public=seeder.s3_public, bucket=seeder.bucket)
    await another_day(
        BuyerOrders(s, seeder.crypto, cards),
        amira,
        order.id,
        tunis_today() + timedelta(days=ANOTHER_DAY_IN_DAYS),
        ANOTHER_DAY_NOTE,
        None,
    )
    await s.flush()
    return order


# The products Amira opened lately (the Marché's right column, "Vus récemment"): the dress she
# asked about, the bag in her basket and the earphones she ordered; hours ago, newest first.
RECENTLY_OPENED = [("robe", 2.0), ("sac", 5.0), ("ecouteurs", 30.0)]


async def _recently_opened(seeder, by_name: dict[str, str]) -> None:
    """G6: a few opened products of Amira's, written as the app writes a view (no one is named:
    the row holds a keyed hash)."""
    s, now = seeder.s, datetime.now(UTC)
    key = Viewer(seeder.who("amira"), None, "", "").key()
    for product_key, hours in RECENTLY_OPENED:
        product = await _product(s, by_name, product_key)
        s.add(
            ProductView(
                product_id=product.id,
                store_profile_id=product.profile_id,
                viewer_key=key,
                place="market_feed",
                governorate_code="tunis",
                opened=True,
                created_at=now - timedelta(hours=hours),
            )
        )
    await s.flush()


async def _for_you(seeder) -> tuple[list[str], list[str]]:
    """G2: the public disputes as Amira reads them, "Récents" then "Pour vous" (case numbers)."""
    disputes = PublicDisputes(seeder.s, seeder.crypto)
    amira = seeder.who("amira")
    newest = await disputes.feed(viewer=amira, limit=50)
    mine = await disputes.feed(viewer=amira, limit=50, sort="for_you")
    return [c.case_number for c in newest.items], [c.case_number for c in mine.items]


async def build_drawn_gaps(seeder, stores: dict[str, str]) -> None:
    """Writes G1 to G5 (see the module docstring), then the report line and the cheat lines.
    Runs after every scene it reads: the Marché, its orders and conversations, the public disputes,
    the communities. `stores`: persona key -> page url of Chic Store."""
    s = seeder.s
    by_name = {spec.key: spec.name for spec in DEMO_PRODUCTS}

    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    comments = ProductCommentService(s, None, media)  # no Redis: no posting limits while seeding
    dress = await _product(s, by_name, FAQ_PRODUCT)
    proposed = await _faq(seeder, dress, comments)
    if proposed is None:
        seeder.mismatches.append("FAQ proposals: Chic Store has no proposal after the three asks")

    posts = await _shares(seeder, by_name, stores["chic"])
    book, photo_order = await _board(seeder)
    shipped = await _another_day(seeder)
    await _recently_opened(seeder, by_name)

    newest, for_you = await _for_you(seeder)
    if newest == for_you:
        seeder.mismatches.append("Pour vous: Amira's order equals 'Récents' (no dispute is close)")

    seeder.report.append(
        f"Drawn gaps (9c): one FAQ proposal for Chic Store ({len(FAQ_ASKS)} buyers asked "
        f"'{proposed}'), {len(posts)} shared products (Chic's big card in Mode, Amira's mini line "
        "with 'achat vérifié' in Avant d'acheter), an order taken on Facebook waiting for its "
        "WhatsApp confirmation and a confirmed order with its parcel photo on Chic's board, "
        "Amira's 'Je ne serai pas là' on her shipped order, 'Pour vous' ahead of 'Récents' for "
        f"Amira ({len(for_you)} disputes)"
    )
    seeder.cheat += [
        (
            "Step 38: Chic Store's FAQ proposal (3 buyers asked the same: accept with an answer or "
            "hide it for 90 days)",
            "GET /api/v1/me/store/faq-proposals (as chic_owner); POST .../{key}/accept {answer} or "
            ".../{key}/dismiss",
        ),
        (
            "Step 38: 'Pour vous' on the public disputes (Chic's two disputes first: Amira follows "
            "it and ordered from it), then 'Récents' for the other order",
            "GET /api/v1/public/disputes?sort=for_you, then without sort (as buyer_amira)",
        ),
        (
            "Step 38: a store's big card in a category community (Chic's striped dress, Mode)",
            f"GET /api/v1/posts/{posts[0].id}",
        ),
        (
            "Step 38: a buyer's mini line, 'achat vérifié' (Amira's earphones, a help community)",
            f"GET /api/v1/posts/{posts[1].id}",
        ),
        (
            "Step 38: the order taken on Facebook, waiting for the buyer's WhatsApp confirmation "
            "(Chic's board, column 'À confirmer', channel Facebook)",
            f"GET /api/v1/me/store/orders/board (as chic_owner); order {book.id}",
        ),
        (
            "Step 38: a confirmed order whose parcel photo is taken (Amira's bag; the buyer never "
            "sees the file)",
            f"GET /api/v1/me/store/orders/{photo_order.id} (as chic_owner): parcel_photo",
        ),
        (
            "Step 38: 'Je ne serai pas là' on a shipped order (event another_day, the message in "
            "its conversation, the store told)",
            f"GET /api/v1/me/orders/{shipped.id} (as buyer_amira); store: boissousse_owner",
        ),
    ]
