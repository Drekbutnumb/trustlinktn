# The multiplication sign of the dimensions is intended (French typography):
# ruff: noqa: RUF001
"""The demo Marché (build map section 6): invented stores with their products, a few comments, one
store answer that asks to be paid first (flagged), one waiting list, saves and three products shared
in the category communities.

Data first: `MARKET_STORES` and `DEMO_PRODUCTS` are plain rows, so a new store or product is one
more row (a new store also needs one line in app/demo/personas.py). `build_market(seeder)` writes
them: the products as rows (like the factory of the tests: no photo needed, the page shows tinted
placeholders), everything else through the services (comments, alerts, shared posts), so counters,
flags and notifications are the ones the app makes.

Stores are invented ("Dar Rayhana", "Atelier Bois Sousse", "Tech Monastir"); the three existing demo
stores (Chic Store, Mode Sfax, Promo Nabeul) sell too. Never a real person or a real store.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, update

from app.demo import art
from app.demo.conversations import build_conversations
from app.demo.market_orders import build_market_orders
from app.models.catalogue import Product, ProductComment, ProductEvent, ProductVariant
from app.models.community import Community, Media, Reaction
from app.models.identity import Profile
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDelivery, StoreDetails
from app.services.catalogue.alerts import AlertService
from app.services.catalogue.comments import ProductCommentService
from app.services.community.media import MediaService
from app.services.community.posts import PostInput, PostService
from app.services.community.ranking import load_weights, rescore_post
from app.services.native_store import NativeStoreService, slug_for

RAYHANA = "https://www.facebook.com/dar.rayhana.demo"
BOIS = "https://www.instagram.com/atelier.bois.sousse.demo/"
TECH = "https://www.facebook.com/tech.monastir.demo"

# A store with a real shop (declared by the store, never verified): address, governorate, hours. Its
# buyers can pick the order up there (the delivery mode "pickup").
SHOPS = {
    RAYHANA: (
        "Souk des parfumeurs, local 14, Nabeul",
        "nabeul",
        {"mon": [["09:00", "18:00"]], "sat": [["09:00", "13:00"]], "sun": []},
    ),
}

# Which product category each demo category community is tied to (a store shares its products
# there: COM-4); the help communities have none.
COMMUNITY_CATEGORIES = {"fashion": "fashion", "electronics": "electronics", "beauty": "beauty"}

# url, owner persona, name, tagline, store type, categories, shop hashtags, tint, ships from,
# returns, fee plan + fees, parcel supplements, days verified
MARKET_STORES = (
    (
        RAYHANA,
        "darrayhana_owner",
        "Dar Rayhana",
        "Soins et parfums faits à Nabeul, au jasmin et à la figue de barbarie.",
        "make",
        ["beauty"],
        ["parfum", "jasmin", "nabeul"],
        "prune",
        "nabeul",
        "exchange_7d",
        {"fee_plan_code": "flat", "flat_fee": Decimal("7.000"), "default_delay_days": 2},
        {},
        70,
    ),
    (
        BOIS,
        "boissousse_owner",
        "Atelier Bois Sousse",
        "Meubles en bois massif, fabriqués à la main à Sousse.",
        "make",
        ["home"],
        ["bois", "maison", "faitmain"],
        "sable",
        "sousse",
        "refund_7d",
        {
            "fee_plan_code": "flat_south",
            "flat_fee": Decimal("8.000"),
            "south_fee": Decimal("12.000"),
            "default_delay_days": 4,
        },
        {"medium": "6.000", "large": "14.000"},
        110,
    ),
    (
        TECH,
        "techmonastir_owner",
        "Tech Monastir",
        "Téléphones reconditionnés et testés, garantie boutique de 12 mois.",
        "resell",
        ["electronics"],
        ["telephone", "reconditionne", "audio"],
        "ocean",
        "monastir",
        "exchange_7d",
        {"fee_plan_code": "flat", "flat_fee": Decimal("7.000"), "default_delay_days": 1},
        {},
        150,
    ),
)

Facts = list[tuple[str | None, str, str]]


@dataclass
class DemoProduct:
    """A demo product. `stock`: options (in the order of `axes`) -> stock; `promo`: (price, days
    left); `drop`: (old price, new price, days ago); `status` review = a sensitive category waiting
    for a moderator."""

    key: str
    store: str  # persona key of the owner
    name: str
    price: str
    category: str
    type_code: str | None
    description: str
    hours_ago: float
    stock: dict[tuple[str, ...], int]
    axes: tuple[str, ...] = ()
    hashtags: list[str] = field(default_factory=list)
    facts: Facts = field(default_factory=list)
    condition: str = "new"
    warranty: tuple[int, str] | None = None
    parcel: str = "small"
    free_option: tuple[str, list[str]] | None = None
    promo: tuple[str, int] | None = None
    drop: tuple[str, str, int] | None = None
    status: str = "published"
    excluded: list[str] = field(default_factory=list)
    # delivery terms (section 9c): preparation delay code, free delivery, exchange
    prep: str = "h24"
    free_delivery: bool = False
    exchange: bool = False


SIZES = ("s", "m", "l", "xl")

DEMO_PRODUCTS = [
    # ----- Chic Store: fashion with colours x sizes -----
    DemoProduct(
        "robe",
        "chic_owner",
        "Robe lin beige, coupe droite",
        "89.000",
        "fashion",
        "dress",
        "Robe droite en lin lavé, légère et opaque. Fermeture invisible au dos, deux poches dans "
        "les coutures. Elle taille normalement : prenez votre taille habituelle.",
        2,
        {
            ("beige", "s"): 2,
            ("beige", "m"): 3,
            ("beige", "l"): 1,
            ("beige", "xl"): 0,
            ("camel", "m"): 2,
            ("camel", "l"): 2,
        },
        axes=("colour", "size_clothes"),
        hashtags=["lin", "robe", "tunis"],
        facts=[
            ("material", "Matière", "100 % lin"),
            ("fit", "Coupe", "droite"),
            (None, "Longueur", "105 cm en M"),
            ("care", "Entretien", "lavable à 30°"),
        ],
        drop=("99.000", "89.000", 3),
        exchange=True,
    ),
    DemoProduct(
        "chemise",
        "chic_owner",
        "Chemise en lin blanc",
        "65.000",
        "fashion",
        "top",
        "Chemise ample en lin, col classique, boutons en nacre. Un peu transparente en plein "
        "soleil, comme tout lin blanc.",
        20,
        {("white", "s"): 0, ("white", "m"): 4, ("white", "l"): 2, ("white", "xl"): 1},
        axes=("colour", "size_clothes"),
        hashtags=["lin", "chemise"],
        facts=[("material", "Matière", "100 % lin"), ("care", "Entretien", "lavable à 30°")],
        prep="h48",
        exchange=True,
    ),
    DemoProduct(
        "sac",
        "chic_owner",
        "Sac cuir camel, anses réglables",
        "120.000",
        "fashion",
        "bag",
        "Sac en cuir véritable, doublure en coton et poche zippée. Les anses se règlent pour le "
        "porter à la main ou à l'épaule.",
        30,
        {("camel",): 4, ("black",): 3},
        axes=("colour",),
        hashtags=["sac", "cuir"],
        facts=[("material", "Matière", "cuir véritable"), (None, "Taille", "32 × 24 cm")],
        promo=("95.000", 5),
        free_delivery=True,
        exchange=True,
    ),
    DemoProduct(
        "jupe",
        "chic_owner",
        "Jupe plissée noire",
        "58.000",
        "fashion",
        None,
        "Jupe plissée mi-longue, taille élastique. Tombe bien et ne se froisse pas.",
        50,
        {("s",): 3, ("m",): 5, ("l",): 2},
        axes=("size_clothes",),
        hashtags=["jupe", "plisse"],
        prep="made_to_order",
        exchange=True,
    ),
    # ----- Mode Sfax: the jean jacket (a store that asks to be paid first, flagged) -----
    DemoProduct(
        "veste",
        "mode_owner",
        "Veste en jean, coupe large",
        "110.000",
        "fashion",
        "jacket",
        "Jean épais, coupe large qui se porte ouverte. Elle taille une taille en dessous : "
        "prenez une taille au-dessus de la vôtre.",
        26,
        {("s",): 2, ("m",): 4, ("l",): 3, ("xl",): 1},
        axes=("size_clothes",),
        hashtags=["veste", "jean", "sfax"],
        facts=[
            ("material", "Matière", "jean 12 oz"),
            ("fit", "Coupe", "large"),
            (None, "Conseil", "une taille au-dessus"),
        ],
    ),
    DemoProduct(
        "jean",
        "mode_owner",
        "Jean droit brut",
        "95.000",
        "fashion",
        "trousers",
        "Jean droit en denim brut, taille haute. Il se patine avec le temps.",
        70,
        {("s",): 1, ("m",): 3, ("l",): 3, ("xl",): 2},
        axes=("size_clothes",),
        hashtags=["jean", "sfax"],
        facts=[("material", "Matière", "denim brut 13 oz")],
    ),
    # ----- Promo Nabeul: home, one product sold out (a reader waits for it) -----
    DemoProduct(
        "panier",
        "promo_owner",
        "Panier en osier, petit modèle",
        "35.000",
        "home",
        "decor",
        "Petit panier en osier tressé à la main, anse en cuir. Les 12 pièces de la série sont "
        "parties ; la prochaine série arrive dans deux semaines.",
        150,
        {(): 0},
        hashtags=["osier", "maison", "faitmain"],
        facts=[
            ("material", "Matière", "osier tressé"),
            ("dimensions", "Dimensions", "26 × 20 cm"),
            (None, "Série", "12 pièces"),
        ],
    ),
    DemoProduct(
        "plateau",
        "promo_owner",
        "Plateau de service en olivier",
        "42.000",
        "home",
        "decor",
        "Plateau en bois d'olivier, poli et huilé. Chaque veinure est différente.",
        40,
        {(): 6},
        hashtags=["olivier", "bois", "maison"],
        facts=[("material", "Matière", "olivier"), ("dimensions", "Dimensions", "40 × 28 cm")],
        parcel="medium",
    ),
    # ----- Dar Rayhana: a cosmetics store (a moderator checks it before it goes online) -----
    DemoProduct(
        "parfum",
        "darrayhana_owner",
        "Eau de parfum Jasmin",
        "59.000",
        "beauty",
        "perfume",
        "Jasmin de Nabeul et fleur d'oranger, sur un fond de musc. Tient six à huit heures. "
        "Flacon en verre, bouchon en bois.",
        4,
        {("50 ml",): 8, ("100 ml",): 5},
        hashtags=["parfum", "jasmin", "nabeul"],
        facts=[
            (None, "Notes", "jasmin, fleur d'oranger, musc"),
            ("expiry", "Date d'expiration", "2028-06-30"),
            ("origin", "Origine", "fait en Tunisie"),
        ],
        free_option=("Contenance", ["50 ml", "100 ml"]),
    ),
    DemoProduct(
        "creme",
        "darrayhana_owner",
        "Crème visage à la figue de barbarie",
        "34.000",
        "beauty",
        "skincare",
        "Crème de jour à l'huile de pépins de figue de barbarie pressée à froid. Texture "
        "légère, sans parfum ajouté.",
        30,
        {(): 14},
        hashtags=["soin", "figue"],
        facts=[
            ("weight_volume", "Contenance", "50 ml"),
            ("expiry", "Date d'expiration", "2028-03-31"),
            ("origin", "Origine", "fait en Tunisie"),
        ],
    ),
    DemoProduct(
        "huile",
        "darrayhana_owner",
        "Huile de soin au jasmin",
        "28.000",
        "beauty",
        "skincare",
        "Huile sèche pour le corps et les cheveux, parfumée au jasmin.",
        1,
        {(): 10},
        hashtags=["soin", "jasmin"],
        facts=[("weight_volume", "Contenance", "100 ml"), ("origin", "Origine", "fait en Tunisie")],
        status="review",
    ),
    # ----- Atelier Bois Sousse: furniture (bulky parcel, not delivered to the far South) -----
    DemoProduct(
        "table",
        "boissousse_owner",
        "Table basse en hêtre, plateau rond",
        "240.000",
        "home",
        "table",
        "Plateau rond en hêtre massif, trois pieds tournés. Finition à l'huile, sans vernis. "
        "Livrée montée ; le colis est volumineux, d'où les frais.",
        8,
        {("natural",): 3, ("oak",): 1},
        axes=("finish",),
        hashtags=["bois", "maison", "faitmain"],
        facts=[
            ("material", "Matière", "hêtre massif"),
            ("dimensions", "Dimensions", "Ø 80 × 40 cm"),
            ("weight", "Poids", "14 kg"),
            ("assembly", "Montage", "livrée montée"),
        ],
        parcel="large",
        excluded=["tozeur", "kebili", "tataouine", "medenine"],
    ),
    DemoProduct(
        "etagere",
        "boissousse_owner",
        "Étagère murale en chêne",
        "85.000",
        "home",
        "decor",
        "Étagère murale en chêne massif, avec ses fixations. Charge maximale : 15 kg.",
        90,
        {("compact",): 4, ("standard",): 2},
        axes=("format",),
        hashtags=["bois", "maison"],
        facts=[("material", "Matière", "chêne massif"), ("dimensions", "Dimensions", "60 × 20 cm")],
        parcel="medium",
    ),
    # ----- Tech Monastir: a reconditioned phone (12 months of shop warranty) -----
    DemoProduct(
        "samsung",
        "techmonastir_owner",
        "Samsung Galaxy A54, 128 Go",
        "890.000",
        "electronics",
        "phone",
        "Reconditionné par nos soins : écran sans rayure, batterie à 92 %. Testé avant l'envoi. "
        "Vendu avec sa boîte, son chargeur et 12 mois de garantie de la boutique.",
        9,
        {("black", "128"): 3, ("white", "128"): 1, ("black", "256"): 0},
        axes=("colour", "storage"),
        hashtags=["telephone", "samsung", "reconditionne"],
        facts=[
            ("brand", "Marque", "Samsung"),
            ("model", "Modèle", "Galaxy A54"),
            ("ram", "Mémoire vive", "8 Go"),
            ("battery", "État de la batterie", "92 %"),
        ],
        condition="refurbished",
        warranty=(12, "store"),
    ),
    DemoProduct(
        "ecouteurs",
        "techmonastir_owner",
        "Écouteurs sans fil, boîtier de charge",
        "59.000",
        "electronics",
        "earphones",
        "Bluetooth 5.3, 6 heures d'écoute et 24 heures avec le boîtier. Garantie boutique de "
        "6 mois : en cas de panne, échange à nos frais.",
        45,
        {(): 12},
        hashtags=["ecouteurs", "audio"],
        facts=[("brand", "Marque", "Nova Audio"), ("model", "Modèle", "NA-5")],
        warranty=(6, "store"),
    ),
    DemoProduct(
        "montre",
        "techmonastir_owner",
        "Montre connectée, bracelet silicone",
        "89.000",
        "electronics",
        "accessory",
        "Écran 1,8 pouce, 7 jours d'autonomie, étanche à la pluie. Compatible Android et iPhone. "
        "Reconditionnée et testée.",
        80,
        {(): 5},
        hashtags=["montre", "reconditionne"],
        facts=[("brand", "Marque", "Nova Fit"), ("model", "Modèle", "NF-2")],
        condition="refurbished",
        warranty=(6, "store"),
    ),
    # ----- two more linen dresses under 80 DT: what Amira's saved search "robe lin" finds new
    # (build map 8c, app/demo/saved_alerts.py) -----
    DemoProduct(
        "robe_rayee",
        "chic_owner",
        "Robe lin rayée, manches courtes",
        "75.000",
        "fashion",
        "dress",
        "Robe d'été en lin rayé, manches courtes, taille élastique. Légère, elle se lave à 30° "
        "et ne demande presque pas de repassage.",
        30,
        {("s",): 2, ("m",): 3, ("l",): 2},
        axes=("size_clothes",),
        hashtags=["lin", "robe", "ete"],
        facts=[("material", "Matière", "lin et coton"), ("care", "Entretien", "lavable à 30°")],
        exchange=True,
    ),
    DemoProduct(
        "robe_ete",
        "mode_owner",
        "Robe d'été en lin, ceinturée",
        "68.000",
        "fashion",
        "dress",
        "Robe mi-longue en lin naturel, ceinture à nouer. Elle taille normalement.",
        52,
        {("m",): 4, ("l",): 3, ("xl",): 1},
        axes=("size_clothes",),
        hashtags=["lin", "robe", "ete", "sfax"],
        facts=[("material", "Matière", "100 % lin")],
    ),
    # Safa Créations, a store born on TrustLinkTN: the same Marché as the others
    DemoProduct(
        "pochette",
        "safa_owner",
        "Pochette brodée main, motif jasmin",
        "45.000",
        "fashion",
        "bag",
        "Pochette en coton épais brodée à la main, fermeture éclair, doublure intérieure. "
        "Chaque pièce est unique : la couleur du fil peut varier un peu.",
        30,
        {("rouge",): 4, ("bleu nuit",): 2},
        hashtags=["broderie", "faitmain", "sfax"],
        facts=[
            ("material", "Matière", "coton, fil de soie"),
            ("care", "Entretien", "lavage à la main"),
        ],
        free_option=("Couleur", ["rouge", "bleu nuit"]),
        prep="h48",
    ),
    DemoProduct(
        "cabas",
        "safa_owner",
        "Cabas brodé, anses en cuir",
        "95.000",
        "fashion",
        "bag",
        "Grand cabas en toile brodée à la main, anses en cuir cousues. Assez grand pour un "
        "ordinateur de 14 pouces.",
        60,
        {("naturel",): 3},
        hashtags=["broderie", "cabas", "faitmain"],
        facts=[
            ("material", "Matière", "toile de coton, cuir"),
            ("care", "Entretien", "lavage à la main"),
        ],
        free_option=("Couleur", ["naturel"]),
        prep="h48",
    ),
]

# (product key, who, kind, text, hours ago, store answer (text, hours ago) or None, "useful" from)
DEMO_TALK = [
    (
        "robe",
        "amira",
        "question",
        "Elle taille normalement ? Je fais du M d'habitude.",
        30,
        ("Oui, prenez votre taille habituelle : le M tombe droit sur les hanches.", 28),
        "salma ines",
    ),
    (
        "robe",
        "salma",
        "comment",
        "Reçue hier, le lin est vraiment de bonne qualité.",
        12,
        None,
        "amira",
    ),
    ("robe", "karim", "question", "Vous livrez à Gabès ? Et en combien de jours ?", 5, None, ""),
    (
        "veste",
        "youssef",
        "question",
        "Je peux payer à la livraison pour cette veste ?",
        20,
        (
            "Pour cette veste, paiement d'avance par virement obligatoire, ensuite on expédie "
            "sous 48 heures.",
            19,
        ),
        "",
    ),
    (
        "samsung",
        "ines",
        "question",
        "La batterie tient combien de temps en usage normal ?",
        6,
        ("Batterie testée à 92 % : environ une journée et demie en usage normal.", 5),
        "karim",
    ),
    (
        "table",
        "mehdi",
        "comment",
        "Le hêtre est très beau, le plateau est bien fini.",
        40,
        None,
        "",
    ),
]

# (community slug, who, product key, card, text, hours ago): shared products. A store posts its own
# as the store (one a day per community). All older than the newest demo post (3 hours).
DEMO_SHARES = [
    (
        "fashion",
        "amira",
        "robe",
        "big",
        "Je l'ai prise pour l'été : la coupe est droite et le lin ne colle pas.",
        5,
    ),
    ("fashion", "chic", "sac", "mini", "Le sac camel est en promotion jusqu'à dimanche.", 9),
    (
        "electronics",
        "karim",
        "samsung",
        "big",
        "Quelqu'un a déjà acheté du reconditionné ici ? Je me demande pour la batterie.",
        12,
    ),
]


async def _open_store(seeder, row) -> None:
    """A verified store, open, with its details and its delivery (what the set-up leaves)."""
    url, key, name, tagline, kind, cats, tags, tint, ships, policy, plan, supplements, days = row
    owner = seeder.users[key]
    profile = await seeder.verified_store(owner, url, days_ago=days)
    opened = datetime.now(UTC) - timedelta(days=days - 2)
    shop = SHOPS.get(url)
    seeder.s.add(
        StoreDetails(
            profile_id=profile.id,
            owner_user_id=owner.id,
            name=name,
            tagline=tagline,
            store_type_code=kind,
            category_codes=cats,
            hashtags=tags,
            tint_code=tint,
            return_policy_code=policy,
            status="open",
            first_product_skipped_at=opened,
            opened_at=opened,
            slug=slug_for(name),
            has_shop=shop is not None,
            shop_address=shop[0] if shop else None,
            shop_governorate_code=shop[1] if shop else None,
            shop_hours=shop[2] if shop else None,
        )
    )
    seeder.s.add(
        StoreDelivery(
            profile_id=profile.id,
            ships_from_code=ships,
            mode_codes=["carrier", "pickup"] if shop else ["carrier"],
            parcel_supplements=supplements,
            **plan,
        )
    )
    await seeder.s.flush()


async def _product(seeder, spec: DemoProduct, profiles: dict[str, uuid.UUID]) -> Product:
    s = seeder.s
    now = datetime.now(UTC)
    owner = seeder.users[spec.store]
    published = spec.status == "published"
    sensitive_ok = spec.category == "beauty" and published
    free = (
        {"name": spec.free_option[0], "values": spec.free_option[1]} if spec.free_option else None
    )
    at = now - timedelta(hours=spec.hours_ago)
    product = Product(
        profile_id=profiles[spec.store],
        owner_user_id=owner.id,
        category_code=spec.category,
        type_code=spec.type_code,
        name=spec.name,
        description=spec.description,
        price=Decimal(spec.price),
        promo_price=Decimal(spec.promo[0]) if spec.promo else None,
        promo_ends_at=now + timedelta(days=spec.promo[1]) if spec.promo else None,
        condition_code=spec.condition,
        warranty_months=spec.warranty[0] if spec.warranty else None,
        warranty_by=spec.warranty[1] if spec.warranty else None,
        parcel_size_code=spec.parcel,
        preparation_code=spec.prep,
        free_delivery=spec.free_delivery,
        exchange=spec.exchange,
        option_axes=list(spec.axes),
        free_option=free,
        facts=[{"field": f, "label": lab, "value": v} for f, lab, v in spec.facts],
        hashtags=spec.hashtags,
        excluded_governorates=spec.excluded,
        status=spec.status,
        published_at=at if published else None,
        completeness=100,
        created_at=at - timedelta(hours=1),
        reviewed_by=seeder.users["moderator"].id if sensitive_ok else None,
        reviewed_at=at - timedelta(minutes=30) if sensitive_ok else None,
        review_note="Vérifié : produit conforme, photos et mentions lisibles."
        if sensitive_ok
        else None,
    )
    s.add(product)
    await s.flush()
    for values, count in spec.stock.items():
        options = dict(zip(spec.axes, values, strict=False)) if spec.axes else {}
        if spec.free_option:
            options = {"free": values[0]}
        s.add(ProductVariant(product_id=product.id, options=options, stock=count))
    events = [("added", at - timedelta(hours=1), {})]
    if sensitive_ok:
        events.append(("approved", at - timedelta(minutes=30), {}))
    if published:
        events.append(("published", at, {}))
    if spec.drop:
        # the price changed after the product came online (its first price is the "old" one)
        old, new, days = spec.drop
        changed = max(at + (now - at) / 2, now - timedelta(days=days))
        events.append(("price_changed", changed, {"old": old, "new": new}))
    if spec.promo:
        events.append(("promo_started", now - timedelta(days=1), {"price": spec.promo[0]}))
    if all(count == 0 for count in spec.stock.values()):
        events.append(("sold_out", now - timedelta(days=3), {}))
    for kind, when, data in events:
        s.add(ProductEvent(product_id=product.id, kind=kind, data=data, created_at=when))
    await s.flush()
    await _photo(seeder, product, spec)
    return product


# persona -> its store's cover (app/demo/photos/cover_*.jpg): a store born here gets one too
COVERS = {
    "chic_owner": "cover_chic",
    "mode_owner": "cover_mode",
    "promo_owner": "cover_promo",
    "darrayhana_owner": "cover_rayhana",
    "boissousse_owner": "cover_bois",
    "techmonastir_owner": "cover_tech",
    "safa_owner": "cover_safa",
}


async def _covers(seeder, profiles: dict[str, uuid.UUID]) -> None:
    """Each open store's cover picture, uploaded by its owner (as the store settings do)."""
    s = seeder.s
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    for key, cover in COVERS.items():
        data = art.real_photo(cover)
        details = await s.scalar(
            select(StoreDetails).where(StoreDetails.profile_id == profiles.get(key))
        )
        if data is None or details is None:
            continue
        details.cover_media_id = await seeder.community_photo(media, seeder.users[key], data)
    await s.flush()


async def _photo(seeder, product: Product, spec: DemoProduct) -> None:
    """The product's real photo (app/demo/photos/<key>.jpg, open licences: credits.json),
    uploaded and attached the way a store does it, and indexed as that store's photo (each
    store has its own pictures: a photo shown by two stores is a fact the index records)."""
    data = art.real_photo(spec.key)
    if data is None:
        return
    s = seeder.s
    owner = seeder.users[spec.store]
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    row = await s.get(Media, await seeder.community_photo(media, owner, data))
    row.product_id = product.id
    row.position = 0
    await media.index_store_photos([row], await s.get(Profile, product.profile_id), owner)
    await s.flush()


SAFA_NAME = "Safa Créations"
SAFA_INSTAGRAM = "https://www.instagram.com/safa.creations.demo/"  # its page elsewhere, linked


async def _open_native_store(seeder) -> str:
    """A store born on TrustLinkTN (verified by its owner's confirmed e-mail: "Vérifiée sur
    TrustLinkTN"), open like the others: the same Marché, the same tools (decided 2026-10-16:
    one rule for both kinds of store). Returns its page url."""
    owner = seeder.users["safa_owner"]
    born = await NativeStoreService(seeder.s, seeder.crypto).create(owner, SAFA_NAME)
    opened = datetime.now(UTC) - timedelta(days=40)
    details = born.details
    details.tagline = "Pochettes et sacs brodés à la main à Sfax, pièces uniques."
    details.store_type_code = "make"
    details.category_codes = ["fashion"]
    details.hashtags = ["broderie", "faitmain", "sfax"]
    details.tint_code = "prune"
    details.return_policy_code = "exchange_7d"
    details.status = "open"
    details.first_product_skipped_at = opened
    details.opened_at = opened
    seeder.s.add(
        StoreDelivery(
            profile_id=born.profile.id,
            ships_from_code="sfax",
            mode_codes=["carrier"],
            parcel_supplements={},
            fee_plan_code="flat",
            flat_fee=Decimal("7.000"),
            default_delay_days=2,
        )
    )
    # verified at birth, 45 days ago (its e-mail), then it linked its Instagram with a code like
    # any store: the page leads to this store (Vérifier, its page's confirmed accounts)
    await seeder.s.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == born.profile.id)
        .values(started_at=datetime.now(UTC) - timedelta(days=45))
    )
    await seeder.verified_store(owner, SAFA_INSTAGRAM, days_ago=20)
    await seeder.s.flush()
    return born.profile.url


async def build_market(seeder, existing_stores: dict[str, str]) -> None:
    """Writes the demo Marché (see the module docstring). Runs after the communities and the
    stores' set-up (scene_community, scene_store_setup): it needs their open stores and category
    communities. `existing_stores`: persona key -> page url of the demo stores that already sell."""
    s = seeder.s
    now = datetime.now(UTC)
    for row in MARKET_STORES:
        await _open_store(seeder, row)
    store_url = {
        **existing_stores,
        **{row[1]: row[0] for row in MARKET_STORES},
        "safa_owner": await _open_native_store(seeder),
    }
    profiles = {key: (await seeder.profile(url)).id for key, url in store_url.items()}
    await _covers(seeder, profiles)

    products: dict[str, Product] = {}
    for spec in DEMO_PRODUCTS:
        products[spec.key] = await _product(seeder, spec, profiles)

    for slug, category in COMMUNITY_CATEGORIES.items():
        await s.execute(
            update(Community).where(Community.slug == slug).values(product_category_code=category)
        )

    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    comments = ProductCommentService(s, None, media)  # no Redis: no posting limits while seeding
    flagged = 0
    made: list[ProductComment] = []
    for key, who, kind, text, hours, answer, useful in DEMO_TALK:
        product = products[key]
        asked = await comments.create(seeder.who(who), product.id, text, kind=kind)
        asked.created_at = now - timedelta(hours=hours)
        made.append(asked)
        if answer is not None:
            reply = await comments.create(
                seeder.users[next(k for k in profiles if profiles[k] == product.profile_id)],
                product.id,
                answer[0],
                parent_id=asked.id,
            )
            reply.created_at = now - timedelta(hours=answer[1])
            flagged += int(bool(reply.flags.get("pay_first")))
        for name in useful.split():
            await comments.upvote(seeder.who(name), asked.id, True)
    await s.flush()

    # A reader waits for the sold-out basket; saves (their own lists, nothing public).
    await AlertService(s).put(seeder.who("karim"), products["panier"].id, None)
    for who, key in (("amira", "robe"), ("salma", "sac"), ("karim", "samsung"), ("ines", "creme")):
        s.add(
            Reaction(
                user_id=seeder.who(who).id,
                target_type="product",
                target_id=products[key].id,
                kind="save",
            )
        )

    posts = PostService(s, None, media)
    shared: dict[str, uuid.UUID] = {}
    weights = await load_weights(s)
    for slug, who, key, card, text, hours in DEMO_SHARES:
        post = await posts.create(
            seeder.who(who),
            PostInput(
                community=slug,
                kind="shared_product",
                title="",
                body=text,
                product_id=products[key].id,
                product_card=card,
            ),
        )
        post.created_at = post.last_activity_at = now - timedelta(hours=hours)
        rescore_post(post, weights)  # the hot score depends on the age
        shared[key] = post.id
    await s.flush()

    orders = await build_market_orders(seeder, products)
    await build_conversations(seeder, products, orders)  # section 7b: Messages, on the orders

    in_review = [spec.name for spec in DEMO_PRODUCTS if spec.status == "review"]
    seeder.report.append(
        f"Marché: {len(products)} products in {len(MARKET_STORES) + 3} open stores "
        f"(one sold out with a waiting list, one on promotion, one with a price drop, "
        f"{len(in_review)} in review for a moderator), {len(DEMO_TALK)} threads "
        f"({flagged} store answer flagged: asks to be paid first), {len(shared)} products shared "
        "in the category communities"
    )
    seeder.cheat += [
        ("Step 20: the Marché (feed, filters, Arrivés récemment)", "GET /api/v1/market/products"),
        ("Step 20: product with a store answer + a question without one", str(products["robe"].id)),
        (
            "Step 20: product whose store asks to be paid first (flagged answer)",
            str(products["veste"].id),
        ),
        ("Step 20: sold-out product with a waiting list (karim)", str(products["panier"].id)),
        ("Step 20: reconditioned phone (12 months of warranty)", str(products["samsung"].id)),
        ("Step 20: sensitive product waiting for a moderator", str(products["huile"].id)),
        ("Step 20: a product shared in Fashion (big card)", str(shared["robe"])),
    ]
