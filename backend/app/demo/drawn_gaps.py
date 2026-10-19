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

DRAWN_POSTS = 2
DRAWN_CONVERSATIONS = 1

FAQ_PRODUCT = "robe_rayee"
FAQ_ASKS = [
    ("ines", 26, "La robe rayée existe en taille grand ?"),
    ("karim", 14, "Robe rayée taille grand, elle est dispo ?"),
    ("salma", 5, "La robe rayée existe en taille grand ?"),
]
FAQ_ANSWER = "Oui, elle existe en L : il en reste 2. La taille est élastique, elle s'adapte bien."


@dataclass(frozen=True)
class Share:
    who: str
    product: str
    card: str
    community: tuple[str, str]
    text: str
    hours_ago: float


SHARES = [
    Share(
        "chic",
        "robe_rayee",
        "big",
        ("category", "fashion"),
        "Nouvelle robe en lin rayé : manches courtes, taille élastique, en S, M et L.",
        30,
    ),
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

BOOK_BUYER = "28 410 701"
BOOK_ITEMS = [{"name": "Sac cuir camel, anses réglables", "qty": 1, "unit_price": "120.000"}]
BOOK_PLACED_HOURS = 3
PHOTO_ORDER = "demo-amira_confirmed"
PHOTO_TAKEN_HOURS = 1.5

ANOTHER_DAY_ORDER = "demo-amira_shipped"
ANOTHER_DAY_IN_DAYS = 3
ANOTHER_DAY_NOTE = "Je serai chez ma sœur à Sfax jusqu'à jeudi."


async def _product(session, by_name: dict[str, str], key: str) -> Product:
    return await session.scalar(select(Product).where(Product.name == by_name[key]))


async def _faq(seeder, product: Product, comments: ProductCommentService) -> str | None:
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
    for comment, hours in made:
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
    s, now = seeder.s, datetime.now(UTC)
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    posts = PostService(s, None, media)
    weights = await load_weights(s)
    chic = await seeder.profile(chic_url)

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
        rescore_post(post, weights)
        made.append(post)
    await s.flush()
    return made


async def _board(seeder) -> tuple[Order, Order]:
    s, now = seeder.s, datetime.now(UTC)
    owner = seeder.users["chic_owner"]

    placed = now - timedelta(hours=BOOK_PLACED_HOURS)
    with happening_at(placed):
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


RECENTLY_OPENED = [("robe", 2.0), ("sac", 5.0), ("ecouteurs", 30.0)]


async def _recently_opened(seeder, by_name: dict[str, str]) -> None:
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
    disputes = PublicDisputes(seeder.s, seeder.crypto)
    amira = seeder.who("amira")
    newest = await disputes.feed(viewer=amira, limit=50)
    mine = await disputes.feed(viewer=amira, limit=50, sort="for_you")
    return [c.case_number for c in newest.items], [c.case_number for c in mine.items]


async def build_drawn_gaps(seeder, stores: dict[str, str]) -> None:
    s = seeder.s
    by_name = {spec.key: spec.name for spec in DEMO_PRODUCTS}

    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    comments = ProductCommentService(s, None, media)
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
