"""Demo world for the jury: realistic Tunisian cases, every feature in a known state.

    uv run python -m app.demo.seed --yes-wipe [--admin-phone "22 123 456"]
        [--moderator-phone "20 111 222" --moderator-phone "20 333 444"] [--guide-seen]

WIPES all data first (lookup tables and settings are kept). Everything is generated
(images, chats, numbers); nothing is fetched from the internet and no message is
sent (background jobs created while seeding are cleared at the end).
Store handles end with ".demo" so they can't be confused with real accounts.
Sign in as any demo account with its number: the OTP code appears in the backend log
(or use the dev account switcher, GET /api/v1/dev/personas).

Changing the demo later:
- a new account (moderator, store, buyer): one line in app/demo/personas.py;
- a new story: one `async def scene_...` method below, added to SCENES (order matters:
  later scenes may use what earlier ones created, kept on `self`);
- community talk: COMMUNITIES / DEMO_POSTS below (data only; scene_community posts it).
Then re-run the seed. The cheat sheet printed at the end lists the ids the demo needs.
"""

import argparse
import asyncio
import hashlib
import re
import sys
import uuid
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select, text, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.rate_limit import counter_key
from app.db import SessionLocal, engine
from app.demo import art
from app.demo.account import build_account
from app.demo.account_data import build_account_data
from app.demo.bench import build_bench
from app.demo.drawn_gaps import build_drawn_gaps
from app.demo.live_claim import FOLDER as LIVE_FOLDER
from app.demo.live_claim import LiveKit, write_live_kit
from app.demo.market import COMMUNITY_CATEGORIES, build_market
from app.demo.moderation import build_moderation
from app.demo.personas import DEMO_EMAIL_DOMAIN, DEMO_PASSWORD, PERSONAS, PHONES, nickname
from app.demo.preferences import build_preferences
from app.demo.profiles import build_profiles
from app.demo.proofs import build_proofs
from app.demo.reviews import build_reviews
from app.demo.saved import build_saved
from app.demo.saved_alerts import build_saved_alerts
from app.demo.store_analysis import build_store_analysis
from app.demo.store_board import build_store_board
from app.demo.store_market import build_store_market
from app.demo.store_page import build_store_page
from app.demo.store_settings import build_store_settings
from app.demo.store_today import build_store_today
from app.demo.tickets import build_tickets
from app.models.ai import AiModel, WatcherAlert
from app.models.claims import (
    Claim,
    ClaimEntry,
    ClaimResolution,
    ClaimType,
    Evidence,
    Redaction,
)
from app.models.commerce import Carrier, CarrierRepresentative, Order
from app.models.community import Comment, Community, Media, Post
from app.models.credibility import TrustScore
from app.models.identity import IdentifierLink, Profile
from app.models.images import Notification
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.stores import StoreDelivery, StoreDetails
from app.models.users import User
from app.redis_client import create_redis
from app.services import embeddings, maintenance, receipts
from app.services.ai import dashboard as ai_dashboard
from app.services.ai import fasttrack, training, watcher
from app.services.ai.community_ai import analyze_media
from app.services.ai.internal import CLAIM_TYPE
from app.services.appeals import AppealService
from app.services.browser import PageFetch
from app.services.business_phone import BusinessPhoneService
from app.services.claims import DAILY_CLAIMS_WINDOW, ClaimsService, daily_claims_key
from app.services.community.comments import CommentService
from app.services.community.communities import CommunityService
from app.services.community.discovery import DiscoveryService
from app.services.community.media import MediaService
from app.services.community.moderation import ContentModerationService, report_from_ai
from app.services.community.posts import PostInput, PostService
from app.services.community.ranking import load_weights, rescore_post
from app.services.community.reactions import ReactionService
from app.services.credibility import apply_claim_closed
from app.services.email import email_hmac, encrypt_email
from app.services.evidence_processing import process_evidence
from app.services.guide.service import GUIDE_START
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.image_index import ImageIndexService
from app.services.moderation import ModerationService
from app.services.native_store import slug_for
from app.services.orders import OrderService
from app.services.originals import OriginalsService
from app.services.outcomes import OutcomeService
from app.services.ownership import new_code
from app.services.passwords import hash_password
from app.services.ratings import RatingService
from app.services.redaction import RedactionService
from app.services.settings import get_setting
from app.services.store_check import StoreCheckService
from app.services.threads import ThreadService
from app.services.trust_cards import TrustCardService, card_url
from app.services.trust_score import SIDES, TrustScoreService
from app.storage import create_s3_client

DATA_TABLES = [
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

# Account age by what the persona plays (older accounts look established).
ACCOUNT_AGE_DAYS = {"moderator": 200, "admin": 200, "store": 300, "buyer": 150, "carrier_rep": 90}
CHIC = "https://www.instagram.com/chic.store.demo/"
BESTDEALS_OLD = "https://www.tiktok.com/@bestdeals.demo"
BESTDEALS = "https://www.tiktok.com/@bestdeals.tn.demo"
MODE = "https://www.facebook.com/mode.sfax.demo"
ELECTRO = "https://www.facebook.com/electro.bizerte.demo"
NEWSHOP = "https://www.instagram.com/nouveau.shop.demo/"
PROMO = "https://www.facebook.com/promo.nabeul.demo"
ATELIER = "https://www.instagram.com/atelier.lin.demo/"  # /setup: the code is not placed yet
JASMIN = "https://www.facebook.com/jasmin.deco.demo"  # /setup: verified, two steps of four
MONTRES = "https://www.instagram.com/montres.sousse.demo/"  # the fast-tracked claim (step 14)
PRODUCTS = ["SAC CUIR", "NIKE AIR 42", "ROBE ETE", "MONTRE", "PARFUM", "CASQUE"]  # order lines
# Chic Store's registered originals: its own product photos (real photos, app/demo/photos: the
# Marché shows the same) and its shop's photo. BestDeals copies four of them (STOLEN), Promo
# Nabeul reposts the skirt in a community post (REPOSTED), a buyer screenshots it (Ines's claim).
CHIC_ORIGINALS = ["sac", "jupe", "robe", "chemise", "robe_rayee", "cover_chic"]
STOLEN = [0, 2, 3, 4]  # the photos BestDeals copies from Chic
REPOSTED = 1  # the photo Promo Nabeul reposts


def chic_original(i: int) -> bytes:
    """Chic Store's registered original number i (a real photo)."""
    data = art.real_photo(CHIC_ORIGINALS[i])
    assert data is not None, CHIC_ORIGINALS[i]
    return data


# When TrustLinkTN first saw each store (the fact sheet's "first seen"): Chic is old,
# BestDeals renamed itself recently, the new shop just appeared.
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
# Examples a moderator adds on the AI dashboard ("teach", step 15) before the nightly
# retrain: Derja in Arabic script, Arabizi, French. (text, claim type)
TEACH_EXAMPLES = [
    ("Khallast avance 40dt 3al D17 w ba3d blokani, ma jani chay", "paid_not_received"),
    ("Précommande men el live, 3 jem3at w el colis ma wsolch", "preorder_not_delivered"),
    ("طلبت صاك جلد، جاني صاك بلاستيك موش كيف التصويرة", "different_product"),
    ("Commandit taille M, jatni XL w couleur okhra", "wrong_variant"),
    ("El page 7attet tsawer mte3 boutique okhra, el produit mouch mte3hom", "fake_listing"),
]


DEMO_CARRIER = "colisexpress"  # fictional: demo reports never name a real company


# ---------- community world (scene_community, demo step 12) ----------
# Short names used below -> persona keys (app/demo/personas.py).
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
STORE_OF = {"chic": CHIC, "mode": MODE, "promo": PROMO}  # store posts / answers as a store

# slug, name (the drawings' French names, F6), icon (UI icon name), category, description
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
    """A demo comment and its replies. who: a WHO name; as_store: answers as the
    author's verified store; up / helpful: who reacts (space-separated WHO names)."""

    who: str
    body: str
    replies: list["Talk"] = field(default_factory=list)
    key: str = ""  # to point at it (accepted answer, report)
    as_store: bool = False
    up: str = ""
    helpful: str = ""


def talk(who: str, body: str, *replies: Talk, **kw) -> Talk:
    return Talk(who, body, list(replies), **kw)


@dataclass
class DemoPost:
    """A demo post. store_post kind = posted as the author's store (STORE_OF).
    hours_ago spreads posts over the last days (Hot and Top then differ from Latest).
    Reactions come from accounts older than the vote minimum, each account spread over
    several authors (no vote-ring pattern for the watcher)."""

    key: str
    community: str
    who: str
    kind: str
    title: str
    body: str
    hours_ago: float
    comments: list[Talk] = field(default_factory=list)
    price: str | None = None
    # art.product_photo args, or the key of one of the store's own real photos (app/demo/photos)
    photos: list[tuple[int, str] | str] = field(default_factory=list)
    reposted: bool = False  # photos re-uploaded from another page (resized, recompressed)
    up: str = ""
    saves: str = ""
    shares: str = ""
    accepted: str = ""  # key of the accepted answer (question posts)


@dataclass
class MoreDispute:
    """One more public dispute (scene_more_disputes): an invented store, a buyer of the demo,
    her chat with the store (its handle shows the target in the evidence) and the other files
    the type asks for. verify: a moderator approves it (Vérifié), else it stays Non vérifié."""

    who: str  # buyer persona without "buyer_"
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

DEMO_POSTS = [
    DemoPost(
        "beauty_cream",
        "beauty",
        "salma",
        "discussion",
        "شكون جرّب كريمة الوجه متاع البيوتي بوكس؟",
        "نحب نعرف رايكم قبل ما نشري. البشرة متاعي حساسة وما نحبش نغلط، "
        "والكريمة تتباع في برشا صفحات بأسوام مختلفة.",
        100,
        [
            talk(
                "ines",
                "أنا جربتها شهرين، باهية للبشرة الناشفة. أما جرّبي شوية على يدك قبل.",
                talk("salma", "يعيشك، باش نعمل هكا."),
                up="salma",
            ),
            talk(
                "amira", "ثبتي في تاريخ الصلوحية كي توصلك، مرة جاتني علبة قريبة تفوت.", up="salma"
            ),
        ],
        up="ines amira",
    ),
    DemoPost(
        "electronics_charger",
        "electronics",
        "mehdi",
        "discussion",
        "Chargeur original ou copie : vous vérifiez quoi à la réception ?",
        "Le poids, l'emballage, les inscriptions... J'ai reçu un chargeur plus léger que "
        "celui du magasin. Qu'est-ce que vous vérifiez avant d'accepter le colis ?",
        90,
        [
            talk(
                "youssef",
                "Nchouf el poids w el ktiba 3al chargeur. El copie dima khfifa w el ktiba "
                "mouch wadh7a.",
                up="mehdi karim",
            ),
            talk(
                "karim",
                "W jarrbou 9bal ma tkhallsou ken el livreur yestanna. Barcha ma ya9blouch, "
                "ama tnajjem tatlob.",
                up="mehdi",
            ),
        ],
        up="youssef karim",
    ),
    DemoPost(
        "chic_shirt",
        "beauty",
        "chic",
        "store_post",
        "Chemise en lin blanc — nouvelle collection",
        "Lin lavé, manches longues retroussables, tailles S à XL. Livraison 48 h partout en "
        "Tunisie, paiement à la livraison.",
        75,
        [
            talk(
                "salma",
                "Famma taille M? W tenkmech ba3d el lavage?",
                talk(
                    "chic",
                    "Ey, M w L disponibles. El lin maghsoul 9bal el 9os, ma yenkmech: lavage "
                    "30° w barra.",
                    as_store=True,
                ),
            ),
        ],
        price="65.000",
        photos=["chemise"],  # its own product's photo (the Marché shows the same)
        up="karim youssef",
        saves="salma",
    ),
    DemoPost(
        "electronics_earbuds",
        "electronics",
        "youssef",
        "question",
        "Écouteurs sans fil à 35 DT : ça vaut le coup ?",
        "Nlawej 3la écouteurs bluetooth, lgit barcha pages ybi3ou b 35 DT. Chkoun "
        "jarrabhom? El batterie t3ich?",
        70,
        [
            talk(
                "mehdi",
                "Jarrabt kif kif: t3ich sa3tin bark w el son yet9atta3. Zid chwaya w khoudh "
                "marque ma3roufa b garantie.",
                up="karim",
                helpful="youssef",
            ),
            talk(
                "karim",
                "Talbou facture w garantie, w thabtou ken el page 3andha avis 9dom.",
                talk("youssef", "Merci, taw nlawej 3la page b garantie."),
                up="youssef",
            ),
        ],
        up="mehdi karim salma",
    ),
    DemoPost(
        "electronics_warranty",
        "electronics",
        "youssef",
        "question",
        "كيفاش نثبت ضمان التليفون كي نشري أونلاين؟",
        "شريت تليفون من صفحة وقالولي فيه ضمان عام. كيفاش نعرف إذا الضمان صحيح قبل ما نفتح العلبة؟",
        65,
        [
            talk(
                "mehdi",
                "اطلب الفاتورة وورقة الضمان فيها اسم المحل، وثبت الـ IMEI في الإعدادات.",
                up="youssef",
            ),
        ],
        up="karim mehdi",
    ),
    DemoPost(
        "mode_evening",
        "fashion",
        "mode",
        "store_post",
        "Robe longue en lin — nouvelle arrivée",
        "Robe longue en lin, tailles S à XL, 4 couleurs. Essayage possible au magasin à Sfax, "
        "échange sous 3 jours.",
        60,
        [
            talk(
                "salma",
                "Famma couleur bordeaux?",
                talk("mode", "Ey, bordeaux w noir disponibles en M w L.", as_store=True),
            ),
        ],
        price="82.000",
        photos=["robe_mode"],  # its own product's photo (the Marché shows the same)
        up="salma amira",
    ),
    DemoPost(
        "delivery_agent",
        "delivery",
        "mehdi",
        "question",
        "Livreur kteb 'client injoignable' w 7atta appel ma jani: chnowa na3mel?",
        "El colis rja3 lel boutique w fel suivi mektoub 'client injoignable', ama fel "
        "journal d'appels mte3i 7atta appel. Chnowa na3mel bech ma yet3awedch?",
        55,
        [
            talk(
                "karim",
                "Khoudh capture mte3 journal d'appels w capture mte3 el suivi, w a3mel "
                "signalement livraison 3al site. El boutique zeda tnajjem tchouf el preuves.",
                key="agent_answer",
                up="mehdi",
                helpful="mehdi problem",
            ),
            talk(
                "rep",
                "Côté société de livraison : envoyez le numéro de suivi au service client "
                "avec la capture, on vérifie l'historique des appels du livreur.",
                up="mehdi",
            ),
            talk(
                "problem",
                "Sar m3aya nafs el 7aja: 3malt signalement b les captures.",
                up="karim",
            ),
        ],
        up="karim problem ines",
        accepted="agent_answer",
    ),
    DemoPost(
        "chic_dress",
        "fashion",
        "chic",
        "store_post",
        "Robe lin rayée — tailles S à XL",
        "Lin léger, manches courtes. Guide des tailles en commentaire. Échange possible sous "
        "3 jours si la taille ne convient pas.",
        50,
        [
            talk(
                "chic",
                "Guide des tailles : S = 36, M = 38, L = 40, XL = 42 (longueur 110 cm).",
                as_store=True,
            ),
            talk(
                "ines",
                "Chrit menha el sif elli fet: el 9mach mezyen w ma tbadlech ba3d el lavage.",
                up="salma",
            ),
        ],
        price="75.000",
        photos=["robe_rayee"],  # its own product's photo (the Marché shows the same)
        up="salma ines",
        saves="amira",
    ),
    DemoPost(
        "tiktok_returns",
        "tiktok-shops",
        "mehdi",
        "discussion",
        "Retour d'un article acheté en live : ça se passe comment chez vous ?",
        "Chrit casque men live, jani fih mochkla fel son. El page 9alet retour possible "
        "ama el livraison 3liya. C'est normal ?",
        48,
        [
            talk(
                "karim",
                "Ça dépend de la page. Demande-leur d'écrire les conditions de retour dans "
                "le chat et garde la capture.",
                up="mehdi",
            ),
            talk(
                "salma",
                "Ken el mochkla men 3andhom, el livraison mte3 el retour 3lihom. 7ott el "
                "captures fel chat.",
                up="mehdi",
            ),
        ],
        up="karim youssef",
    ),
    DemoPost(
        "ask_tips",
        "ask-before-you-buy",
        "ines",
        "discussion",
        "Vos astuces pour vérifier une boutique avant de commander ?",
        "Moi je regarde l'ancienneté de la page, si elle a changé de nom, les avis avec "
        "photos, et si la boutique est vérifiée ici. Vous faites quoi d'autre ?",
        44,
        [
            talk(
                "amira",
                "N7ott el lien mte3 el page fel recherche mte3 TrustLink: tchouf ken fama "
                "réclamations w chnowa sar fihom.",
                up="ines karim",
            ),
            talk(
                "karim",
                "W dima paiement à la livraison ki tnajjem: ma nkhallas avance l page ma "
                "na3rafhech.",
                talk(
                    "youssef",
                    "Ena khallast avance mara w ndemt. Taw ma n3awedhech.",
                    talk(
                        "karim",
                        "Barcha sar m3ahom. El mouhem khallit el preuves (captures, reçu).",
                    ),
                ),
                up="ines",
            ),
        ],
        up="amira karim youssef salma",
        saves="salma",
    ),
    DemoPost(
        "beauty_perfume_q",
        "beauty",
        "ines",
        "question",
        "Parfum b 45 DT w fel magasin b 280: kifech na3ref ken original?",
        "Lgit page 3al Instagram ti3redh nafs el parfum b 45 DT. Chnowa nthabbet 9bal ma nechri?",
        40,
        [
            talk(
                "salma",
                "Talbi taswira mte3 el code batch elli ta7t el flacon w thabtih 3al site "
                "mte3 el marque. W chouf el cellophane w el ktiba 3al boîte.",
                key="perfume_answer",
                up="ines",
                helpful="ines amira",
            ),
            talk(
                "amira",
                "Ken el soum a9al mel nos, ghaleb el dhann mouch original. 9ra les avis w "
                "chouf ken el page badlet esmha.",
                up="ines",
            ),
        ],
        up="amira salma mehdi",
        accepted="perfume_answer",
    ),
    DemoPost(
        "fashion_sizes",
        "fashion",
        "amira",
        "discussion",
        "Kifech na3ref taille mte3i ki nechri men Instagram?",
        "Kol marra nechri robe men page, tji sghira wala kbira. Chnowa ta3mlou enti? "
        "Tatalbou mesures bel cm?",
        30,
        [
            talk(
                "salma",
                "Dima nitlob el mesures bel cm (poitrine, taille, longueur). Page elli ma "
                "ta3tich mesures, ma nechrich menha.",
                talk(
                    "amira",
                    "Fekra behya, merci !",
                    talk(
                        "salma",
                        "3la chnowa. W itlob video mte3 el 9at3a ken tnajjem.",
                        talk("amira", "Behi, taw na3mel hakka."),
                    ),
                ),
                up="amira ines",
                helpful="amira",
            ),
            talk(
                "ines",
                "Ena nkhayer les pages elli ta3mel échange. Chic Store 3malouli échange bla "
                "mochkla.",
                up="amira",
            ),
            talk(
                "chic",
                "Chez nous : guide des tailles en cm sur chaque article, et échange sous 3 jours.",
                as_store=True,
            ),
        ],
        up="salma ines karim newshop",
    ),
    DemoPost(
        "tiktok_preorder",
        "tiktok-shops",
        "youssef",
        "discussion",
        "Précommande fel live: 9adech testannaw 3adatan?",
        "Chrit montre men live TikTok, 9aloli précommande 10 jours. Normal? 9adech tstannaw enti?",
        26,
        [
            talk(
                "salma",
                "Ena stannit 3 jem3at w ma jatni chay. 3malt réclamation b el captures mte3 "
                "el chat.",
                talk(
                    "youssef",
                    "Ya3tik essa7a. W jawbouk?",
                    talk("salma", "Mazel, el délai mte3 el réponse ma wfech."),
                ),
                up="youssef",
            ),
            talk(
                "karim",
                "Ken men l'étranger, 7 l 15 jours normal. Talbou numéro de suivi.",
            ),
        ],
        up="salma karim amira",
    ),
    DemoPost(
        "delivery_cod",
        "delivery",
        "mode",
        "discussion",
        "COD: flous el colis tji ba3d 3 jem3at, kifech tsayrou?",
        "Les sociétés de livraison yraj3ouna el contre-remboursement ba3d 3 jem3at w "
        "akther, w marrat ne9sin colis fel relevé. Kifech tsayrou el paiements enti? "
        "Tableau? Relevé kol jem3a?",
        22,
        [
            talk(
                "chic",
                "Na3mlou tableau: kol colis livré, el montant w nhar el reversement. Ki "
                "ifout 10 jours bla flous, nab3thou réclamation b el relevé w les numéros "
                "de suivi.",
                talk(
                    "mode",
                    "Behi. W ki ma yjawbouch?",
                    talk(
                        "chic",
                        "3malna signalement livraison 3al site b el relevés. El société "
                        "jawbet w khalset fi jem3a.",
                        as_store=True,
                    ),
                ),
                as_store=True,
                up="mode karim newshop",
            ),
            talk(
                "rep",
                "Côté société de livraison : les reversements sont hebdomadaires après "
                "rapprochement des colis livrés. Envoyez votre relevé avec les numéros de "
                "suivi, ça accélère le traitement.",
                up="mode chic",
            ),
            talk(
                "newshop",
                "Ena boutique jdida, merci 3al conseils. Nesta3mel paiement à la livraison "
                "barka taw.",
                up="mode",
            ),
        ],
        up="chic rep amira karim youssef newshop promo",
        saves="chic newshop",
        shares="chic",
    ),
    DemoPost(
        "chic_bag",
        "fashion",
        "chic",
        "store_post",
        "Sac cuir camel — nouvelle collection",
        "Cuir véritable, 30 x 22 cm, fermeture éclair, bandoulière réglable. Livraison "
        "48 h partout en Tunisie, paiement à la livraison. Photos prises dans notre "
        "atelier.",
        20,
        [
            talk(
                "amira",
                "Famma lon ak7el?",
                talk("chic", "Ey, ak7el w camel disponibles.", as_store=True),
                up="ines",
            ),
            talk(
                "ines",
                "Chrit menkom sac el 3am elli fet, el jeld mazel kif ma howa. Merci!",
                up="amira salma",
            ),
        ],
        price="89.000",
        photos=["sac"],
        up="amira youssef salma karim ines mehdi",
        saves="amira salma ines",
        shares="karim ines",
    ),
    DemoPost(
        "ask_chic",
        "ask-before-you-buy",
        "amira",
        "question",
        "Chic Store (Instagram): chkoun chra menhom?",
        f"Nheb nechri sac men {CHIC} — chkoun jarrab? El livraison 9adech t5ou?",
        14,
        [
            talk(
                "ines",
                "Chrit menhom zouz marrat. Mara jatni couleur okhra, 7kit m3ahom w "
                "rajja3ouli flousi. Tnajjem tchouf zeda kifech tsakkret el réclamation fel "
                "fiche mte3hom.",
                talk(
                    "chic",
                    "Merci Ines ! Ay mochkla, ahna houni.",
                    talk("ines", "3al sa77a !"),
                    as_store=True,
                ),
                key="chic_answer",
                helpful="amira karim salma youssef",
            ),
            talk(
                "karim",
                "Ena zeda: livraison 3 jours l Sousse w conforme lel taswira.",
                up="amira",
                helpful="salma",
            ),
            talk(
                "mehdi",
                "Chouf zeda el fiche mte3 el boutique: vérifiée, 9dima, w 3andha avis m3a "
                "commandes confirmées.",
                up="youssef",
            ),
        ],
        up="youssef salma karim mehdi ines",
        saves="salma mehdi",
        accepted="chic_answer",
    ),
    DemoPost(
        "promo_nike",
        "fashion",
        "promo",
        "store_post",
        "Jupe plissée — promo -60 %",
        "Jupe plissée, toutes tailles. Stock limité, livraison gratuite partout en Tunisie. "
        "Paiement à la livraison.",
        10,
        [
            talk(
                "karim",
                "Nafs el taswira elli 3and Chic Store. 3andkom taswira okhra mte3 el jupe?",
            ),
        ],
        price="23.000",
        # Chic Store's registered photo of its skirt, re-uploaded (resized, recompressed)
        photos=[CHIC_ORIGINALS[REPOSTED]],
        reposted=True,
        up="mehdi",
    ),
    DemoPost(
        "tiktok_advance",
        "tiktok-shops",
        "karim",
        "discussion",
        "Live TikTok: nkhallas avance wala lé?",
        "Ba3dh les lives ytalbou avance 30 % 3al D17 9bal ma yab3thou. Chnowa ra2yekom?",
        8,
        [
            talk(
                "amira",
                "Ena ma nkhallas chay 9bal ma nchouf el colis. Paiement à la livraison barka.",
                talk(
                    "karim",
                    "3andek 7a9. Ama ken el page vérifiée w 9dima, tnajjem tfakker.",
                ),
                up="karim salma",
            ),
            talk(
                "newshop",
                "Ziyarou page mte3na 3al Instagram, promo -50 % 3al kol chay lyoum barka !!",
                key="spam",
            ),
            talk(
                "youssef",
                "Khallast avance mara l live w ma jani chay. Taw nthabbet el page 9bal.",
                up="karim",
            ),
        ],
        up="salma youssef",
    ),
    DemoPost(
        "ask_iphone",
        "ask-before-you-buy",
        "salma",
        "question",
        "Page TikTok ti3redh iPhone 13 b 900 DT, logique?",
        "Lgit page 3al TikTok ti3redh iPhone 13 b 900 DT w ytalbou avance 100 DT 3al D17. "
        "El soum hedha logique?",
        5,
        [
            talk(
                "youssef",
                "El soum b3id 3al marché barcha. 9bal ma tkhallsi avance, 7ott el lien mte3 "
                "el page fel recherche mte3 el site w chouf chnowa yetla3.",
                talk(
                    "mehdi",
                    "W thabbet ken el page badlet esmha: ba3dh les pages ybadlou esmhom "
                    "ba3d les réclamations.",
                    up="salma",
                ),
                up="salma",
            ),
        ],
        up="youssef mehdi",
    ),
    DemoPost(
        "ask_tayara",
        "ask-before-you-buy",
        "karim",
        "question",
        "Tayara: telephone occasion, chnowa nthabbet 9bal ma nkhalles?",
        "Nheb nechri telephone occasion men annonce 3al Tayara. IMEI, facture, test fel "
        "blasa... chnowa zeda?",
        3,
    ),
    # Everyday talk, the way people write here: Derja in Latin letters or in Arabic script,
    # French, English, often mixed. Facts and tips, never a person named or labelled.
    DemoPost(
        "fashion_soldes",
        "fashion",
        "ines",
        "discussion",
        "Soldes d'été : vous attendez ou vous commandez maintenant ?",
        "Les soldes commencent dans deux semaines. Ama el tailles el behya dima tetbaa3 "
        "9bal. Vous faites comment, vous ?",
        30,
        [
            talk(
                "amira",
                "Moi je mets les articles dans Enregistrés avec une alerte prix. Ki yahbet "
                "el prix, je reçois une notification et je décide.",
                talk("ines", "Ah behya, ma kontech na3ref elli famma alerte prix !"),
                up="ines salma",
            ),
            talk(
                "salma",
                "W ken el taille ma3doudech, ma t5alich: el ba9i dima yarja3 fel soldes.",
                up="ines",
            ),
        ],
        up="amira salma karim",
        saves="karim",
    ),
    DemoPost(
        "beauty_argan",
        "beauty",
        "amira",
        "question",
        "زيت الأرقان الطبيعي: كيفاش نعرفو الأصلي؟",
        "لقيت قارورة 50 مل بـ 25 دينار وأخرى بـ 60. شنوة الفرق؟ وشنوة نثبت فيه كي توصلني؟",
        26,
        [
            talk(
                "salma",
                "الأصلي ريحتو خفيفة وما يكونش شفاف برشا. ثبتي في الملصقة: بلاد المنشأ وتاريخ "
                "الصلوحية، والقارورة لازم تكون مسكّرة مزيان.",
                key="argan_label",
                up="amira ines",
                helpful="amira",
            ),
            talk(
                "ines",
                "وكان تنجم اطلب صورة الملصقة قبل ما تخلص، الصفحات الجدية ما يقلقوش.",
                up="amira",
            ),
        ],
        up="ines salma",
        accepted="argan_label",
    ),
    DemoPost(
        "electronics_refurb",
        "electronics",
        "karim",
        "discussion",
        "Refurbished phones: what do you check in the first 7 days?",
        "Got a reconditioned phone with a store warranty. I want a checklist for the first "
        "week, while I can still send it back.",
        48,
        [
            talk(
                "youssef",
                "Battery health in the settings, all cameras, both speakers, charging with a "
                "cable AND wireless if it has it. Batterie ta7t 85 % = nraj3ou.",
                key="refurb_list",
                up="karim mehdi",
            ),
            talk(
                "mehdi",
                "Also check the IMEI in the settings matches the box and the invoice. And keep "
                "the unboxing video, just in case.",
                talk("karim", "Good one, merci les gars."),
                up="karim",
            ),
        ],
        up="youssef mehdi ines",
        saves="mehdi",
    ),
    DemoPost(
        "delivery_depot",
        "delivery",
        "salma",
        "question",
        "Colis 9a3ed 5 ayyem fel dépôt, chnowa na3mel?",
        "El suivi y9oul « au dépôt de Sfax » men nhar el jem3a. El boutique t9oul mouch "
        "mte3ha, el livreur ma yjawebch. Chkoun 3adda b hal 7ala?",
        20,
        [
            talk(
                "mehdi",
                "Sa3at el dépôt yestanna yekmel el tournée. Ama ba3d 5 ayyem, ab3ath lel "
                "boutique numéro el suivi bel écrit, w ken ma tet7arrakch, a3mel réclamation "
                "3al société de livraison m3a capture mta3 el suivi.",
                key="depot_steps",
                up="salma karim",
                helpful="salma",
            ),
            talk(
                "rep",
                "Bonjour, côté ColisExpress : un colis qui reste plus de 72 h au dépôt doit "
                "être signalé avec son numéro de suivi, on le traite dans la journée.",
                up="salma",
            ),
        ],
        up="mehdi amira",
        accepted="depot_steps",
    ),
    DemoPost(
        "tiktok_live_notes",
        "tiktok-shops",
        "ines",
        "question",
        "Live TikTok : comment garder une trace de ce qu'on a commandé ?",
        "Pendant les lives tout va vite : « kteb fel commentaire », prix au micro... Après, "
        "difficile de prouver le prix annoncé. Vous faites comment ?",
        14,
        [
            talk(
                "youssef",
                "Capture d'écran au moment où le prix s'affiche, avec l'heure visible. Et je "
                "redemande le prix en message privé pour l'avoir par écrit.",
                key="live_capture",
                up="ines amira",
                helpful="ines",
            ),
            talk(
                "amira",
                "Moi j'enregistre l'écran pendant le live, ça prend 2 minutes de vidéo et c'est "
                "une preuve claire.",
                up="ines",
            ),
        ],
        up="youssef amira karim",
        accepted="live_capture",
    ),
    DemoPost(
        "ask_aid",
        "ask-before-you-buy",
        "youssef",
        "discussion",
        "Commandes pour l'Aïd : 9addech 9bal lazem tcommandi ?",
        "L'année passée commandit 7wayej lel sghar 5 jours 9bal, wselouni ba3d el 3id. "
        "Cette année je veux m'organiser.",
        40,
        [
            talk(
                "karim",
                "Au moins 10 jours, w ekhtar boutique tab3ath m3a société de livraison elli "
                "ta3ref el délai mte3ha. Fel Marché, el délai mektoub 3al produit.",
                up="youssef",
            ),
            talk(
                "salma",
                "W 7ott el commande 9bal el weekend: el dépôts y3abbiw barcha 9bal el 3id.",
                up="youssef karim",
            ),
        ],
        up="karim salma",
    ),
    DemoPost(
        "fashion_shoes",
        "fashion",
        "mehdi",
        "question",
        "Shoe sizes: does EU 43 run small with local brands?",
        "I'm a 43 in international brands. Two pairs from local pages came tight. Do you "
        "go one size up?",
        10,
        [
            talk(
                "amira",
                "Ask for the insole length in cm before ordering: 43 is around 27.5 cm. "
                "Ça évite les surprises.",
                key="shoe_cm",
                up="mehdi ines",
                helpful="mehdi",
            ),
        ],
        up="amira",
        accepted="shoe_cm",
    ),
    DemoPost(
        "electronics_charger_watts",
        "electronics",
        "salma",
        "question",
        "شاحن سريع للسامسونغ: 25 واط ولا 45؟",
        "التليفون متاعي يقبل 25 واط بالكل. فما فايدة كي نشري 45 واط؟ والسوم يفرق برشا.",
        8,
        [
            talk(
                "youssef",
                "ما فما حتى فايدة: التليفون ياخو كان اللي يقبلو. شري 25 واط أصلي خير من 45 مقلّد.",
                key="watts",
                up="salma mehdi",
                helpful="salma",
            ),
        ],
        up="youssef",
        accepted="watts",
    ),
    DemoPost(
        "beauty_gift",
        "beauty",
        "karim",
        "discussion",
        "Cadeau pour ma mère : coffret parfum ou soins ? Budget 80 DT",
        "Elle aime les odeurs légères, jasmin, fleur d'oranger. Fama chkoun 3andou idée "
        "fel Marché ?",
        5,
        [
            talk(
                "ines",
                "Les eaux de parfum au jasmin faites à Nabeul sont dans ce budget, et souvent "
                "avec un échantillon. Vérifie la date d'expiration sur la fiche.",
                up="karim",
            ),
            talk(
                "salma",
                "Ou un coffret soins + savon artisanal, ça plaît toujours. Demande l'emballage "
                "cadeau, beaucoup de boutiques le font gratuitement.",
                up="karim ines",
            ),
        ],
        up="ines salma",
    ),
    DemoPost(
        "delivery_south",
        "delivery",
        "amira",
        "discussion",
        "Livraison vers Médenine et Tataouine : vos délais réels ?",
        "Les fiches disent 48 h, mais pour le Sud c'est souvent plus. Partagez vos délais, "
        "ça aidera tout le monde.",
        60,
        [
            talk(
                "karim",
                "Un meuble d'Atelier Bois Sousse vers Médenine : 4 jours, comme écrit sur sa "
                "fiche, avec un supplément pour le Sud annoncé avant la commande.",
                up="amira",
            ),
            talk(
                "mehdi",
                "Petit colis vers Tataouine : 3 jours. Le livreur appelle la veille.",
                up="amira karim",
            ),
        ],
        up="karim mehdi",
        saves="karim",
    ),
    DemoPost(
        "ask_new_page",
        "ask-before-you-buy",
        "mehdi",
        "question",
        "Page jdida 3andha 2 semaines, tbi3 écouteurs b 60 DT. Kifech nverifi ?",
        "El page jdida w el prix mzyen barcha. Ma n7ebbech nkhalles 9bal. Chnowa el khatawet ?",
        4,
        [
            talk(
                "youssef",
                "Hott lien el page fi Vérifier 9bal: yfarrjek chnowa mektoub 3leha (wala "
                "chay, wala réclamations, wala propriétaire vérifié). W ekhtar paiement à la "
                "livraison, w 7ell el colis 9eddem el livreur.",
                key="verify_first",
                up="mehdi karim ines",
                helpful="mehdi",
            ),
            talk(
                "ines",
                "Ken page jdida, normal ma ykounch 3andha historique. Ça ne veut pas dire "
                "risque, ama a3mel el khatawet el 3adiya.",
                up="mehdi",
            ),
        ],
        up="youssef ines",
        accepted="verify_first",
    ),
    DemoPost(
        "fashion_handmade",
        "fashion",
        "salma",
        "discussion",
        "Handmade bags from Sfax: brodé main, worth the price?",
        "Saw embroidered clutches at 45 DT from Safa Créations, a store born on "
        "TrustLinkTN. Anyone ordered handmade bags? Finitions, délais ?",
        12,
        [
            talk(
                "amira",
                "J'ai pris une pochette brodée chez eux : 3 jours de délai, broderie propre, "
                "doublure solide. La couleur du fil était un peu plus foncée que la photo, "
                "c'était écrit sur la fiche.",
                up="salma ines",
            ),
            talk(
                "ines",
                "For handmade I always ask for a photo of the real piece before shipping, "
                "chaque pièce est unique.",
                up="salma",
            ),
        ],
        up="amira ines karim",
        saves="ines",
    ),
]


class Seeder:
    def __init__(self, session, redis, s3, bucket, s3_public=None):
        self.s, self.redis, self.s3, self.bucket = session, redis, s3, bucket
        self.s3_public = s3_public or s3
        self.crypto = get_crypto()
        self.demo_password_hash = hash_password(DEMO_PASSWORD)  # once: argon2 is slow on purpose
        self.identity = IdentityService(session, self.crypto)
        self.redaction = RedactionService(session, s3, s3_public or s3, bucket)
        self.users: dict[str, User] = {}
        self.evidence_of: dict[uuid.UUID, list[uuid.UUID]] = {}  # claim id -> its evidence
        # claim id -> how long ago it was filed (backdate_claims: realistic filing times)
        self.filed_ago: dict[uuid.UUID, timedelta] = {}
        self.report: list[str] = []  # what the jury will look at
        self.cheat: list[tuple[str, str]] = []  # (what, id or url) for the presenter
        self.mismatches: list[str] = []  # tiers that differ from what the demo script says

    # ---------- basics ----------

    async def accounts(self) -> None:
        """One account per persona that has a role (numbers-only personas get none)."""
        for p in PERSONAS:
            if p.role:
                await self.user(p.key, p.role, ACCOUNT_AGE_DAYS.get(p.kind, 120), p.label)

    async def user(self, key: str, role: str, age_days: int, label: str) -> User:
        ident, _ = await self.identity.add("phone", PHONES[key], source="demo")
        persona = next(p for p in PERSONAS if p.key == key)
        nick = nickname(key)
        email = f"{nick}@{DEMO_EMAIL_DOMAIN}"
        now = datetime.now(UTC)
        user = User(
            phone_identifier_id=ident.id,
            role_code=role,
            display_name=nick,
            nickname=nick,
            full_name_encrypted=self.crypto.encrypt(label.split(" (")[0], aad="full_name"),
            email_hmac=email_hmac(self.crypto, email),
            email_encrypted=encrypt_email(self.crypto, email),
            email_verified_at=now,
            password_hash=self.demo_password_hash,
            password_changed_at=now,
            account_type={"store": "store", "buyer": "buyer"}.get(persona.kind),
        )
        self.s.add(user)
        await self.s.flush()
        await self.s.execute(
            update(User)
            .where(User.id == user.id)
            .values(created_at=datetime.now(UTC) - timedelta(days=age_days))
        )
        await self.s.refresh(user)
        self.users[key] = user
        return user

    async def promote(self, phone: str, role: str) -> str:
        """--admin-phone / --moderator-phone: that number gets the role (account created
        if needed; the owner signs in normally with it)."""
        e164 = normalize_phone(phone)
        ident, _ = await self.identity.add("phone", e164, source="demo")
        user = await self.s.scalar(select(User).where(User.phone_identifier_id == ident.id))
        if user is None:
            self.s.add(User(phone_identifier_id=ident.id, role_code=role))
        else:
            user.role_code = role
        await self.s.flush()
        return f"{role.capitalize()}: {mask_phone(e164)}"

    async def evidence(self, owner: User, kind: str, data: bytes) -> uuid.UUID:
        ev_id = uuid.uuid4()
        key = f"raw/{owner.id}/{ev_id}"
        await asyncio.to_thread(
            self.s3.put_object, Bucket=self.bucket, Key=key, Body=data, ContentType="image/jpeg"
        )
        self.s.add(
            Evidence(
                id=ev_id,
                uploader_user_id=owner.id,
                kind_code=kind,
                storage_key=key,
                mime="image/jpeg",
                size_bytes=len(data),
                sha256=hashlib.sha256(data).digest(),
                status="uploaded",
                uploaded_at=datetime.now(UTC),
            )
        )
        await self.s.flush()
        await process_evidence(self.s, self.s3, self.bucket, ev_id)
        return ev_id

    async def verified_store(self, owner: User, url: str, days_ago: int) -> Profile:
        ident, _ = await self.identity.add("profile", url, source="demo")
        profile = await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        now = datetime.now(UTC)
        ch = OwnershipChallenge(
            user_id=owner.id,
            profile_id=profile.id,
            code=new_code(),
            status="verified",
            method="bio_code",
            expires_at=now,
            decided_at=now - timedelta(days=days_ago),
        )
        self.s.add(ch)
        await self.s.flush()
        self.s.add(
            OwnershipPeriod(
                profile_id=profile.id,
                user_id=owner.id,
                challenge_id=ch.id,
                started_at=now - timedelta(days=days_ago),
                valid_until=now + timedelta(days=90 - days_ago % 90 + 30),
            )
        )
        await self.identity.add_edge(
            owner.phone_identifier_id, profile.identifier_id, "owner_linked", source_type="demo"
        )
        await self.s.flush()
        return profile

    async def claim(
        self,
        reporter: User,
        target: dict,
        *,
        type_code,
        title,
        text_,
        kinds,
        amount=None,
        days_ago=20,
        direction=None,
        order_id=None,
        filed_ago: timedelta | None = None,
    ) -> Claim:
        """filed_ago: when the reporter filed it (default: the day after the incident)."""
        ev_ids = [await self.evidence(reporter, k, data) for k, data in kinds]
        claim = await ClaimsService(self.s, self.redis, self.crypto).file_claim(
            reporter,
            title=title,
            type_code=type_code,
            direction=direction,
            target_type=target["type"],
            target_value=target["value"],
            target_provider=None,
            platform=None,
            incident_date=date.today() - timedelta(days=days_ago),
            amount=Decimal(amount) if amount else None,
            text=text_,
            evidence_ids=ev_ids,
            order_id=order_id,
        )
        await self.s.flush()
        self.evidence_of[claim.id] = ev_ids
        await self.forget_daily_limit(reporter.id)
        self.filed_ago[claim.id] = filed_ago or timedelta(days=days_ago - 1, hours=-5)
        return claim

    async def live_claim_kit(self, folder: Path = LIVE_FOLDER) -> LiveKit:
        """Step 23: the files of a claim the presenter files live (app/demo/live_claim.py), written
        into `folder`, and the cheat sheet's line (the persona's daily claim count forgotten)."""
        kit = await write_live_kit(self.s, folder)
        if kit.persona is None:
            self.mismatches.append("live claim: no demo buyer is in good standing to file it")
        else:
            await self.forget_daily_limit(self.users[kit.persona].id)
        self.cheat.append(("Step 23: a live claim that goes public at once", kit.line()))
        return kit

    async def forget_daily_limit(self, user_id: uuid.UUID) -> None:
        """A claim the seed files never uses up the account's daily limit
        (claims_per_user_per_day): on demo day the demo accounts file claims live."""
        if self.redis is not None:
            await self.redis.delete(counter_key(daily_claims_key(user_id), DAILY_CLAIMS_WINDOW))

    async def review_boxes(self, claim_id: uuid.UUID) -> None:
        """The moderator decides every suggested blur box on the claim's evidence (the
        generated images have no real faces, so detector hits are rejected)."""
        boxes = list(
            await self.s.scalars(
                select(Redaction)
                .join(Evidence, Evidence.id == Redaction.evidence_id)
                .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
                .where(ClaimEntry.claim_id == claim_id, Redaction.status == "suggested")
            )
        )
        for box in boxes:
            await self.redaction.decide(self.users["moderator"], box.id, "rejected")

    async def approve(self, claim: Claim, note: str | None = None) -> None:
        await self.review_boxes(claim.id)
        await ModerationService(self.s, self.crypto, self.redaction).approve(
            self.users["moderator"], claim.id, None, note, target_confirmed=True
        )
        if claim.case_number:  # a public dispute: the moderator also checked the masking
            await self.redaction.publish_claim(claim.id, self.users["moderator"])

    async def close(self, claim: Claim) -> None:
        await apply_claim_closed(self.s, self.redis, claim.id)

    # ---------- the world ----------

    async def run(
        self, admin_phones: list[str] | None = None, moderator_phones: list[str] | None = None
    ) -> list[str]:
        await self.demo_carrier()
        await self.accounts()
        for phone in moderator_phones or []:
            self.report.append(await self.promote(phone, "moderator"))
        for phone in admin_phones or []:
            self.report.append(await self.promote(phone, "admin"))
        for scene in self.SCENES:
            await getattr(self, scene)()
        await self.backdate_claims()
        await self.age_stores()
        # Scores of every target (buyers and carriers too), as the nightly job would.
        await TrustScoreService(self.s).recompute_all()
        await self.s.flush()
        await self.check_tiers()
        await self.watch()
        return self.report

    async def demo_carrier(self) -> None:
        """A made-up delivery company for the demo reports (never a real company)."""
        if await self.s.get(Carrier, DEMO_CARRIER) is None:
            self.s.add(Carrier(code=DEMO_CARRIER, name="ColisExpress", active=True))
            await self.s.flush()

    async def age_stores(self) -> None:
        """Backdate when each store was first seen, so store ages look real."""
        now = datetime.now(UTC)
        for url, days in STORE_AGE_DAYS.items():
            profile = await self.profile(url)
            await self.s.execute(
                update(Profile)
                .where(Profile.id == profile.id)
                .values(created_at=now - timedelta(days=days))
            )
        await self.s.flush()

    async def tier(self, claim: Claim) -> str:
        """The stored tier of the claim's target, on the claim's side."""
        tier = await self.s.scalar(
            select(TrustScore.tier)
            .join(IdentifierLink, IdentifierLink.cluster_id == TrustScore.cluster_id)
            .where(
                IdentifierLink.identifier_id == claim.target_identifier_id,
                IdentifierLink.removed_at.is_(None),
                TrustScore.side == SIDES[claim.direction],
            )
        )
        return tier or "not scored"

    async def check_tiers(self) -> None:
        """What the demo script promises, checked before anyone is on stage."""
        for name, claim, expected in (
            ("BestDeals (store)", self.c1, "corroborated"),
            ("Chic Store", self.c5, "resolved"),
            ("Mode Sfax", self.c4, "disputed"),
            (f"Buyer {PHONES['buyer_problem']}", self.refused_claims[0], "multiple_reports"),
            ("ColisExpress (delivery company)", self.unpaid, "single_report"),
        ):
            actual = await self.tier(claim)
            if actual == expected:
                self.report.append(f"Tier check: {name} = {actual} (ok)")
            else:
                self.mismatches.append(f"{name}: expected {expected}, got {actual}")
                self.report.append(f"Tier check: {name} = {actual} (EXPECTED {expected})")

    async def backdate_claims(self) -> None:
        """Every claim is filed at its own realistic time (filed_ago), not all at the
        seed's moment: the watcher then sees only the planned spike (3 buyers on Electro
        Bizerte in the last day), and review times in the admin stats look real (the
        moderator reviewed a few hours after filing).
        A claim's filing time is frozen by the claims_guard trigger; demo data only, the
        seed lifts it inside its own transaction (DDL is transactional: a failed seed
        rolls it back) and puts it back at once."""
        now = datetime.now(UTC)
        await self.s.flush()
        await self.s.execute(text("ALTER TABLE claims DISABLE TRIGGER claims_guard"))
        for claim_id, ago in self.filed_ago.items():
            filed = now - ago
            reviewed = filed + min(timedelta(hours=5), ago / 2)
            await self.s.execute(
                update(Claim)
                .where(Claim.id == claim_id)
                .values(created_at=filed)
                .execution_options(synchronize_session=False)
            )
            await self.s.execute(
                update(Claim)
                .where(Claim.id == claim_id, Claim.reviewed_at > reviewed)
                .values(reviewed_at=reviewed)
                .execution_options(synchronize_session=False)
            )
        await self.s.execute(text("ALTER TABLE claims ENABLE TRIGGER claims_guard"))
        # The thread follows: the opening entry at filing, each later entry after the review,
        # spread before now (the dispute page shows these dates). Same lift, entries trigger.
        # (pending deferred checks fire first: a table with pending trigger events can't change)
        entries_guard = "ALTER TABLE claim_entries {} TRIGGER claim_entries_immutable"
        await self.s.execute(text("SET CONSTRAINTS ALL IMMEDIATE"))
        await self.s.execute(text(entries_guard.format("DISABLE")))
        for claim_id, ago in self.filed_ago.items():
            filed = now - ago
            reviewed = filed + min(timedelta(hours=5), ago / 2)
            entry_ids = (
                await self.s.scalars(
                    select(ClaimEntry.id)
                    .where(ClaimEntry.claim_id == claim_id)
                    .order_by(ClaimEntry.created_at, ClaimEntry.id)
                )
            ).all()
            step = (now - reviewed) / (len(entry_ids) + 1)
            for i, entry_id in enumerate(entry_ids):
                await self.s.execute(
                    update(ClaimEntry)
                    .where(ClaimEntry.id == entry_id)
                    .values(created_at=filed if i == 0 else reviewed + step * i)
                    .execution_options(synchronize_session=False)
                )
            await self.backdate_steps(
                claim_id, filed, reviewed, reviewed + step * len(entry_ids), ago
            )
        await self.s.execute(text(entries_guard.format("ENABLE")))
        await self.s.execute(text("SET CONSTRAINTS ALL DEFERRED"))
        await self.s.flush()

    async def backdate_steps(
        self,
        claim_id: uuid.UUID,
        filed: datetime,
        reviewed: datetime,
        settled: datetime,
        ago: timedelta,
    ) -> None:
        """The other moments of a backdated claim follow its own filing, not the seed's run (the
        home's disputes feed groups them by day, its cards say "il y a ..."): the automatic
        checks publish it a minute or two after the filing (Non vérifié, Revue finale); its
        outcome and an agreed settlement come after its last entry and before now. A claim the
        system closed as unanswered: its reply window ran from its review (its type's days), the
        outcome an hour after it ran out, when that is in the past."""
        published = filed + min(timedelta(minutes=2), ago / 4)
        claim = await self.s.get_one(Claim, claim_id)
        if claim.outcome_code == "unanswered" and claim.claim_type_code:
            ctype = await self.s.get(ClaimType, claim.claim_type_code)
            due = reviewed + timedelta(days=ctype.response_window_days if ctype else 10)
            if due < datetime.now(UTC) - timedelta(hours=2):
                await self.s.execute(
                    update(Claim)
                    .where(Claim.id == claim_id)
                    .values(response_deadline=due)
                    .execution_options(synchronize_session=False)
                )
                settled = due + timedelta(hours=1)
        elif claim.status == "closed_by_moderation":
            # A moderator's decision stays open to appeal on demo day ("Faire appel", script step
            # 19): it falls inside the appeal window, still after the thread's last entry.
            window = int(await get_setting(self.s, "appeal_window_days"))
            settled = max(settled, datetime.now(UTC) - timedelta(days=max(1, window - 2)))
        for column in (Claim.unverified_published_at, Claim.fast_tracked_at):
            await self.s.execute(
                update(Claim)
                .where(Claim.id == claim_id, column.is_not(None))
                .values({column: published})
                .execution_options(synchronize_session=False)
            )
        for column in (Claim.outcome_set_at, Claim.resolved_at):
            await self.s.execute(
                update(Claim)
                .where(Claim.id == claim_id, column.is_not(None))
                .values({column: settled})
                .execution_options(synchronize_session=False)
            )
        proposed = settled - min(timedelta(hours=6), (settled - filed) / 4)
        await self.s.execute(
            update(ClaimResolution)
            .where(ClaimResolution.claim_id == claim_id)
            .values(created_at=proposed)
            .execution_options(synchronize_session=False)
        )
        await self.s.execute(
            update(ClaimResolution)
            .where(ClaimResolution.claim_id == claim_id, ClaimResolution.accepted_at.is_not(None))
            .values(accepted_at=settled)
            .execution_options(synchronize_session=False)
        )

    async def watch(self) -> None:
        """The platform watcher, run once as the hourly job would. Planned: exactly one
        alert, a claim spike on Electro Bizerte (3 buyers filed in the last day, none
        before). Anything else is an accident of the demo data."""
        await watcher.run(self.s)
        alerts = list(
            await self.s.scalars(select(WatcherAlert).where(WatcherAlert.resolved_at.is_(None)))
        )
        planned = f"spike:cluster:{self.electro.target_cluster_id}"
        found = sorted(a.dedup_key for a in alerts)
        if found != [planned]:
            self.mismatches.append(f"watcher: expected only {planned}, got {found}")
        spike = next((a for a in alerts if a.dedup_key == planned), None)
        if spike is not None:
            self.report.append(
                f"Watcher: claim spike on Electro Bizerte ({spike.detail['claims_24h']} "
                "claims in 24 h, none before)"
            )
            self.cheat += [
                ("Step 17: planned watcher alert (claim spike, Electro Bizerte)", str(spike.id)),
                ("Step 17: open alerts (as admin)", "GET /api/v1/ai/admin/watcher"),
            ]

    SCENES = (
        "scene_ai_first_models",
        "scene_chic",
        "scene_bestdeals",
        "scene_mode",
        "scene_chic_commerce",
        "scene_refused_parcels",
        "scene_delivery",
        "scene_live_queues",
        "scene_moderation_stages",
        "scene_ai_learning",
        "scene_fast_track",
        "scene_community",
        "scene_store_setup",
        "scene_public_disputes",
        "scene_more_disputes",
        "scene_market",
        "scene_tickets",
        "scene_store_page",
        "scene_profiles",
        "scene_account",
        "scene_preferences",
        "scene_saved",
        "scene_saved_alerts",
        "scene_store_settings",
        "scene_account_data",
        "scene_store_board",
        "scene_store_today",
        "scene_store_analysis",
        "scene_store_market",
        "scene_bench",
        "scene_reviews",
        "scene_drawn_gaps",
        "scene_proofs",
    )

    async def scene_chic(self) -> None:
        """1. Chic Store: honest, verified, originals registered, a business number its owner
        confirmed by SMS (its page shows it on a click: "Afficher le numéro"; "sans clic" off)."""
        u = self.users
        chic = await self.verified_store(u["chic_owner"], CHIC, days_ago=120)
        await BusinessPhoneService(self.s, self.crypto).confirmed(
            u["chic_owner"],
            chic,
            normalize_phone(PHONES["chic_business"]),
            verified_at=datetime.now(UTC) - timedelta(days=100),
        )
        self.cheat.append(
            (
                "Step 39: Chic Store's business number (on its page a click shows it; turn "
                "'sans clic' on in Paramètres > Boutique and the page prints it)",
                PHONES["chic_business"],
            )
        )
        originals = OriginalsService(self.s, self.s3, self.bucket, self.crypto)
        for i in range(len(CHIC_ORIGINALS)):
            ev = await self.evidence(u["chic_owner"], "original_photo", chic_original(i))
            await originals.register(u["chic_owner"], ev, None)
        await self.snapshot(
            chic, {f"https://demo.trustlink.tn/chic/{i}.jpg": chic_original(i) for i in range(3)}
        )

    async def scene_bestdeals(self) -> None:
        """2. BestDeals (TikTok): renamed, photos copied from Chic, 3 independent claims."""
        u = self.users
        old = await self.profile(BESTDEALS_OLD)
        new = await self.profile(BESTDEALS)
        account = {
            "internal_id": "7390001",
            "name": "Best Deals TN",
            "bio": "Promo -50%",
            "avatar_url": None,
        }
        await self.snapshot(old, {}, profile_data={**account, "handle": "bestdeals.demo"})
        await self.snapshot(
            new,
            {
                f"https://demo.trustlink.tn/bestdeals/{i}.jpg": art.copied(chic_original(i))
                for i in STOLEN
            },
            profile_data={**account, "handle": "bestdeals.tn.demo"},
        )
        chat_phone, parcel_phone = PHONES["bestdeals_chat"], PHONES["bestdeals_parcel"]
        c1 = await self.claim(
            u["buyer_amira"],
            {"type": "profile", "value": BESTDEALS},
            type_code="different_product",
            title="Sac commandé, reçu un autre article",
            text_="Commandit sac cuir men el page, jani sac plastique mouch kif taswira. "
            "Ba3thtlou msg w ma jawebnich.",
            kinds=[
                ("listing_screenshot", art.copied(chic_original(0))),  # Chic's bag, copied
                ("item_photo", art.product_photo(7, "SAC PLASTIQUE")),
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "Best Deals TN",
                        [
                            ("me", "salam, sac cuir mazel?"),
                            ("them", "ey 89dt livraison gratuite"),
                            ("me", "jani sac okhra!! chnoua hedha?"),
                        ],
                    ),
                ),
            ],
            amount="89.000",
            days_ago=40,
        )
        c2 = await self.claim(
            u["buyer_youssef"],
            {"type": "phone", "value": chat_phone},
            type_code="paid_not_received",
            title="Avance D17 payée, rien reçu",
            text_="Talbou menni tasbi9 30dt 3al D17 bech yab3athli el commande, "
            "khallast w ba3d blokani.",
            kinds=[
                ("payment_receipt", art.receipt_photo("D17", "30.000", "D17-88412")),
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "+216 50 610 201",
                        [
                            ("them", "lazem tasbi9 30dt 9bal"),
                            ("me", "ok ba3thtlek"),
                            ("them", "..."),
                        ],
                    ),
                ),
            ],
            amount="30.000",
            days_ago=25,
        )
        c3 = await self.claim(
            u["buyer_salma"],
            {"type": "phone", "value": parcel_phone},
            type_code="preorder_not_delivered",
            title="Précommande jamais livrée",
            text_="Précommande montre, 3 semaines w ma wselt chay. Numéro 3al colis mokhtalef "
            "3al numéro elli nahki m3ah.",
            kinds=[
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "BestDeals",
                        [
                            ("me", "wa9tech tosel el montre?"),
                            ("them", "ghodwa inchallah"),
                            ("me", "3 jem3at w mazelt"),
                        ],
                    ),
                )
            ],
            amount="120.000",
            days_ago=15,
        )
        ids = self.identity
        store_ident = await ids.find("profile", BESTDEALS)
        chat_ident = await ids.find("phone", chat_phone)
        parcel_ident = await ids.find("phone", parcel_phone)
        await ids.add_edge(store_ident.id, chat_ident.id, "same_claim", source_type="demo")
        await ids.add_edge(chat_ident.id, parcel_ident.id, "parcel_label", source_type="demo")
        for c in (c1, c2, c3):
            await self.approve(c)
        await self.s.execute(
            update(Claim)
            .where(Claim.id.in_([c1.id, c2.id, c3.id]))
            .values(response_deadline=datetime.now(UTC) - timedelta(hours=1))
        )
        await maintenance.close_unanswered(self.s)
        for c in (c1, c2, c3):
            await self.close(c)
        scores = TrustScoreService(self.s)
        row = await scores.recompute_for_claim(c1.id)
        if row.proposed_tier == "corroborated":
            await scores.confirm_top_tier(u["moderator"], row.cluster_id, "seller")
        self.c1 = c1
        self.report.append(
            "BestDeals (TikTok, renamed): 3 independent claims, photos copied from Chic; "
            f"linked numbers {chat_phone} (chat) and {parcel_phone} (parcel label)"
        )
        self.cheat += [
            ("Step 6: BestDeals listing screenshot (evidence id)", str(self.evidence_of[c1.id][0])),
        ]

    async def scene_mode(self) -> None:
        """3. Mode Sfax: verified store that answered a claim with evidence."""
        u = self.users
        scores = TrustScoreService(self.s)
        await self.verified_store(u["mode_owner"], MODE, days_ago=200)
        c4 = await self.claim(
            u["buyer_karim"],
            {"type": "profile", "value": MODE},
            type_code="wrong_variant",
            title="Taille différente de la commande",
            # what the public page masks (dark bars, demo step 19): the buyer's name, the
            # delivery agent's number (personas: colisexpress_agent); the store's reply below
            # gives the delivery address
            text_="Commandit robe taille L, el commande b esmi Karim. Jatni taille M. El livreur "
            f"3ayatli men {PHONES['colisexpress_agent']} 9bal ma ywassel w 9alli el colis "
            "7addretou el page.",
            kinds=[
                (
                    "chat_screenshot",
                    art.chat_screenshot("Mode Sfax", [("me", "taille L svp"), ("them", "ok")]),
                ),
                ("item_photo", art.product_photo(9, "ROBE M")),
            ],
            amount="65.000",
            days_ago=30,
        )
        await self.approve(c4)
        proof = await self.evidence(
            u["mode_owner"],
            "tracking_screenshot",
            art.tracking_screenshot("ColisExpress", "CX99812", "Livré - taille L"),
        )
        await ThreadService(self.s, self.redis, self.crypto).add_entry(
            u["mode_owner"],
            c4.id,
            "response",
            # the address ends at its comma (the masking stops there); no "Sfax" alone: the
            # owner's account carries the store's name, a part of it reads as a person's name
            "Le colis, livré au 14 rue Habib Thameur, contenait bien la taille L (bon de "
            "livraison et photo au départ).",
            [proof],
        )
        await OutcomeService(self.s).set_by_moderator(
            u["moderator"],
            c4.id,
            "contradicted",
            "Le bon de livraison indique la taille L; "
            "la photo du client ne montre pas l'étiquette.",
        )
        await self.close(c4)
        await scores.recompute_for_claim(c4.id)
        self.c4 = c4  # the buyer appeals it in scene_live_queues
        self.cheat.append(("Step 7: Mode Sfax claim answered with a delivery slip", str(c4.id)))

    async def scene_chic_commerce(self) -> None:
        """4. Chic: a settled claim (refunded), orders, ratings, receipt, trust card."""
        u = self.users
        scores = TrustScoreService(self.s)
        c5 = await self.claim(
            u["buyer_ines"],
            {"type": "profile", "value": CHIC},
            type_code="different_product",
            title="Couleur différente",
            text_="Jatni couleur okhra, 7kit m3ahom w rajja3ouli flousi.",
            kinds=[
                # a screenshot of the listing (Chic's skirt; not the store's own file)
                ("listing_screenshot", art.copied(chic_original(REPOSTED))),
                ("item_photo", art.product_photo(10, "JUPE MARRON")),
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "Chic Store",
                        [("me", "couleur mouch hiya"), ("them", "sorry, nraj3oulek flousek")],
                    ),
                ),
                (
                    "payment_receipt",
                    art.receipt_photo(
                        "D17", "189.500", "D17-55120", account="Ines K. 5359 **** 7781"
                    ),
                ),
            ],
            amount="189.500",
            days_ago=60,
        )
        # The buyer's card number on her receipt: blurred before the store sees it.
        receipt = self.evidence_of[c5.id][3]
        await self.redaction.add_box(u["moderator"], receipt, "rib", *art.RECEIPT_ACCOUNT_BOX)
        self.cheat.append(
            ("Step 7: buyer's receipt (open as chic_owner, the reported store)", str(receipt))
        )
        await self.approve(c5)
        self.c5 = c5
        outcomes = OutcomeService(self.s)
        proposal = await outcomes.propose(u["chic_owner"], c5.id, "refunded", "Remboursé sur D17")
        await outcomes.accept(u["buyer_ines"], c5.id, proposal.id)
        await self.close(c5)
        await scores.recompute_for_claim(c5.id)

        orders = OrderService(self.s, self.redis, self.crypto)
        ratings = RatingService(self.s, self.crypto)
        for i, key in enumerate(["buyer_amira", "buyer_youssef", "buyer_ines", "buyer_mehdi"]):
            o = await self.order(orders, u["chic_owner"], key, PRODUCTS[i], "89.000")
            await orders.confirm(u[key], o.confirm_token)
            for st in ("shipped", "delivered"):
                await orders.set_status(u["chic_owner"], o.id, st, None, f"AR{1000 + i}")
            await self.s.execute(  # realistic delivery time for the carrier stats
                update(Order)
                .where(Order.id == o.id)
                .values(created_at=datetime.now(UTC) - timedelta(days=2 + i % 3))
            )
            if i < 2:  # these buyers also answered "received" from their order page
                await self.buyer_received(orders, u[key], o)
            rating = await ratings.rate(
                u[key],
                store_url=None,
                order_id=o.id,
                evidence_id=None,
                scores={
                    "matches_photos": 5,
                    "delivery_time": 4 + i % 2,
                    "communication": 5,
                    "packaging": 4,
                },
                comment="Conforme" if i else "Conforme aux photos, emballage soigné",
            )
            if i == 0:
                await ratings.reply(u["chic_owner"], rating.id, "Merci pour votre confiance !")
                number, issued = receipts.issue(o)
                o.receipt_number, o.receipt_issued_at = number, issued
                self.report.append(f"Receipt to verify: {receipts.verify_url(number)}")
                self.cheat += [
                    (
                        "Step 8: Chic order with a receipt (buyer_amira, rated + store reply)",
                        str(o.id),
                    ),
                    ("Step 8: receipt number", number),
                    ("Step 8: receipt check (API)", f"GET /api/v1/public/receipts/{number}"),
                ]
        shipped = await self.order(orders, u["chic_owner"], "buyer_salma", "PARFUM", "120.000")
        await orders.confirm(u["buyer_salma"], shipped.confirm_token)
        await orders.set_status(u["chic_owner"], shipped.id, "shipped", None, "AR2001")
        self.cheat.append(
            (
                "Step 8: Chic order in transit (buyer_salma: mark delivered, then rate)",
                str(shipped.id),
            )
        )

        card = await TrustCardService(self.s, self.redis, self.crypto).create(u["chic_owner"], None)
        self.report.append(f"Chic Store trust card: {card_url(card.slug)}")
        self.cheat += [
            ("Step 3: trust card page", card_url(card.slug)),
            ("Step 3: trust card (API)", f"GET /api/v1/public/cards/{card.slug}"),
        ]

    async def scene_refused_parcels(self) -> None:
        """5. A buyer who refuses parcels, reported by two verified stores (each with its
        own proof: independent reporters)."""
        u = self.users
        orders = OrderService(self.s, self.redis, self.crypto)
        proofs = {
            "chic_owner": ("AR3001", "15:05", [("them", "ey confirmit, ab3ath"), ("me", "c bon")]),
            "mode_owner": (
                "AR3002",
                "10:47",
                [("me", "casque disponible, nconfirmi?"), ("them", "ey ab3ath lyoum")],
            ),
        }
        self.refused_claims: list[Claim] = []
        for owner_key, (tracking, time, chat) in proofs.items():
            o = await self.order(orders, u[owner_key], "buyer_problem", "CASQUE", "75.000")
            await orders.set_status(u[owner_key], o.id, "confirmed", None, None)
            await orders.set_status(u[owner_key], o.id, "shipped", None, tracking)
            await orders.set_status(u[owner_key], o.id, "refused", None, None)
            draft = await orders.claim_draft(u[owner_key], o.id)
            c = await self.claim(
                u[owner_key],
                draft["target"],
                type_code="refused_on_delivery",
                direction="seller_to_buyer",
                title=draft["title"],
                text_=draft["text"],
                kinds=[
                    ("chat_screenshot", art.chat_screenshot("Client", chat, time=time)),
                    (
                        "delivery_slip",
                        art.tracking_screenshot("ColisExpress", tracking, "Refusé par le client"),
                    ),
                ],
                amount="75.000",
                days_ago=10,
                order_id=o.id,
                filed_ago=timedelta(days=9, hours=-5 - 3 * len(self.refused_claims)),
            )
            await self.approve(c)
            await self.s.execute(
                update(Claim)
                .where(Claim.id == c.id)
                .values(response_deadline=datetime.now(UTC) - timedelta(hours=1))
            )
            self.refused_claims.append(c)
        await maintenance.close_unanswered(self.s)

    async def scene_delivery(self) -> None:
        """5b. Delivery: the refused-parcel buyer shows the agent never called; a store's
        COD cash not paid back; the company's representative settles another one."""
        u = self.users
        linked = self.refused_claims[0]  # chic's refused-parcel claim
        agent_report = await self.delivery_claim(
            u["buyer_problem"],
            {"type": "phone", "value": PHONES["colisexpress_agent"]},
            "fake_delivery_attempt",
            "Livreur n'a jamais appelé",
            "Colis marqué 'client injoignable' mais aucun appel reçu ce jour-là.",
            [
                (
                    "call_log",
                    art.chat_screenshot(
                        "Journal d'appels", [("them", "Aucun appel entrant le 19/09")]
                    ),
                ),
                (
                    "tracking_screenshot",
                    art.tracking_screenshot(
                        "ColisExpress", "CE-44102", "Client injoignable (19/09 10:05)"
                    ),
                ),
            ],
            timeline=[
                {"at": "2026-09-19T09:40", "event": "Colis en livraison selon le suivi"},
                {"at": "2026-09-19T10:05", "event": "Marqué 'injoignable'"},
                {"at": "2026-09-19T18:00", "event": "Aucun appel dans mon journal"},
            ],
            related=linked.id,
        )
        await self.approve(agent_report)
        unpaid = await self.delivery_claim(
            u["chic_owner"],
            {"type": "carrier", "value": DEMO_CARRIER},
            "cod_not_remitted",
            "Contre-remboursement non reversé (3 colis)",
            "3 colis livrés en août, 267 DT encaissés, toujours pas reversés.",
            [
                (
                    "remittance_statement",
                    art.receipt_photo("Relevé ColisExpress", "0.000", "AOUT-2026"),
                ),
                (
                    "tracking_screenshot",
                    art.tracking_screenshot("ColisExpress", "CE-3301", "Livré"),
                ),
            ],
            as_store=True,
            amount="267.000",
            filed_ago=timedelta(days=6, hours=3),
        )
        await self.approve(unpaid)
        self.unpaid = unpaid
        rep_user = u["colisexpress_rep"]
        self.s.add(
            CarrierRepresentative(user_id=rep_user.id, carrier_code=DEMO_CARRIER, granted_by=None)
        )
        await self.s.flush()
        settled = await self.delivery_claim(
            u["mode_owner"],
            {"type": "carrier", "value": DEMO_CARRIER},
            "cod_not_remitted",
            "Paiement COD en retard",
            "Paiement de septembre en retard de 3 semaines.",
            [
                (
                    "remittance_statement",
                    art.receipt_photo("Relevé ColisExpress", "0.000", "SEPT-2026"),
                ),
                (
                    "tracking_screenshot",
                    art.tracking_screenshot("ColisExpress", "CE-3390", "Livré"),
                ),
            ],
            as_store=True,
            amount="95.000",
            filed_ago=timedelta(days=4, hours=20),
        )
        await self.approve(settled)
        outcomes = OutcomeService(self.s)
        proposal = await outcomes.propose(
            rep_user, settled.id, "cash_remitted", "Virement effectué"
        )
        await outcomes.accept(u["mode_owner"], settled.id, proposal.id)
        await self.close(settled)
        await TrustScoreService(self.s).recompute_for_claim(unpaid.id)
        # Mode Sfax also ships with ColisExpress: carrier stats need buyer-confirmed orders from
        # at least 2 stores (setting carrier_stats_min_stores), Chic's alone don't count.
        orders = OrderService(self.s, self.redis, self.crypto)
        for i, (key, end) in enumerate(
            [
                ("buyer_karim", "delivered"),
                ("buyer_youssef", "delivered"),
                ("buyer_amira", "returned"),
            ]
        ):
            o = await self.order(orders, u["mode_owner"], key, "ROBE ETE", "65.000")
            await orders.confirm(u[key], o.confirm_token)
            path = ["shipped", "delivered"] + (["returned"] if end == "returned" else [])
            for st in path:
                await orders.set_status(u["mode_owner"], o.id, st, None, f"IN-{5100 + i}")
            await self.s.execute(  # realistic delivery time for the carrier stats
                update(Order)
                .where(Order.id == o.id)
                .values(created_at=datetime.now(UTC) - timedelta(days=3 + i))
            )
        self.report.append(
            "Delivery: buyer_problem reported the ColisExpress agent (linked to the refused "
            "parcel claim); ColisExpress has 1 open COD report + 1 settled "
            f"(representative: {PHONES['colisexpress_rep']})"
        )
        self.cheat += [
            ("Step 11: refused-parcel claim with the linked agent report", str(linked.id)),
            ("Step 11: the other refused-parcel claim (Mode Sfax)", str(self.refused_claims[1].id)),
            ("Step 11: agent report (buyer_problem -> ColisExpress agent)", str(agent_report.id)),
        ]

    async def scene_live_queues(self) -> None:
        """6. Queues for the live demo: a claim to review, a store to verify, a pending
        rating, an open appeal."""
        u = self.users
        electro = await self.claim(
            u["buyer_mehdi"],
            {"type": "profile", "value": ELECTRO},
            type_code=None,
            title="Casque payé, jamais reçu",
            text_="Khallast 50dt avance 3al Flouci, 9alli ghodwa, w ba3d ma3adech yjaweb.",
            kinds=[
                ("payment_receipt", art.receipt_photo("Flouci", "50.000", "FL-22019")),
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "Electro Bizerte", [("them", "avance 50dt 3al flouci"), ("me", "ok")]
                    ),
                ),
            ],
            amount="50.000",
            days_ago=5,
            filed_ago=timedelta(hours=21),  # 3 buyers filed on Electro in the last day
        )
        self.electro = electro  # its store gets the planned watcher alert (watch)
        self.cheat.append(
            ("Step 5: claim waiting in the moderation queue (Electro)", str(electro.id))
        )
        newshop = await self.profile(NEWSHOP)
        code = new_code()  # the screenshot shows this exact code in the bio
        ch = OwnershipChallenge(
            user_id=u["newshop_owner"].id,
            profile_id=newshop.id,
            code=code,
            status="pending_review",
            method="screenshot",
            expires_at=datetime.now(UTC) + timedelta(hours=40),
            evidence_id=await self.evidence(
                u["newshop_owner"],
                "profile_screenshot",
                art.profile_screenshot(
                    "nouveau.shop.demo", "Nouveau Shop", f"Vêtements femme | {code}"
                ),
            ),
        )
        self.s.add(ch)
        await self.s.flush()
        self.cheat.append((f"Step 10: store waiting for verification (code {code})", str(ch.id)))
        ratings = RatingService(self.s, self.crypto)
        receipt_ev = await self.evidence(
            u["buyer_karim"],
            "purchase_receipt",
            art.receipt_photo("Chic Store", "59.000", "R-DEMO"),
        )
        await ratings.rate(
            u["buyer_karim"],
            store_url=CHIC,
            order_id=None,
            evidence_id=receipt_ev,
            scores={"matches_photos": 4, "delivery_time": 3, "communication": 4, "packaging": 5},
            comment="Bon produit, livraison un peu lente",
        )
        appeal = await AppealService(self.s, self.redis, self.crypto).file(
            u["buyer_karim"],
            "claim_outcome",
            self.c4.id,
            "J'ai la vidéo d'ouverture du colis qui montre l'étiquette M, je peux l'envoyer.",
        )
        self.cheat.append(("Step 7: open appeal (decide as moderator2)", str(appeal.id)))
        await self.s.flush()

    async def scene_moderation_stages(self) -> None:
        """7. One claim in each moderator tab: a label word flagged in the queue, a claim
        waiting for the claimant's extra evidence, and an answered claim to decide."""
        u = self.users
        flagged = await self.claim(
            u["buyer_youssef"],
            {"type": "profile", "value": ELECTRO},
            type_code=None,
            title="Arnaque : chargeur payé, jamais envoyé",
            text_="Khallast 35dt 3al D17 lel chargeur, w ba3d ma3adech yjaweb 3al messages.",
            kinds=[
                ("payment_receipt", art.receipt_photo("D17", "35.000", "D17-58113")),
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "Electro Bizerte",
                        [("me", "chargeur 35dt, 9adech twasel?"), ("them", "ghodwa inchallah")],
                        time="11:05",
                    ),
                ),
            ],
            amount="35.000",
            days_ago=3,
            filed_ago=timedelta(hours=4),
        )
        self.cheat.append(("Step 5: queue claim with a label word flag (Electro)", str(flagged.id)))

        waiting = await self.claim(
            u["buyer_salma"],
            {"type": "profile", "value": ELECTRO},
            type_code=None,
            title="Écouteurs en panne après deux jours",
            text_="L'écouteur gauche ne marche plus depuis le deuxième jour, pas de réponse.",
            kinds=[("item_photo", art.product_photo(21, "ECOUTEURS"))],
            days_ago=6,
            filed_ago=timedelta(hours=15),
        )
        await ModerationService(self.s, self.crypto, self.redaction).request_evidence(
            u["moderator"],
            waiting.id,
            "Ajoutez la conversation avec le vendeur ou le reçu de paiement.",
        )
        self.cheat.append(("Step 5: claim waiting for the buyer's extra evidence", str(waiting.id)))

        answered = await self.claim(
            u["buyer_ines"],
            {"type": "profile", "value": MODE},
            type_code=None,
            title="Robe déchirée à la réception",
            text_="Kif 7allit el colis, el robe mcha9ga men louta. Photo mta3 el colis w el robe.",
            kinds=[
                ("item_photo", art.product_photo(22, "ROBE DECHIREE")),
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "Mode Sfax", [("me", "el robe jat mcha9ga"), ("them", "mouch 3andna")]
                    ),
                ),
            ],
            amount="72.000",
            days_ago=9,
        )
        await self.approve(answered)
        proof = await self.evidence(
            u["mode_owner"],
            "tracking_screenshot",
            art.tracking_screenshot("ColisExpress", "CX99977", "Livré - colis contrôlé"),
        )
        await ThreadService(self.s, self.redis, self.crypto).add_entry(
            u["mode_owner"],
            answered.id,
            "response",
            "La robe a été contrôlée et photographiée avant l'envoi, sans défaut.",
            [proof],
        )
        self.cheat.append(("Step 7: answered claim waiting for a decision", str(answered.id)))
        await self.s.flush()

    async def scene_community(self) -> None:
        """8. Communities: buyers and stores talk (Derja in Arabic script, Arabizi,
        French), store posts with prices and photos (Promo Nabeul reposts Chic's
        registered photo: public fact on the post + AI flag for moderators), questions
        with accepted answers, a COD payback thread, a member report, follows, saves and
        notifications. Everything goes through the community services (counters, scores
        and notifications as in the app); afterwards the posts are spread over the last
        days, so Hot and Top differ from Latest."""
        u = self.users
        await self.verified_store(u["promo_owner"], PROMO, days_ago=20)
        self.stores = {name: await self.profile(url) for name, url in STORE_OF.items()}
        media = MediaService(self.s, None, self.s3, self.s3_public, self.bucket)
        # No Redis: no posting limits while seeding, and no counters left for the demo.
        posts = PostService(self.s, None, media)
        comments = CommentService(self.s, None, media)
        reactions = ReactionService(self.s, None)
        communities = CommunityService(self.s)
        for slug, name, icon, category, description in COMMUNITIES:
            await communities.create(
                u["moderator"],
                slug,
                name,
                icon=icon,
                category=category,
                description=description,
                product_category_code=COMMUNITY_CATEGORIES.get(slug),  # stores share products here
            )
        members: dict[str, set[str]] = defaultdict(set)
        for who, slugs in COMMUNITY_FOLLOWS.items():
            for slug in slugs.split():
                await communities.follow(self.who(who), slug)
                members[slug].add(who)

        self.posts: dict[str, Post] = {}
        self.talks: dict[str, Comment] = {}
        threads: dict[str, list[Comment]] = {}
        for spec in sorted(DEMO_POSTS, key=lambda p: -p.hours_ago):  # oldest first
            post = await self.demo_post(posts, media, spec)
            made: list[tuple[Talk, Comment]] = []
            await self.demo_talks(comments, post, spec.comments, None, made)
            threads[spec.key] = [c for _, c in made]
            active = {spec.who}
            for kind, names in (("upvote", spec.up), ("save", spec.saves), ("share", spec.shares)):
                for who in names.split():
                    await reactions.react(self.who(who), "post", post.id, kind)
                    active.add(who)
            for t, c in made:
                active.add(t.who)
                for kind, names in (("upvote", t.up), ("helpful", t.helpful)):
                    for who in names.split():
                        await reactions.react(self.who(who), "comment", c.id, kind)
                        active.add(who)
            for who in sorted(members[spec.community] | active):  # readers: one view each
                await posts.record_view(post, self.who(who))
            if spec.accepted:
                await comments.accept(self.who(spec.who), post.id, self.talks[spec.accepted].id)

        discovery = DiscoveryService(self.s, self.redis, self.crypto)
        for store, names in STORE_FOLLOWS.items():
            for who in names.split():
                await discovery.set_follow(self.who(who), self.stores[store].id, True)
        # Content queue: one member report (a promo dropped under a question) and the AI
        # flag the worker files for the reposted photo (the seed clears the outbox, so the
        # handler runs here; with the AI switched off, the same flag is filed directly).
        await ContentModerationService(self.s).report(
            self.who("salma"),
            "comment",
            self.talks["spam"].id,
            "spam",
            "Publicité pour une autre page, sans rapport avec la question.",
        )
        promo = self.posts["promo_nike"]
        photo = await self.s.scalar(select(Media.id).where(Media.post_id == promo.id))
        if await analyze_media(self.s, photo) != "done":
            await report_from_ai(
                self.s,
                "post",
                promo.id,
                "scam_ad",
                "AI: 1 photo(s) registered as another store's original (instagram chic.store.demo)",
            )
        await self.spread_in_time(threads)

        p = self.posts
        self.report.append(
            f"Communities: {len(COMMUNITIES)} communities, {len(p)} posts, "
            f"{sum(len(t) for t in threads.values())} comments; Promo Nabeul (verified) "
            "reposts Chic's registered photo (fact on the post + AI flag in the queue)"
        )
        self.cheat += [
            ("Step 12: feed tabs (Hot / Top differ from Latest)", "GET /api/v1/feed?tab=hot"),
            ("Step 12: question with an accepted answer + Chic fact card", str(p["ask_chic"].id)),
            ("Step 12: Promo Nabeul post reusing Chic's registered photo", str(p["promo_nike"].id)),
            ("Step 12: Chic store post (price + photo)", str(p["chic_bag"].id)),
            ("Step 12: COD payback thread (Delivery, nested replies)", str(p["delivery_cod"].id)),
            ("Step 12: sizes thread (replies 3 levels deep)", str(p["fashion_sizes"].id)),
            ("Step 12: unanswered question (tab=unanswered)", str(p["ask_tayara"].id)),
            (
                "Step 12: content queue as moderator (1 member report + 1 AI flag)",
                "GET /api/v1/moderation/content",
            ),
            (
                "Step 12: notifications: buyer_ines (answer accepted), buyer_amira (replies)",
                "GET /api/v1/me/notifications",
            ),
            ("Step 12: saved posts (buyer_amira) + following tab", "GET /api/v1/me/saved"),
        ]

    async def scene_ai_first_models(self) -> None:
        """0. The internal AI models, first version: trained from the seed files only,
        as the worker does on its first start (training.ensure_model). Dated two weeks
        ago; scene_ai_learning trains claim_type again with what people taught it."""
        for name in training.SPECS:
            await training.ensure_model(self.s, name)
        await self.s.execute(
            update(AiModel)
            .values(created_at=datetime.now(UTC) - timedelta(days=14))
            .execution_options(synchronize_session=False)
        )
        await self.s.flush()

    async def scene_ai_learning(self) -> None:
        """8. The AI learns: moderators' decisions on the claims above (types they
        approved) + examples a moderator added on the AI dashboard (Derja, Arabizi,
        French) -> the nightly retrain makes claim_type v2 (activated only if it doesn't
        do worse than v1, else kept inactive with the reason)."""
        mod = self.users["moderator"]
        two_days_ago = datetime.now(UTC) - timedelta(days=2)
        for text_, label in TEACH_EXAMPLES:
            row = await ai_dashboard.add_example(self.s, mod, CLAIM_TYPE, text_, label)
            row.created_at = two_days_ago
        result = await training.train_model(
            self.s, CLAIM_TYPE, notes="nightly", only_if_new_data=True
        )
        if result.skipped or result.row is None:
            self.mismatches.append(f"claim_type retrain: {result.reason}")
            return
        result.row.created_at = datetime.now(UTC) - timedelta(hours=20)  # last night
        await self.s.flush()
        m = result.row.metrics
        self.report.append(
            f"AI: claim_type v{result.row.version} ({m.get('samples_real')} real labels: "
            f"moderator decisions + {len(TEACH_EXAMPLES)} taught examples) -> {result.reason}"
        )
        self.cheat.append(
            (
                "Step 15: claim_type versions (v1 seed files, v2 + what people taught)",
                "GET /api/v1/ai/admin/models/claim_type/versions",
            )
        )

    async def scene_fast_track(self) -> None:
        """9. AI fast-track without an external AI key: an established buyer files a
        claim with the type she chose; her chat screenshot shows the store's handle, the
        order date and the amount. The real checks run as the worker runs them
        (fasttrack.analyze_claim): they pass, so the claim goes live "under final review"
        (count + type, no details) and waits for a moderator's final review."""
        u = self.users
        days_ago = 24
        ordered = date.today() - timedelta(days=days_ago)
        claim = await self.claim(
            u["buyer_amira"],
            {"type": "profile", "value": MONTRES},
            type_code="preorder_not_delivered",
            title="Précommande payée, montre jamais livrée",
            text_="Commandit montre b précommande (10 jours) w khallast avance 45 DT 3al D17. "
            "Fatou 3 jem3at w ma wselt chay, w ma3adech yjawbou 3al messages.",
            kinds=[
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "montres.sousse.demo",
                        [
                            ("them", f"Précommande confirmée le {ordered:%d/%m/%Y}"),
                            ("them", "Avance 45 DT 3al D17, livraison 10 jours"),
                            ("me", "ok ba3thtlek el avance"),
                            ("me", "3 jem3at w mazelt ma wselt chay??"),
                        ],
                        time="09:12",
                    ),
                )
            ],
            amount="45.000",
            days_ago=days_ago,
            filed_ago=timedelta(minutes=40),
        )
        outcome = await fasttrack.analyze_claim(self.s, claim.id, self.crypto, wait=False)
        await self.s.refresh(claim)
        if outcome != "fast_tracked":
            reasons = (claim.ai_checks or {}).get("reasons")
            self.mismatches.append(f"fast-track: {outcome} ({reasons})")
            return
        self.fast_tracked = claim
        self.report.append(
            f"Fast-track: Montres Sousse claim under final review (confidence "
            f"{claim.ai_confidence:.2f}, deterministic checks, no external AI)"
        )
        self.cheat += [
            ("Step 14: fast-tracked claim waiting for final review", str(claim.id)),
            ("Step 14: the store's public lookup (tier under final review)", MONTRES),
        ]

    async def scene_public_disputes(self) -> None:
        """19. Public disputes (build map section 2): every claim against a store or a
        delivery company is a public, masked thread once published, in one of three states.
        Verified by a moderator: BestDeals, Chic, Mode Sfax (twice), ColisExpress (twice),
        their files masked by the moderator. Revue finale: the fast-tracked Montres Sousse
        claim (scene_fast_track). Non vérifié (this scene): a buyer in good standing files
        about Promo Nabeul; every required check passes (the store's handle is in her chat
        screenshot), but the amount she typed (the total with delivery) is not in the
        screenshot and her photo went through an editor (a sign, not a proof), so the
        confidence stays under the fast-track threshold: the claim goes public at once as
        "Non vérifié", weight 0, its photos waiting for a moderator's masking."""
        u = self.users
        claim = await self.claim(
            u["buyer_salma"],
            {"type": "profile", "value": PROMO},
            type_code="wrong_variant",
            title="Sweat commandé en L, reçu en S",
            text_="Commandit sweat noir taille L men el page, 79 DT w 7 DT livraison. "
            "Jani taille S. Ba3atht photo mta3 l'étiquette w ma jawbounich.",
            kinds=[
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "promo.nabeul.demo",
                        [
                            ("me", "sweat noir taille L dispo?"),
                            ("them", "ey L dispo, 79 DT + livraison 7 DT"),
                            ("me", "jani taille S, chnoua el 7al?"),
                        ],
                        time="18:41",
                    ),
                ),
                ("item_photo", art.edited(art.product_photo(23, "SWEAT S"), "Snapseed 2.21")),
            ],
            amount="86.000",
            days_ago=6,
            filed_ago=timedelta(minutes=12),
        )
        outcome = await fasttrack.analyze_claim(self.s, claim.id, self.crypto, wait=False)
        await self.s.refresh(claim)
        if outcome != "published_unverified":
            reasons = (claim.ai_checks or {}).get("reasons")
            self.mismatches.append(f"Non vérifié: {outcome} ({reasons})")
            return
        self.unverified = claim
        cases = {
            "Non vérifié (Promo Nabeul)": claim,
            "Revue finale (Montres Sousse)": getattr(self, "fast_tracked", None),
            "Vérifié (BestDeals)": self.c1,
            "Vérifié, résolu (Chic Store)": self.c5,
            "Vérifié, issue du modérateur (Mode Sfax)": self.c4,
            "Vérifié (ColisExpress)": self.unpaid,
        }
        self.report.append(
            "Public disputes: "
            + ", ".join(f"{c.case_number} {what}" for what, c in cases.items() if c is not None)
        )
        self.cheat += [
            (f"Step 19: public dispute, {what}", f"GET /api/v1/public/disputes/{c.case_number}")
            for what, c in cases.items()
            if c is not None
        ]
        self.cheat.append(("Step 19: the public disputes feed", "GET /api/v1/public/disputes"))

    async def scene_more_disputes(self) -> None:
        """19b. More public disputes, the way buyers write them here (Derja, French), against
        invented stores of every platform and the made-up delivery company: most stay "Non
        vérifié" (weight 0: no store's level moves), two are verified by a moderator. Each one
        passes the automatic checks: the store's handle is in the chat screenshot, the files the
        type asks for are there."""
        u = self.users
        made = []
        for row in MORE_DISPUTES:
            chat = art.chat_screenshot(row.handle, row.chat, row.time, variant=len(made) + 100)
            kinds = [("chat_screenshot", chat)]
            kinds += [(kind, data()) for kind, data in row.files]
            claim = await self.claim(
                u[f"buyer_{row.who}"],
                {"type": "profile", "value": row.url},
                type_code=row.type_code,
                title=row.title,
                text_=row.text,
                kinds=kinds,
                amount=row.amount,
                days_ago=row.days_ago,
                # waiting for a moderator: filed (and published, a minute later) in the last
                # 18 hours: the watcher counts a claim that waits longer than
                # ai_watch_backlog_hours, or a fast-tracked one longer than
                # ai_watch_final_review_hours (24), as a backlog; the margin covers the hours
                # between the seed and the demo
                filed_ago=(
                    timedelta(days=row.days_ago - 1, hours=2, minutes=17 + len(made))
                    if row.verify
                    else timedelta(hours=2 + 3 * len(made), minutes=7)
                ),
            )
            if row.verify:  # a moderator reviewed it: Vérifié
                await self.approve(claim)
                outcome = "verified"
            else:  # the automatic checks publish it: Non vérifié
                outcome = await fasttrack.analyze_claim(self.s, claim.id, self.crypto, wait=False)
            made.append((row.title, outcome))
        delayed = await self.delivery_claim(
            u["buyer_karim"],
            {"type": "carrier", "value": DEMO_CARRIER},
            "delivery_delay",
            "Colis bloqué 6 jours au dépôt de Sfax",
            "El suivi y9oul « au dépôt » men 6 ayyem. 3ayatt lel service client marrtin, "
            "9alouli ghodwa w ma jani chay.",
            [
                (
                    "tracking_screenshot",
                    art.tracking_screenshot("ColisExpress", "CE-4410", "Au dépôt de Sfax"),
                ),
            ],
            filed_ago=timedelta(hours=26, minutes=13),  # its own moment (no two claims share one)
        )
        await fasttrack.analyze_claim(self.s, delayed.id, self.crypto, wait=False)
        self.report.append(
            "More public disputes: "
            + ", ".join(f"{t} ({o})" for t, o in made)
            + ", ColisExpress delay"
        )

    async def scene_market(self) -> None:
        """20. The Marché (build map section 6): products of open stores (fashion with colours and
        sizes, cosmetics, furniture, a reconditioned phone), comments and one store answer that asks
        to be paid first (flagged), a waiting list for a sold-out basket, products shared in the
        category communities. Written by app/demo/market.py."""
        await build_market(self, {"chic_owner": CHIC, "mode_owner": MODE, "promo_owner": PROMO})
        # The directory (opt-in: a published trust card) holds both kinds of store side by side:
        # pages elsewhere ("Vérifiée") and the store born here ("Vérifiée sur TrustLinkTN").
        cards = TrustCardService(self.s, self.redis, self.crypto)
        for key in ("mode_owner", "darrayhana_owner", "safa_owner"):
            card = await cards.create(self.users[key], None)
            self.report.append(f"{key} trust card: {card_url(card.slug)}")

    async def scene_tickets(self) -> None:
        """23. Tickets to the moderators (build map section 7b): the six tickets of the settings
        drawing, three for buyer_amira and three for chic_owner, each with the platform's answer
        (written by app/demo/tickets.py through the real services)."""
        await build_tickets(self, {"chic": CHIC, "mode": MODE})

    async def scene_store_page(self) -> None:
        """24. The store page (build map section 8a, SPG-1…6): Chic Store's page with 3 pinned
        products and its own block order, a follower who asked to hear of new products, and a short
        name for every verified store (app/demo/store_page.py). The facts record, the reviews and
        the disputes it shows come from the scenes before."""
        await build_store_page(self, {"chic": CHIC, "mode": MODE})

    async def scene_profiles(self) -> None:
        """25. The buyer profile (build map section 8a, ACC-1 / ACC-2): Amira's line, tint and both
        switches on, Youssef's with both off, and the stores that looked at Amira ("Qui a regardé":
        Chic Store, Tech Monastir, Atelier Bois Sousse, and Tech Monastir's buyer check). Written by
        app/demo/profiles.py through the real services; after the Marché, it needs her orders."""
        await build_profiles(self)

    async def scene_account(self) -> None:
        """26. The account and its security (build map section 8b, ACC-3 / ACC-6): Amira's two
        devices signed in (an Android phone, an older laptop), the sign-in alert on and her
        e-mail still to confirm, so the settings page shows "compte protégé 3 sur 4"
        (app/demo/account.py)."""
        await build_account(self)

    async def scene_preferences(self) -> None:
        """27. Notification choices and saved addresses (build map section 8b, ACC-4 / ACC-5):
        Amira's two delivery addresses (Sfax default, Tunis) and her default word, her quiet hours
        22 h to 7 h and one group of notifications switched off (app/demo/preferences.py)."""
        await build_preferences(self)

    async def scene_saved(self) -> None:
        """28. The saved page (build map section 8c, SAV-1 / SAV-2): Amira keeps three products (the
        dress whose price dropped, the watch back in stock, a tray with a note), a post with a
        note, Chic Store, one public dispute that moved; two lists, "Cadeaux" and "Pour la
        maison" (app/demo/saved.py). After the Marché and the public disputes."""
        await build_saved(self)

    async def scene_saved_alerts(self) -> None:
        """29. The saved page's alerts and the store's extras (build map section 8c, SAV-3 /
        SAV-4): Amira's saved searches ("robe lin" with two new results), Chic Store's "Prix à
        suivre" (two Mode Sfax products, the jeans' price down) and the week's saves of its own
        products; the daily price alerts run once (app/demo/saved_alerts.py). After the Marché,
        it needs its products."""
        await build_saved_alerts(self)

    async def scene_store_settings(self) -> None:
        """31. A store's settings (build map section 8b-2, ACC-8): no store paused or closed (the
        presenter does it live); the morning summary runs once, so the stores with something
        waiting have it in the bell (app/demo/store_settings.py). After the orders and the
        questions."""
        await build_store_settings(self)

    async def scene_account_data(self) -> None:
        """30. Account data (build map section 8b-2, ACC-7): Amira hides the promo store's owner
        (its posts leave her feed); no copy of her data built in advance, no account being
        deleted (app/demo/account_data.py). After the community."""
        await build_account_data(self)

    async def scene_store_board(self) -> None:
        """33. Delivery board (build map DLV-4, section 9a): Chic Store's ColisExpress parcels, the
        cash waiting (one for more than 7 days) and paid back, one on the way to Gabès, a returned
        parcel not back yet and one that came back (app/demo/store_board.py). The reputation tab
        reads what the scenes before made."""
        await build_store_board(self, {"chic": CHIC})

    async def scene_store_today(self) -> None:
        """32. "Aujourd'hui" and the automatic rules (build map DSH-1, DSH-2, ACC-8, section 9a):
        Chic Store's queue holds every kind of task (orders to confirm and to ship, a "call
        before", a delivered order waiting for "how it went", a public dispute to answer), its
        rules are on (confirm at once, call before Gabès) and the Monday summary runs once
        (app/demo/store_today.py). After everything it reads."""
        await build_store_today(self, {"chic": CHIC}, art.edited)

    async def scene_store_analysis(self) -> None:
        """34. Analyse and Audience (build map DSH-4, DSH-5, section 9b): Chic Store's product
        views over 30 days and the 30 before (places, governorates, hours; the saved page and
        Tataouine are "moins de 5"), a few Marché searches, and its returned parcels with their
        fee and reason, two more to Gabès (app/demo/store_analysis.py). After the scenes that
        make its orders, saves, questions and posts."""
        await build_store_analysis(self, {"chic": CHIC})

    async def scene_store_market(self) -> None:
        """35. Marché tab, watch and stock (build map DSH-6, DSH-7, DSH-8, section 9b): three
        products of other stores close to Chic's (Mode Sfax's dress went under Chic's: the alert
        waits for the worker), Marché searches week by week (three find nothing), four readers
        waiting for the XL of Chic's dress, two followed stores, one scheduled product
        (app/demo/store_market.py). After the Marché, the saved page and the delivery scenes."""
        await build_store_market(self, {"chic": CHIC, "mode": MODE, "promo": PROMO})

    async def scene_bench(self) -> None:
        """36. The category bench (section 9c, B1 and B3): six invented stores of fashion with
        five finished Marché orders each over 60 days (reply times, delivery days, "comme sur la
        photo" answers) and two finished orders with an answer for Chic Store, so "Vous et votre
        catégorie" shows numbers (app/demo/bench.py). After every scene that reads Chic's
        numbers."""
        await build_bench(self, {"chic": CHIC})

    async def scene_reviews(self) -> None:
        """37. Reviews as drawn (section 9c, REV-1, E6): two reviews on Chic Store's bench orders,
        one with a checked photo and three useful votes, one "pas comme annoncé" with the store's
        answer and a photo waiting in the moderators' queue (app/demo/reviews.py). After the bench
        (it uses its two finished orders)."""
        await build_reviews(self, {"chic": CHIC})

    async def scene_drawn_gaps(self) -> None:
        """38. The last drawn gaps (section 9c, Part G): a FAQ proposal for Chic Store (three buyers
        asked the same), "Pour vous" ahead of "Récents" for Amira, a store's big card and Amira's
        mini line ("achat vérifié") in communities, an order taken on Facebook and a parcel photo
        on Chic's board, Amira's "Je ne serai pas là" on her shipped order (app/demo/drawn_gaps.py).
        After every scene it reads."""
        await build_drawn_gaps(self, {"chic": CHIC})

    async def scene_proofs(self) -> None:
        """39. The proof locker "Mes preuves" (project-context 14): Amira keeps the chat that
        confirmed a dress bought from an invented Instagram store, its listing and a note, before
        any problem; her Vérifier proofs of purchase show there too. Recordings are filmed live
        (app/demo/proofs.py). After every scene (it only adds)."""
        await build_proofs(self)

    def who(self, name: str) -> User:
        return self.users[WHO[name]]

    async def community_photo(self, media: MediaService, owner: User, data: bytes) -> uuid.UUID:
        """A picture uploaded the way the app does it: ticket, bytes to storage, complete."""
        ticket = await media.create_upload(owner, "image/jpeg", len(data))
        await asyncio.to_thread(
            self.s3.put_object,
            Bucket=self.bucket,
            Key=ticket.media.storage_key,
            Body=data,
            ContentType="image/jpeg",
        )
        return (await media.complete(owner, ticket.media.id)).id

    async def demo_post(self, posts: PostService, media: MediaService, spec: DemoPost) -> Post:
        author = self.who(spec.who)
        photos = [
            (art.real_photo(p) or art.product_photo(0, p.upper()))
            if isinstance(p, str)
            else art.product_photo(*p)
            for p in spec.photos
        ]
        if spec.reposted:
            photos = [art.reposted(data) for data in photos]
        store = self.stores[spec.who] if spec.kind == "store_post" else None
        post = await posts.create(
            author,
            PostInput(
                community=spec.community,
                kind=spec.kind,
                title=spec.title,
                body=spec.body,
                media_ids=[await self.community_photo(media, author, data) for data in photos],
                price=Decimal(spec.price) if spec.price else None,
                store_profile_id=store.id if store else None,
            ),
        )
        self.posts[spec.key] = post
        return post

    async def demo_talks(
        self,
        comments: CommentService,
        post: Post,
        talks: list[Talk],
        parent: Comment | None,
        made: list[tuple[Talk, Comment]],
    ) -> None:
        """Comments and their replies, depth first (made: in creation order)."""
        for t in talks:
            comment = await comments.create(
                self.who(t.who),
                post.id,
                t.body,
                parent_id=parent.id if parent else None,
                store_profile_id=self.stores[t.who].id if t.as_store else None,
            )
            made.append((t, comment))
            if t.key:
                self.talks[t.key] = comment
            await self.demo_talks(comments, post, t.replies, comment, made)

    async def spread_in_time(self, threads: dict[str, list[Comment]]) -> None:
        """Posts at their hours_ago, comments minutes apart after them (and their
        notifications with them), then scores again: the hot score depends on age."""
        now = datetime.now(UTC)
        weights = await load_weights(self.s)
        for spec in DEMO_POSTS:
            post, made = self.posts[spec.key], threads[spec.key]
            at = now - timedelta(hours=spec.hours_ago)
            step = min(timedelta(minutes=50), (now - at) / (len(made) + 1))
            post.created_at = post.last_activity_at = at
            for i, comment in enumerate(made, 1):
                comment.created_at = post.last_activity_at = at + step * i
                await self.s.execute(
                    update(Notification)
                    .where(Notification.payload["comment_id"].astext == str(comment.id))
                    .values(created_at=comment.created_at)
                )
            rescore_post(post, weights)
        await self.s.execute(update(Community).values(created_at=now - timedelta(days=120)))
        await self.s.flush()

    async def buyer_received(self, orders: OrderService, buyer: User, order: Order) -> None:
        """The buyer answered "received" on their order page."""
        await orders.mark_received(buyer, order_id=order.id)

    async def delivery_claim(
        self,
        reporter,
        target,
        type_code,
        title,
        text_,
        kinds,
        *,
        timeline=None,
        related=None,
        as_store=False,
        amount=None,
        filed_ago: timedelta = timedelta(days=8),
    ):
        ev_ids = [await self.evidence(reporter, k, data) for k, data in kinds]
        claim = await ClaimsService(self.s, self.redis, self.crypto).file_claim(
            reporter,
            title=title,
            type_code=type_code,
            direction="to_delivery",
            target_type=target["type"],
            target_value=target["value"],
            target_provider=None,
            platform=None,
            incident_date=date.today() - timedelta(days=9),
            amount=Decimal(amount) if amount else None,
            text=text_,
            evidence_ids=ev_ids,
            carrier_code=DEMO_CARRIER,
            as_store=as_store,
            timeline=timeline,
            related_claim_id=related,
        )
        await self.s.flush()
        self.filed_ago[claim.id] = filed_ago
        await self.forget_daily_limit(reporter.id)
        return claim

    # url, owner, name, tagline, type, categories, hashtags, tint, ships from, returns, days open
    OPEN_STORES = (
        (
            CHIC,
            "chic_owner",
            "Chic Store",
            "Robes et sacs choisis à Tunis, envoyés partout en Tunisie.",
            "resell",
            ["fashion"],
            ["robes", "sacs"],
            "terracotta",
            "tunis",
            "exchange_7d",
            118,
        ),
        (
            MODE,
            "mode_owner",
            "Mode Sfax",
            "Prêt-à-porter femme, petites séries, depuis Sfax.",
            "brand",
            ["fashion"],
            ["sfax", "mode"],
            "ocean",
            "sfax",
            "refund_7d",
            198,
        ),
        (
            PROMO,
            "promo_owner",
            "Promo Nabeul",
            "Bons prix sur la maison et la cuisine, à Nabeul.",
            "resell",
            ["home"],
            ["maison"],
            "olive",
            "nabeul",
            "exchange_7d",
            19,
        ),
    )

    async def scene_store_setup(self) -> None:
        """18. The new-store page (/setup, build map section 1): the verified stores selling in
        the demo are open with their details and delivery; Atelier Lin waits for its code (the
        lock), Nouveau Shop's screenshot is with a moderator (scene_live_queues), Jasmin Déco is
        verified and two of its four steps are done (the set-up and the live page)."""
        u = self.users
        now = datetime.now(UTC)
        for row in self.OPEN_STORES:
            url, key, name, tagline, kind, cats, tags, tint, ships, policy, days = row
            profile = await self.profile(url)
            opened = now - timedelta(days=days)
            self.s.add(
                StoreDetails(
                    profile_id=profile.id,
                    owner_user_id=u[key].id,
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
                )
            )
            self.s.add(
                StoreDelivery(
                    profile_id=profile.id,
                    ships_from_code=ships,
                    mode_codes=["carrier"],
                    fee_plan_code="flat",
                    flat_fee=Decimal("7.000"),
                    default_delay_days=2,
                )
            )

        atelier = await self.profile(ATELIER)
        code = new_code()
        self.s.add(
            OwnershipChallenge(
                user_id=u["atelier_owner"].id,
                profile_id=atelier.id,
                code=code,
                status="pending",
                method="bio_code",
                expires_at=now + timedelta(hours=40),
            )
        )

        jasmin = await self.verified_store(u["jasmin_owner"], JASMIN, days_ago=1)
        self.s.add(
            StoreDetails(
                profile_id=jasmin.id,
                owner_user_id=u["jasmin_owner"].id,
                name="Jasmin Déco",
                tagline="Coussins et nappes brodés à la main, à Sousse.",
                store_type_code="make",
                category_codes=["home"],
                hashtags=["faitmain", "sousse"],
                tint_code="prune",
            )
        )
        self.s.add(
            StoreDelivery(
                profile_id=jasmin.id,
                ships_from_code="sousse",
                mode_codes=["carrier", "pickup"],
                fee_plan_code="flat_south",
                flat_fee=Decimal("7.000"),
                south_fee=Decimal("9.000"),
                default_delay_days=3,
            )
        )
        await self.s.flush()
        self.cheat.append(("Step 18: /setup as atelier_owner, the code to place", code))
        self.cheat.append(("Step 18: /setup as jasmin_owner, 2 of 4 steps done", str(jasmin.id)))

    async def profile(self, url: str) -> Profile:
        ident, _ = await self.identity.add("profile", url, source="demo")
        return await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))

    async def snapshot(self, profile: Profile, photos: dict[str, bytes], profile_data=None):
        async def fetch(url: str) -> PageFetch:
            return PageFetch(
                result="ok",
                url=url,
                final_url=url,
                status=200,
                title="demo",
                description="demo store",
                text="x" * 300,
                html=b"<html></html>",
                screenshot=None,
                profile=profile_data,
                image_urls=list(photos),
            )

        async def download(url: str) -> bytes:
            return photos[url]

        svc = StoreCheckService(self.s, self.s3, self.bucket, self.crypto, fetch)
        await svc.snapshot_profile(profile)
        indexer = ImageIndexService(self.s, self.s3, self.bucket, self.crypto, download)
        from app.models.images import Image

        for image in list(
            await self.s.scalars(
                select(Image).where(Image.profile_id == profile.id, Image.status == "pending")
            )
        ):
            await indexer.index(image.id)

    async def order(
        self, orders: OrderService, owner: User, buyer_key: str, item: str, price: str
    ) -> Order:
        created = await orders.create(
            owner,
            store_url=None,
            buyer_phone=PHONES[buyer_key],
            items=[{"name": item, "qty": 1, "unit_price": price}],
            payment_method="cod",
            delivery_company="ColisExpress",
            tracking_number=None,
            city="Tunis",
            note=None,
            ip=None,
        )
        return created.order


def _step(item: tuple[str, str]) -> int:
    """Cheat sheet order: by demo-script step."""
    m = re.match(r"Step (\d+)", item[0])
    return int(m.group(1)) if m else 99


async def mark_guide_seen(session) -> int:
    """`--guide-seen`: every account of the demo has closed the guide "Premiers pas" ("Ne plus
    afficher"), so it never opens by itself (the e2e copy: its specs are not covered by the
    window). Without the flag no account has a row: the guide opens on each one's first visit.
    Returns the rows written."""
    result = await session.execute(
        text(
            "INSERT INTO user_guides (user_id, guide, status, dismissed_at) "
            "SELECT id, :guide, 'dismissed', now() FROM users "
            "ON CONFLICT (user_id, guide) DO NOTHING"
        ),
        {"guide": GUIDE_START},
    )
    return result.rowcount


# The cheat sheet's line about the guide (docs/contracts/guide.md "Demo seed").
GUIDE_OFF = (
    "Guide: opens on each account's first visit; turn it off: Système › Réglages › "  # noqa: RUF001
    "guide_auto_start = false, or 'Ne plus afficher'"
)
GUIDE_ASK = "it opens from the account menu (Guide de démarrage) or Paramètres › Aide"  # noqa: RUF001


async def main(
    admin_phones: list[str], moderator_phones: list[str], guide_seen: bool = False
) -> None:
    if hasattr(sys.stdout, "reconfigure"):  # accents and masked numbers in any console
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    settings = get_settings()
    # Pre-flight: without the image model the seed still works, but photo similarity
    # (stolen photos, step 6) would be missing from the demo.
    if not await asyncio.to_thread(embeddings.warm_up):
        print("WARNING: image model unavailable: run `uv run python -m app.services.embeddings`")
        print("         once while online, then re-run the seed.")
    redis = create_redis()
    s3 = create_s3_client()
    try:
        async with SessionLocal() as session:
            await session.execute(text(f"TRUNCATE {', '.join(DATA_TABLES)} CASCADE"))
            await redis.flushdb()
            seeder = Seeder(
                session, redis, s3, settings.s3_bucket_evidence, create_s3_client(public=True)
            )
            report = await seeder.run(admin_phones, moderator_phones)
            # Nothing should run in the background for demo data (no real fetches, no messages).
            await session.execute(text("TRUNCATE outbox"))
            await build_moderation(seeder)  # every staff queue holds a few items (slice 10)
            await seeder.live_claim_kit()  # the files of the live claim (step 23)
            guide_rows = await mark_guide_seen(session) if guide_seen else 0
            await session.commit()
    finally:
        await redis.aclose()
        await engine.dispose()

    print("\nDemo data ready.\n")
    print("Accounts (sign in with the number; the code is in the backend log):")
    for p in PERSONAS:
        if p.role:
            print(f"  {p.key:17} {p.phone:12} {p.label}")
    print("Numbers without an account:")
    for p in PERSONAS:
        if not p.role:
            print(f"  {p.key:17} {p.phone:12} {p.label}")
    print("\nStores: chic.store.demo (Instagram), bestdeals.tn.demo (TikTok, ex bestdeals.demo),")
    print("        mode.sfax.demo (Facebook), electro.bizerte.demo (Facebook, unverified),")
    print("        promo.nabeul.demo (Facebook, verified, reposts a Chic photo in Fashion),")
    print("        montres.sousse.demo (Instagram, a fast-tracked claim under final review)")
    print("        dar.rayhana.demo, atelier.bois.sousse.demo, tech.monastir.demo (Marché stores)")
    print("        nour.boutique.demo, dar.yasmine.demo, souk.mode.tunis.demo, maison.lina.demo,")
    print("        atelier.salwa.demo, chez.hana.demo (fashion stores of the category bench)")
    print("Communities:", ", ".join(slug for slug, *_ in COMMUNITIES))
    for line in report:
        print(" -", line)
    print("\nCheat sheet (ids for docs/demo-script.md):")
    for what, value in sorted(seeder.cheat, key=_step):
        print(f"  {what}:\n      {value}")
    if guide_seen:
        print(f"\nGuide: closed for the {guide_rows} demo accounts (--guide-seen); {GUIDE_ASK}")
    else:
        print(f"\n{GUIDE_OFF}")
    if seeder.mismatches:
        print("\nWARNING: the demo world differs from docs/demo-script.md:")
        for line in seeder.mismatches:
            print("  -", line)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(prog="app.demo.seed")
    parser.add_argument("--yes-wipe", action="store_true", help="required: wipes all data")
    parser.add_argument(
        "--admin-phone", action="append", default=[], help="a number made admin (repeatable)"
    )
    parser.add_argument(
        "--moderator-phone",
        action="append",
        default=[],
        help="a number made moderator (repeatable)",
    )
    parser.add_argument(
        "--guide-seen",
        action="store_true",
        help='every account has closed the guide "Premiers pas" (the e2e copy)',
    )
    args = parser.parse_args()
    if not args.yes_wipe:
        parser.error("this wipes all data; run again with --yes-wipe")
    asyncio.run(main(args.admin_phone, args.moderator_phone, args.guide_seen))
