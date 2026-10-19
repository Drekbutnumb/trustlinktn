from collections.abc import Callable
from dataclasses import dataclass, field

from app.demo import art

DATA_TABLES = [
    "refusal_counts",
    "lookalike_checks",
    "product_comments",
    "product_alerts",
    "product_events",
    "product_variants",
    "products",
    "assistant_messages",
    "ai_feedback",
    "ai_predictions",
    "ai_models",
    "ai_cache",
    "watcher_alerts",
    "content_reports",
    "post_views",
    "reactions",
    "media",
    "comments",
    "posts",
    "store_follows",
    "community_follows",
    "communities",
    "carrier_representatives",
    "trust_cards",
    "store_ratings",
    "order_events",
    "orders",
    "notifications",
    "images",
    "trust_score_history",
    "trust_scores",
    "appeals",
    "credibility_events",
    "reporter_credibility",
    "user_sanctions",
    "snapshots",
    "ownership_periods",
    "ownership_challenges",
    "claim_resolutions",
    "lookups",
    "audit_log",
    "redactions",
    "outbox",
    "evidence",
    "claim_entries",
    "claims",
    "sessions",
    "devices",
    "otp_challenges",
    "users",
    "profile_handle_history",
    "profiles",
    "identifier_periods",
    "cluster_actions",
    "identifier_edges",
    "identifier_links",
    "identifiers",
    "clusters",
]

ACCOUNT_AGE_DAYS = {"moderator": 200, "admin": 200, "store": 300, "buyer": 150, "carrier_rep": 90}
CHIC = "https://www.instagram.com/chic.store.demo/"
BESTDEALS_OLD = "https://www.tiktok.com/@bestdeals.demo"
BESTDEALS = "https://www.tiktok.com/@bestdeals.tn.demo"
MODE = "https://www.facebook.com/mode.sfax.demo"
ELECTRO = "https://www.facebook.com/electro.bizerte.demo"
NEWSHOP = "https://www.instagram.com/nouveau.shop.demo/"
PROMO = "https://www.facebook.com/promo.nabeul.demo"
ATELIER = "https://www.instagram.com/atelier.lin.demo/"
JASMIN = "https://www.facebook.com/jasmin.deco.demo"
MONTRES = "https://www.instagram.com/montres.sousse.demo/"
PRODUCTS = ["SAC CUIR", "NIKE AIR 42", "ROBE ETE", "MONTRE", "PARFUM", "CASQUE"]
CHIC_ORIGINALS = ["sac", "jupe", "robe", "chemise", "robe_rayee", "cover_chic"]
STOLEN = [0, 2, 3, 4]
REPOSTED = 1


def chic_original(i: int) -> bytes:
    data = art.real_photo(CHIC_ORIGINALS[i])
    assert data is not None, CHIC_ORIGINALS[i]
    return data


STORE_AGE_DAYS = {
    "https://www.facebook.com/dar.rayhana.demo": 80,
    "https://www.instagram.com/atelier.bois.sousse.demo/": 120,
    "https://www.facebook.com/tech.monastir.demo": 160,
    CHIC: 420,
    BESTDEALS_OLD: 200,
    BESTDEALS: 35,
    MODE: 260,
    ELECTRO: 90,
    NEWSHOP: 6,
    PROMO: 30,
    MONTRES: 45,
}
TEACH_EXAMPLES = [
    ("Khallast avance 40dt 3al D17 w ba3d blokani, ma jani chay", "paid_not_received"),
    ("Précommande men el live, 3 jem3at w el colis ma wsolch", "preorder_not_delivered"),
    ("طلبت صاك جلد، جاني صاك بلاستيك موش كيف التصويرة", "different_product"),
    ("Commandit taille M, jatni XL w couleur okhra", "wrong_variant"),
    ("El page 7attet tsawer mte3 boutique okhra, el produit mouch mte3hom", "fake_listing"),
]


DEMO_CARRIER = "colisexpress"


WHO = {
    "amira": "buyer_amira",
    "youssef": "buyer_youssef",
    "salma": "buyer_salma",
    "karim": "buyer_karim",
    "ines": "buyer_ines",
    "mehdi": "buyer_mehdi",
    "problem": "buyer_problem",
    "chic": "chic_owner",
    "mode": "mode_owner",
    "newshop": "newshop_owner",
    "promo": "promo_owner",
    "rep": "colisexpress_rep",
}
STORE_OF = {"chic": CHIC, "mode": MODE, "promo": PROMO}

COMMUNITIES = [
    (
        "fashion",
        "Mode",
        "shirt",
        "shopping",
        "Vêtements, chaussures, sacs : tailles, qualité, bons plans. "
        "On parle de faits, pas de personnes.",
    ),
    (
        "electronics",
        "Électronique",
        "smartphone",
        "shopping",
        "Téléphones, écouteurs, chargeurs : compatibilité, garantie, original ou copie.",
    ),
    (
        "beauty",
        "Beauté",
        "sparkles",
        "shopping",
        "Parfums, maquillage, soins : authenticité, dates de péremption, avis.",
    ),
    (
        "tiktok-shops",
        "Boutiques TikTok",
        "video",
        "platforms",
        "Lives, précommandes et boutiques TikTok : vos expériences et vos questions.",
    ),
    (
        "delivery",
        "Livraison",
        "truck",
        "delivery",
        "Livraison, contre-remboursement (COD), retours : entre acheteurs, boutiques "
        "et sociétés de livraison.",
    ),
    (
        "ask-before-you-buy",
        "Avant d'acheter",
        "help-circle",
        "help",
        "Une boutique, une offre, un doute ? Demandez avant de payer. "
        "Un problème avec des preuves ? Déposez une réclamation.",
    ),
]
COMMUNITY_FOLLOWS = {
    "amira": "fashion beauty tiktok-shops ask-before-you-buy",
    "youssef": "electronics tiktok-shops ask-before-you-buy",
    "salma": "beauty fashion tiktok-shops ask-before-you-buy",
    "karim": "electronics delivery fashion ask-before-you-buy",
    "ines": "fashion beauty ask-before-you-buy",
    "mehdi": "electronics delivery ask-before-you-buy",
    "problem": "delivery",
    "chic": "fashion beauty delivery",
    "mode": "fashion delivery",
    "newshop": "fashion tiktok-shops",
    "promo": "fashion",
    "rep": "delivery",
}
STORE_FOLLOWS = {"chic": "amira ines karim salma mehdi", "mode": "salma"}


@dataclass
class Talk:
    who: str
    body: str
    replies: list["Talk"] = field(default_factory=list)
    key: str = ""
    as_store: bool = False
    up: str = ""
    helpful: str = ""


def talk(who: str, body: str, *replies: Talk, **kw) -> Talk:
    return Talk(who, body, list(replies), **kw)


@dataclass
class DemoPost:
    key: str
    community: str
    who: str
    kind: str
    title: str
    body: str
    hours_ago: float
    comments: list[Talk] = field(default_factory=list)
    price: str | None = None
    photos: list[tuple[int, str] | str] = field(default_factory=list)
    reposted: bool = False
    up: str = ""
    saves: str = ""
    shares: str = ""
    accepted: str = ""


@dataclass
class MoreDispute:
    who: str
    url: str
    handle: str
    type_code: str
    title: str
    text: str
    chat: list[tuple[str, str]]
    files: list[tuple[str, Callable[[], bytes]]]
    amount: str | None
    days_ago: int
    time: str = "21:14"
    verify: bool = False


MORE_DISPUTES = [
    MoreDispute(
        "salma",
        "https://www.instagram.com/zina.beauty.demo/",
        "zina.beauty.demo",
        "paid_not_received",
        "Payé 120 DT par D17, colis jamais envoyé",
        "Khallast 120 DT bel D17 9bal el envoi kif ma tlabou, el reçu b esmi Salma. Livraison "
        "lel 7 rue Ibn Khaldoun, Ariana. 3addew 10 ayyem, ma jani chay w ma ya9raw ch el "
        "messages. Le reçu D17 et la conversation sont joints.",
        [
            ("me", "5allast 120 DT 3al D17, wa9tech yousel el colis?"),
            ("them", "merci, nab3athouh ghodwa inchallah"),
            ("me", "3addew 10 ayyem w ma jani chay"),
        ],
        [("payment_receipt", lambda: art.receipt_photo("Paiement D17", "120.000 DT", "D17-55120"))],
        "120.000",
        15,
        verify=True,
    ),
    MoreDispute(
        "salma",
        "https://www.facebook.com/bled.shoes.demo",
        "bled.shoes.demo",
        "wrong_variant",
        "Pointure 44 commandée, reçu du 42",
        "Commandit sabbat pointure 44, mektouba fel commande. Jani 42. 9oltelhom, 9alouli "
        "« ab3athhom bel frais mte3ek ». Je demande l'échange sans frais.",
        [
            ("me", "Salam, el sabbat noir pointure 44 dispo?"),
            ("them", "ey dispo 44, 95 DT"),
            ("me", "jani 42 mouch 44"),
        ],
        [("item_photo", lambda: art.item_photo(42, "POINTURE 42"))],
        "95.000",
        9,
    ),
    MoreDispute(
        "ines",
        "https://www.tiktok.com/@lives.fashion.demo",
        "lives.fashion.demo",
        "preorder_not_delivered",
        "Précommande en live, rien après 3 semaines",
        "Précommande pendant un live TikTok : robe à 65 DT, livraison « sous 10 jours ». "
        "Trois semaines après, on me répond « bientôt » à chaque message.",
        [
            ("them", "précommande ok, livraison sous 10 jours"),
            ("me", "ça fait 3 semaines, vous avez une date ?"),
            ("them", "bientôt inchallah"),
        ],
        [],
        "65.000",
        22,
        verify=True,
    ),
    MoreDispute(
        "youssef",
        "https://www.facebook.com/phone.zone.demo",
        "phone.zone.demo",
        "different_product",
        "Écouteurs annoncés « originaux », reçus sans boîte ni numéro de série",
        "L'annonce disait « originaux, boîte scellée » à 89 DT. Reçus dans un sachet, sans "
        "boîte ni numéro de série, le son coupe au bout de 20 minutes.",
        [
            ("me", "originaux b el boîte?"),
            ("them", "ey originaux boîte scellée"),
            ("me", "jewni fi sachet bla boîte"),
        ],
        [
            ("listing_screenshot", lambda: art.item_photo(43, "ORIGINAUX 89 DT")),
            ("item_photo", lambda: art.item_photo(44, "SACHET SANS BOITE")),
        ],
        "89.000",
        12,
    ),
    MoreDispute(
        "amira",
        "https://www.instagram.com/kids.corner.demo/",
        "kids.corner.demo",
        "wrong_variant",
        "Ensemble enfant 4 ans commandé, reçu en 2 ans",
        "Ensemble pour ma fille de 4 ans, taille écrite dans la commande. Reçu une taille "
        "2 ans, la boutique propose un avoir mais pas l'échange.",
        [
            ("me", "ensemble rose taille 4 ans svp"),
            ("them", "ok 48 DT livraison comprise"),
            ("me", "l'étiquette dit 2 ans"),
        ],
        [("item_photo", lambda: art.item_photo(45, "TAILLE 2 ANS"))],
        "48.000",
        5,
    ),
    MoreDispute(
        "mehdi",
        "https://www.instagram.com/deco.ariana.demo/",
        "deco.ariana.demo",
        "different_product",
        "Lampe « en rotin » reçue en plastique",
        "La photo montrait une lampe en rotin tressé à 75 DT. Celle reçue est en plastique "
        "imitation, plus petite. Photos de l'annonce et du colis jointes.",
        [
            ("me", "el lampe en rotin naturel?"),
            ("them", "ey rotin 100 %"),
            ("me", "jatni plastique"),
        ],
        [
            ("listing_screenshot", lambda: art.item_photo(46, "ROTIN 75 DT")),
            ("item_photo", lambda: art.item_photo(47, "PLASTIQUE")),
        ],
        "75.000",
        18,
    ),
]
