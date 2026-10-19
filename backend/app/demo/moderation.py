import asyncio
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, func, select, update

from app.api.v1.product_schemas import ProductCreateIn, ProductFactIn, ProductVariantIn
from app.api.v1.ticket_schemas import TicketIn
from app.core.config import get_settings
from app.core.rate_limit import counter_key
from app.core.tz import TUNIS, tunis_today
from app.demo import art
from app.demo.bench import _account
from app.demo.market import BOIS, DEMO_PRODUCTS, RAYHANA, TECH
from app.demo.market_orders import happening_at as order_events_at
from app.demo.personas import DEMO_PASSWORD, PHONES
from app.demo.tickets import happening_at
from app.models.ai import AiPrediction, WatcherAlert
from app.models.catalogue import Product, ProductComment, ProductEvent
from app.models.claims import Claim, Evidence, Redaction
from app.models.commerce import Order, StoreRating
from app.models.community import Comment, CommunityProposal, ContentReport, Post
from app.models.credibility import TrustScore
from app.models.identity import IdentifierEdge, IdentifierLink
from app.models.images import Notification
from app.models.messaging import ConversationMessage, Ticket, TicketMessage
from app.models.ownership import OwnershipChallenge
from app.models.system import BuyerCheckFlag, Lookup, OutboxJob
from app.models.users import User
from app.services.account_data.deletion import DeletionService
from app.services.ai import derja, name_masks, watcher
from app.services.appeals import AppealService
from app.services.buyer_reports import flags as buyer_check_flags
from app.services.catalogue.cards import MarketCards
from app.services.catalogue.comments import ProductCommentService
from app.services.catalogue.photos import ProductPhotoService
from app.services.catalogue.products import ProductService
from app.services.claims import ClaimsService
from app.services.community.comments import CommentService
from app.services.community.media import MediaService
from app.services.community.moderation import ContentModerationService
from app.services.community.posts import PostInput, PostService
from app.services.community.present import Presenter
from app.services.community.proposals import ProposalService
from app.services.community.ranking import load_weights, rescore_post
from app.services.conversations.service import ConversationService
from app.services.credibility import apply_claim_closed
from app.services.evidence import EvidenceService
from app.services.evidence_processing import process_evidence
from app.services.identity.evidence_links import candidates, propose_for_claim
from app.services.lookup import LookupService
from app.services.market_orders.checkout import CheckoutService, DeliveryRequest, LineRequest
from app.services.market_orders.store import StoreOrderService
from app.services.moderation import ModerationService
from app.services.outbox import MAX_ATTEMPTS
from app.services.outcomes import OutcomeService
from app.services.ownership import OwnershipService, new_code
from app.services.ratings import RatingService
from app.services.reporter_masks import Box, ReporterMaskService
from app.services.reviews.write import ReviewWriter
from app.services.sanctions import SanctionService
from app.services.threads import ThreadService
from app.services.tickets.filing import TicketFiling
from app.services.tickets.staff import TicketStaff
from app.services.tickets.targets import carrier_ref_id
from app.services.trust_score import SIDES, TOP_TIER, TrustScoreService

GADGET = "https://www.tiktok.com/@gadget.house.demo"
SPORT = "https://www.facebook.com/sport.zone.demo"
BIJOUX = "https://www.instagram.com/bijoux.lina.demo/"
BEAUTE = "https://www.instagram.com/beaute.corner.demo/"
PETITS = "https://www.facebook.com/petits.pas.demo"
MODE = "https://www.facebook.com/mode.sfax.demo"
DEMO_CARRIER = "colisexpress"

ACCOUNTS = [
    ("mod_hamza", "21 820 201", "hamza.t", "Hamza T.", "buyer"),
    ("mod_gadget_owner", "56 720 140", "nabil.h", "Nabil H.", "store"),
    ("mod_bijoux_owner", "54 730 150", "lina.b", "Lina B.", "store"),
    ("mod_olfa", "21 850 230", "olfa.g", "Olfa G.", "buyer"),
]
DELETED_ACCOUNT = ("mod_deleted", "21 840 220", "rania.s", "Rania S.", "buyer")
DELETION_ASKED_DAYS, DELETION_DONE_DAYS = 24, 10

BIJOUX_MORE_LINES = [
    ("them", "WhatsApp : 58 730 412"),
    ("them", "facebook.com/lina.bijoux.demo"),
    ("them", "Promos : @lina.bijoux.promo.demo"),
]
BIJOUX_FOUND = [
    ("phone", "+21658730412"),
    ("profile", "https://www.facebook.com/lina.bijoux.demo"),
    ("profile", "https://www.instagram.com/lina.bijoux.promo.demo/"),
]

VITRINE = "https://www.facebook.com/vitrine.express.demo"
VITRINE_OWNER = ("mod_vitrine_owner", "56 740 160", "sami.v", "Sami V.", "store")
VITRINE_CHECKS = 28

LEILA, WAFA = "bench_buyer_1", "bench_buyer_3"


def ago(**kw) -> datetime:
    return datetime.now(UTC) - timedelta(**kw)


@dataclass
class ModClaim:
    key: str
    reporter: str
    store: str
    stage: str
    type_code: str | None
    title: str
    text: str
    amount: str | None
    incident_days: int
    filed_ago: timedelta
    masks: list[tuple[float, float, float, float]] = field(default_factory=list)
    asked_by: str = ""
    ask: str = ""
    answer_by: str = ""
    answer: str = ""


MOD_CLAIMS = [
    ModClaim(
        "gadget_earbuds",
        "buyer_karim",
        GADGET,
        "score",
        "paid_not_received",
        "Écouteurs payés par avance, rien reçu",
        "Commandit écouteurs sans fil men el live TikTok, khallast avance 45 DT 3al D17. 9alouli "
        "48 h, fat 8 jours w ma jani chay, w ma3adech yjawbou.",
        "45.000",
        10,
        timedelta(days=8, hours=3),
    ),
    ModClaim(
        "gadget_watch",
        "buyer_salma",
        GADGET,
        "score",
        "paid_not_received",
        "Montre connectée : avance envoyée, plus de réponse",
        "Khallast 60 DT avance 3al Flouci l montre connectée. Ba3d el paiement ma3adech "
        "ywaj3ou 3al messages.",
        "60.000",
        8,
        timedelta(days=6, hours=7),
    ),
    ModClaim(
        "sport_tracksuit",
        "buyer_ines",
        SPORT,
        "score",
        "paid_not_received",
        "Survêtement payé d'avance, jamais livré",
        "Survêtement taille M, 85 DT payés d'avance par virement. La page a confirmé l'envoi il y "
        "a 9 jours : aucun colis, aucun numéro de suivi.",
        "85.000",
        11,
        timedelta(days=9, hours=2),
    ),
    ModClaim(
        "sport_boots",
        WAFA,
        SPORT,
        "score",
        "paid_not_received",
        "Crampons payés, colis jamais arrivé",
        "Crampons pointure 42, 120 DT payés d'avance sur D17. Ni colis ni réponse depuis une "
        "semaine.",
        "120.000",
        7,
        timedelta(days=5, hours=4),
    ),
    ModClaim(
        "sport_size",
        "buyer_karim",
        SPORT,
        "assigned",
        "wrong_variant",
        "Chaussures reçues en 41 au lieu de 43",
        "Commandit sabbat foot pointure 43, jatni 41. Ba3atht taswira mta3 el boîte w ma "
        "jawbounich.",
        "70.000",
        3,
        timedelta(hours=7),
    ),
    ModClaim(
        "bijoux_bracelet",
        "buyer_ines",
        BIJOUX,
        "assigned",
        None,
        "Bracelet doré noirci après une semaine",
        "Bracelet annoncé plaqué or, qui ne noircit pas. Après une semaine il est noir. La "
        "boutique répond : pas de retour sur les bijoux.",
        "39.000",
        9,
        timedelta(hours=5),
        masks=[(0.2167, 0.3104, 0.7537, 0.0729), (0.3611, 0.3979, 0.6093, 0.0458)],
    ),
    ModClaim(
        "hamza_necklace",
        "mod_hamza",
        BIJOUX,
        "reused",
        None,
        "Collier payé 30 DT, rien reçu",
        "J'ai payé 30 DT d'avance par D17 pour un collier. Aucun envoi depuis.",
        "30.000",
        5,
        timedelta(days=3, hours=1),
    ),
    ModClaim(
        "hamza_cap",
        "mod_hamza",
        SPORT,
        "reused",
        None,
        "Casquette payée 30 DT, jamais envoyée",
        "Avance de 30 DT par D17 pour une casquette, pas de colis depuis.",
        "30.000",
        4,
        timedelta(hours=50),
    ),
    ModClaim(
        "petits_sole",
        "buyer_mehdi",
        PETITS,
        "requested",
        None,
        "Chaussures enfant : semelle décollée à la réception",
        "Sabbat sghar pointure 28, el semelle mfakka kif wsolt. Taswira mta3 el sabbat.",
        "55.000",
        6,
        timedelta(hours=20),
        asked_by="moderator2",
        ask="Ajoutez la capture de l'annonce ou de la conversation qui montre la boutique et la "
        "date de la commande.",
    ),
    ModClaim(
        "beaute_seal",
        "buyer_youssef",
        BEAUTE,
        "requested",
        None,
        "Parfum reçu sans film ni scellé",
        "Le parfum est arrivé sans film plastique, la boîte était déjà ouverte.",
        "48.000",
        4,
        timedelta(hours=30),
        asked_by="moderator",
        ask="Ajoutez la conversation avec la boutique ou le reçu : la photo seule ne montre pas "
        "de quelle boutique vient le parfum.",
    ),
    ModClaim(
        "tech_battery",
        "buyer_mehdi",
        TECH,
        "answered",
        None,
        "Téléphone reconditionné : batterie à 71 %, annoncée à 92 %",
        "La fiche et la réponse de la boutique disent batterie testée à 92 %. Les réglages du "
        "téléphone affichent 71 % de capacité dès la réception.",
        "890.000",
        12,
        timedelta(days=6, hours=5),
        answer_by="techmonastir_owner",
        answer="Le test fait avant l'envoi affichait 92 % (photo de l'écran de test, même numéro "
        "de série). Nous proposons de vérifier le téléphone à la boutique de Monastir.",
    ),
    ModClaim(
        "bois_leg",
        LEILA,
        BOIS,
        "answered",
        None,
        "Table basse livrée avec un pied fissuré",
        "La table est arrivée avec un pied fendu sur 10 cm. Photo prise à l'ouverture du colis, "
        "devant le livreur.",
        "240.000",
        8,
        timedelta(days=4, hours=6),
        answer_by="boissousse_owner",
        answer="La table a été photographiée emballée avant l'envoi, sans fissure ; le bon "
        "ColisExpress note un choc pendant le transport. Nous proposons un pied de remplacement.",
    ),
    ModClaim(
        "rayhana_date",
        "buyer_karim",
        RAYHANA,
        "decided",
        None,
        "Crème reçue avec une date d'expiration dépassée",
        "El crème wsoltni, el date 3al pot 03/2025. Ba3atht taswira lel page w 9alouli mouch "
        "mte3hom.",
        "34.000",
        14,
        timedelta(days=9, hours=4),
        answer_by="darrayhana_owner",
        answer="Toutes les crèmes du lot envoyé portent 03/2028 (photo du lot). La date 03/2025 "
        "n'existe pas dans nos stocks.",
    ),
]
OUTCOME_REASON = (
    "La photo du lot fournie par la boutique montre 03/2028 ; la photo du client ne montre pas le "
    "pot entier, la date n'y est pas lisible."
)
APPEAL_TEXT = (
    "J'ai une photo du fond du pot où la date 03/2025 est imprimée avec le numéro de lot. Je peux "
    "l'envoyer."
)
REUSED_RECEIPT = ("D17", "30.000", "D17-88412")


def pictures(key: str) -> list[tuple[str, bytes]]:
    chat = art.chat_screenshot
    files: dict[str, list[tuple[str, bytes]]] = {
        "gadget_earbuds": [
            ("payment_receipt", art.receipt_photo("D17", "45.000", "D17-60231")),
            (
                "chat_screenshot",
                chat(
                    "gadget.house.demo",
                    [
                        ("them", "Avance 45 DT 3al D17 w nab3thou ghodwa"),
                        ("me", "ba3thtlek el avance"),
                        ("me", "8 jours w mazelt ma wselt chay"),
                    ],
                    time="10:14",
                ),
            ),
        ],
        "gadget_watch": [
            ("payment_receipt", art.receipt_photo("Flouci", "60.000", "FL-30577")),
            (
                "chat_screenshot",
                chat(
                    "gadget.house.demo",
                    [
                        ("them", "Montre connectée 120 DT, avance 60 DT"),
                        ("me", "c bon khallast"),
                        ("me", "wa9tech tosel ?"),
                    ],
                    time="16:40",
                ),
            ),
        ],
        "sport_tracksuit": [
            ("payment_receipt", art.receipt_photo("Virement", "85.000", "VIR-11872")),
            (
                "chat_screenshot",
                chat(
                    "sport.zone.demo",
                    [
                        ("them", "Paiement d'avance obligatoire, envoi sous 48 h"),
                        ("me", "Virement fait"),
                        ("them", "Colis envoyé"),
                    ],
                    time="11:02",
                ),
            ),
        ],
        "sport_boots": [
            ("payment_receipt", art.receipt_photo("D17", "120.000", "D17-73410")),
            (
                "chat_screenshot",
                chat(
                    "sport.zone.demo",
                    [
                        ("me", "Crampons 42 dispo ?"),
                        ("them", "Oui, avance 120 DT sur D17"),
                        ("me", "Payé, j'attends le suivi"),
                    ],
                    time="20:31",
                ),
            ),
        ],
        "sport_size": [
            ("item_photo", art.product_photo(32, "POINTURE 41")),
            (
                "chat_screenshot",
                chat(
                    "sport.zone.demo",
                    [
                        ("me", "sabbat foot 43 svp"),
                        ("them", "Bonjour Karim, 43 noté : 70 DT"),
                        ("me", "jatni 41 !"),
                    ],
                    time="09:47",
                ),
            ),
        ],
        "bijoux_bracelet": [
            (
                "chat_screenshot",
                chat(
                    "bijoux.lina.demo",
                    [
                        ("me", "Bonjour, le bracelet doré est dispo ?"),
                        ("them", "Oui 39 DT, plaqué or, ne noircit pas"),
                        ("me", "Ines K., 14 rue de Marseille, Sousse"),
                        ("me", "Mon numéro : 26 510 105"),
                        ("them", "Envoyé, paiement à la livraison"),
                        ("me", "Il a noirci en une semaine"),
                        ("them", "Pas de retour sur les bijoux"),
                        *BIJOUX_MORE_LINES,
                    ],
                    time="18:22",
                ),
            ),
            ("item_photo", art.product_photo(33, "BRACELET")),
        ],
        "hamza_necklace": [("payment_receipt", art.receipt_photo(*REUSED_RECEIPT))],
        "hamza_cap": [("payment_receipt", art.receipt_photo(*REUSED_RECEIPT))],
        "petits_sole": [("item_photo", art.product_photo(34, "SEMELLE"))],
        "beaute_seal": [("item_photo", art.product_photo(35, "BOITE OUVERTE"))],
        "tech_battery": [
            ("item_photo", art.product_photo(36, "BATTERIE 71 %")),
            (
                "chat_screenshot",
                chat(
                    "tech.monastir.demo",
                    [
                        ("me", "La batterie tient combien ?"),
                        ("them", "Batterie testée à 92 %"),
                        ("me", "Le téléphone affiche 71 %"),
                    ],
                    time="13:05",
                ),
            ),
        ],
        "bois_leg": [
            ("item_photo", art.product_photo(38, "PIED FENDU")),
            (
                "chat_screenshot",
                chat(
                    "atelier.bois.sousse.demo",
                    [("me", "Le pied est fendu à la livraison"), ("them", "Envoyez une photo svp")],
                    time="17:26",
                ),
            ),
        ],
        "rayhana_date": [
            ("item_photo", art.product_photo(40, "EXP 03/2025")),
            (
                "chat_screenshot",
                chat(
                    "dar.rayhana.demo",
                    [("me", "El date fatet !"), ("them", "Mouch mte3na, el lot 2028")],
                    time="12:18",
                ),
            ),
        ],
    }
    return files[key]


def answer_files(key: str) -> list[tuple[str, bytes]]:
    return {
        "tech_battery": [("item_photo", art.product_photo(37, "TEST 92 %"))],
        "bois_leg": [("item_photo", art.product_photo(39, "TABLE EMBALLEE"))],
        "rayhana_date": [("item_photo", art.product_photo(41, "LOT 03/2028"))],
    }[key]


@dataclass
class ModTicket:
    number: str
    author: str
    subject: str
    reason: str
    body: str
    hours_ago: float
    target: tuple[str, str] | None = None
    proofs: list[str] = field(default_factory=list)
    assign: str = ""
    answer: str = ""


MOD_TICKETS = [
    ModTicket(
        "T-2052",
        "buyer_ines",
        "delivery",
        "delivery_extra_money",
        "Le livreur ColisExpress a demandé 5 DT de plus que le montant écrit sur le bon pour me "
        "remettre le colis.",
        5,
        target=("delivery", DEMO_CARRIER),
        proofs=["tracking_screenshot"],
    ),
    ModTicket(
        "T-2053",
        "buyer_youssef",
        "post",
        "post_accusation",
        "Cette publication accuse une boutique nommée ; ce n'est pas une réclamation avec des "
        "preuves.",
        2,
        target=("post", "gadget_post"),
    ),
    ModTicket(
        "T-2049",
        "techmonastir_owner",
        "account",
        "account_sign_in",
        "Je ne reçois plus le code SMS sur le numéro professionnel depuis hier soir.",
        26,
        assign="moderator",
        answer="Nous vérifions l'envoi des SMS vers votre opérateur. En attendant, connectez-vous "
        "avec votre e-mail et votre mot de passe.",
    ),
    ModTicket(
        "T-2047",
        "buyer_karim",
        "idea",
        "idea_translation",
        "En arabe, le bouton pour enregistrer une recherche du Marché est encore écrit en "
        "français.",
        40,
        assign="moderator2",
    ),
    ModTicket(
        "T-2054",
        "mod_olfa",
        "message",
        "message_pay_first",
        "Dans la conversation de ma commande, la boutique demande 20 DT d'avance par D17 avant "
        "d'envoyer la veste, sinon elle annule la commande.",
        26,
        target=("message", "mode_pay_first"),
    ),
    ModTicket(
        "T-2055",
        "buyer_salma",
        "account",
        "account_change_number",
        "Mon opérateur m'a donné une nouvelle ligne, le 21 840 220. Pour changer de numéro dans "
        "Paramètres, l'application répond que ce numéro appartenait à un compte supprimé.",
        20,
    ),
]


@dataclass
class OrderTalk:
    key: str
    buyer: str
    store: str
    product: str
    options: dict[str, str]
    delivery: DeliveryRequest
    placed: float
    confirmed: float
    says: list[tuple[str, float, str]]
    reported: int
    pay_first: bool = False


ORDER_TALKS = [
    OrderTalk(
        "mode_pay_first",
        "mod_olfa",
        "mode_owner",
        "veste",
        {"size_clothes": "m"},
        DeliveryRequest(
            mode="carrier",
            governorate="sfax",
            city="Sfax",
            address="Rue des Jasmins 12, Sfax Ville",
            recipient="Olfa G.",
        ),
        placed=31,
        confirmed=29,
        says=[
            (
                "store",
                28,
                "Bonjour, votre commande est confirmée. Pour l'envoyer, payez d'avance 20 DT par "
                "D17 avant ce soir, sinon nous l'annulons.",
            ),
            (
                "buyer",
                27.5,
                "Sur le Marché, on paie à la livraison. Je paierai la veste au livreur.",
            ),
        ],
        reported=0,
        pay_first=True,
    ),
]

PROPOSALS = [
    (
        "buyer_ines",
        "Bébé et enfants",
        "Vêtements, poussettes, sièges auto : tailles, sécurité et bons plans entre parents.",
        "Les questions sur les tailles des enfants se perdent dans Mode.",
        30,
    ),
    (
        "buyer_mehdi",
        "Jeux vidéo",
        "Consoles, manettes et jeux : neuf ou d'occasion, compatibilité, garantie.",
        "Les annonces de consoles d'occasion se multiplient sur TikTok.",
        52,
    ),
    (
        "buyer_salma",
        "Mariage",
        "Tenues, accessoires et cadeaux de mariage : délais de couture, location, retours.",
        "",
        8,
    ),
]


@dataclass
class ReviewProduct:
    owner: str
    category: str
    type_code: str
    name: str
    description: str
    price: str
    stock: int
    facts: list[tuple[str, str, str]]
    hashtags: list[str]
    photo: Callable[[], bytes]
    hours_ago: float


REVIEW_PRODUCTS = [
    ReviewProduct(
        "darrayhana_owner",
        "beauty",
        "perfume",
        "Parfum solide au jasmin",
        "Baume parfumé au jasmin en pot de verre de 15 g, à la cire d'abeille.",
        "24.000",
        20,
        [
            ("weight_volume", "Contenance", "15 g"),
            ("origin", "Origine", "fait en Tunisie"),
            ("expiry", "Date d'expiration", "2028-01-31"),
        ],
        ["parfum", "jasmin"],
        lambda: art.own_shot(art.real_photo("creme") or b"", crop=0.12, mirror=True, warmth=10),
        6,
    ),
    ReviewProduct(
        "darrayhana_owner",
        "food_craft",
        "olive_oil",
        "Huile d'olive de première pression, 1 L",
        "Huile d'olive extra vierge pressée à froid au Cap Bon, récolte de cette année.",
        "32.000",
        15,
        [
            ("weight_volume", "Contenance", "1 L"),
            ("origin", "Origine", "Cap Bon"),
            ("expiry", "Date d'expiration", "2027-12-31"),
        ],
        ["huile", "olive"],
        lambda: (
            art.real_photo("huile_olive")
            or art.studio_bottle(["Huile d'olive", "extra vierge", "Cap Bon", "1 L"])
        ),
        3,
    ),
]

PENDING_TERMS = [
    {
        "term": "fasa5li",
        "normalized": "fasa5",
        "meaning": "cancelled (my order) / a annulé",
        "category": "order",
    },
    {
        "term": "mfakka",
        "normalized": "mfakka",
        "meaning": "come off, unglued / décollé",
        "category": "product",
    },
    {
        "term": "mcha9ga",
        "normalized": "mcha9ga",
        "meaning": "torn / déchiré",
        "category": "product",
    },
]


@dataclass
class World:
    seeder: object
    filed_ago: dict[uuid.UUID, timedelta] = field(default_factory=dict)
    claims: dict[str, Claim] = field(default_factory=dict)
    windows: dict[uuid.UUID, timedelta] = field(default_factory=dict)
    posts: dict[str, Post] = field(default_factory=dict)
    messages: dict[str, ConversationMessage] = field(default_factory=dict)
    tickets: dict[str, uuid.UUID] = field(default_factory=dict)
    cheat: list[tuple[str, str]] = field(default_factory=list)

    @property
    def s(self):
        return self.seeder.s

    def user(self, key: str) -> User:
        return self.seeder.users[key]


async def build_moderation(seeder) -> None:
    w = World(seeder)
    s = w.s
    jobs_before = set(await s.scalars(select(OutboxJob.id)))
    for key, phone, nick, name, kind in ACCOUNTS:
        await _account(seeder, key, phone, nick, name, kind)
        await s.execute(
            update(User).where(User.id == seeder.users[key].id).values(created_at=ago(days=60))
        )

    await _claims(w)
    await _name_boxes(w)
    await _appeal_outcome(w)
    await _sanctions(w)
    await _deleted_account(w)
    await _stores_to_verify(w)
    await _identity_suggestions(w)
    await _flagged_store(w)
    await _community(w)
    await _comment_before_its_report(w)
    await _order_talks(w)
    await _tickets(w)
    await _proposals(w)
    await _market(w)
    await _products_in_review(w)
    await _ratings_and_photos(w)
    await derja.suggest_terms(s, PENDING_TERMS)
    await _jobs(w, jobs_before)
    await watcher.run(s)
    await s.flush()

    open_alerts = await s.scalar(
        select(func.count()).select_from(WatcherAlert).where(WatcherAlert.resolved_at.is_(None))
    )
    seeder.report.append(
        "Moderators' day: claims assigned, reused receipt, evidence asked, answered, appealed, a "
        "suggested name box; 2 top tiers to confirm, 3 stores to verify, 2 appeals for "
        "`moderator`, a lifted and an active sanction, a deleted account whose number can be "
        f"freed, {len(MOD_TICKETS)} more tickets (one about an order message to remove), "
        f"community and Marché reports, {open_alerts} open watcher alerts, a failing and a "
        "parked job"
    )
    seeder.cheat += w.cheat


async def _file(w: World, spec: ModClaim) -> Claim:
    seeder, s = w.seeder, w.s
    reporter = w.user(spec.reporter)
    if spec.stage == "reused":
        ev_ids = [await _upload(w, reporter, k, data) for k, data in pictures(spec.key)]
    else:
        ev_ids = [await seeder.evidence(reporter, k, data) for k, data in pictures(spec.key)]
    if spec.masks:
        await ReporterMaskService(s).set_boxes(reporter, ev_ids[0], [Box(*m) for m in spec.masks])
    claim = await ClaimsService(s, seeder.redis, seeder.crypto).file_claim(
        reporter,
        title=spec.title,
        type_code=spec.type_code,
        direction=None,
        target_type="profile",
        target_value=spec.store,
        target_provider=None,
        platform=None,
        incident_date=date.today() - timedelta(days=spec.incident_days),
        amount=Decimal(spec.amount) if spec.amount else None,
        text=spec.text,
        evidence_ids=ev_ids,
        order_id=None,
    )
    await s.flush()
    seeder.evidence_of[claim.id] = ev_ids
    await seeder.forget_daily_limit(reporter.id)
    w.filed_ago[claim.id] = spec.filed_ago
    w.claims[spec.key] = claim
    return claim


async def _upload(w: World, user: User, kind: str, data: bytes) -> uuid.UUID:
    seeder = w.seeder
    svc = EvidenceService(w.s, seeder.redis, seeder.s3, seeder.s3_public, seeder.bucket)
    ticket = await svc.create_upload(user.id, kind, "image/jpeg", len(data))
    await asyncio.to_thread(
        seeder.s3.put_object,
        Bucket=seeder.bucket,
        Key=ticket.evidence.storage_key,
        Body=data,
        ContentType="image/jpeg",
    )
    ev = await svc.complete(user.id, ticket.evidence.id)
    await process_evidence(w.s, seeder.s3, seeder.bucket, ev.id)
    return ev.id


async def _claims(w: World) -> None:
    seeder, s = w.seeder, w.s
    moderation = ModerationService(s, seeder.crypto, seeder.redaction)
    threads = ThreadService(s, seeder.redis, seeder.crypto)
    for spec in MOD_CLAIMS:
        claim = await _file(w, spec)
        if spec.stage in ("score", "answered", "decided"):
            await seeder.approve(claim)
            await s.refresh(claim)
            w.windows[claim.id] = claim.response_deadline - claim.reviewed_at
        if spec.answer_by:
            owner = w.user(spec.answer_by)
            proofs = [await seeder.evidence(owner, k, d) for k, d in answer_files(spec.key)]
            await threads.add_entry(owner, claim.id, "response", spec.answer, proofs)
        if spec.stage == "decided":
            await OutcomeService(s).set_by_moderator(
                w.user("moderator2"), claim.id, "contradicted", OUTCOME_REASON
            )
            await apply_claim_closed(s, seeder.redis, claim.id)
        if spec.stage == "requested":
            await moderation.request_evidence(w.user(spec.asked_by), claim.id, spec.ask)
        if spec.stage == "assigned":
            await moderation.open_case(w.user("moderator"), claim.id)
    await s.flush()

    earlier = seeder.filed_ago
    seeder.filed_ago = w.filed_ago
    try:
        await seeder.backdate_claims()
    finally:
        seeder.filed_ago = {**earlier, **w.filed_ago}
    for claim_id, window in w.windows.items():
        await s.execute(
            update(Claim)
            .where(Claim.id == claim_id, Claim.status.in_(("awaiting_response", "disputed")))
            .values(response_deadline=Claim.reviewed_at + window)
            .execution_options(synchronize_session=False)
        )
    scores = TrustScoreService(s)
    for spec in MOD_CLAIMS:
        if spec.stage in ("score", "answered", "decided"):
            await scores.recompute_for_claim(w.claims[spec.key].id)
    for spec in MOD_CLAIMS:
        await s.refresh(w.claims[spec.key])
    for key, name in (("gadget_earbuds", "Gadget House"), ("sport_tracksuit", "Sport Zone")):
        proposed = await _proposed_tier(w, w.claims[key])
        if proposed != TOP_TIER:
            seeder.mismatches.append(f"moderation: {name} top tier to confirm, got {proposed}")
    c = w.claims
    w.cheat += [
        (
            "Moderator scene M1: claims assigned to `moderator`",
            "GET /api/v1/moderation/claims?mine=true",
        ),
        ("Moderator scene M1: the claim with the buyer's own masks", str(c["bijoux_bracelet"].id)),
        ("Moderator scene M2: a claim with a reused receipt (hamza.t)", str(c["hamza_cap"].id)),
        ("Moderator scene M3: evidence asked (moderator2)", str(c["petits_sole"].id)),
        ("Moderator scene M4: Tech Monastir answered (disputed)", str(c["tech_battery"].id)),
        ("Moderator scene M4: Atelier Bois Sousse answered (disputed)", str(c["bois_leg"].id)),
    ]


async def _proposed_tier(w: World, claim: Claim) -> str | None:
    return await w.s.scalar(
        select(TrustScore.proposed_tier)
        .join(IdentifierLink, IdentifierLink.cluster_id == TrustScore.cluster_id)
        .where(
            IdentifierLink.identifier_id == claim.target_identifier_id,
            IdentifierLink.removed_at.is_(None),
            TrustScore.side == SIDES[claim.direction],
        )
    )


async def _name_boxes(w: World) -> None:
    seeder, s = w.seeder, w.s
    for spec in MOD_CLAIMS:
        claim = w.claims[spec.key]
        try:
            async with s.begin_nested():
                await name_masks.propose_for_claim(s, claim, seeder.crypto)
        except Exception as exc:
            seeder.mismatches.append(f"moderation: name boxes of {spec.key} failed ({exc!r})")
            continue
        at = claim.created_at + timedelta(minutes=3)
        await s.execute(
            update(Redaction)
            .where(
                Redaction.evidence_id.in_(seeder.evidence_of[claim.id]),
                Redaction.source == "ai",
                Redaction.kind == "name",
            )
            .values(created_at=at)
        )
        await s.execute(
            update(AiPrediction)
            .where(
                AiPrediction.task == "name_masks",
                AiPrediction.target_type == "claim",
                AiPrediction.target_id == claim.id,
            )
            .values(created_at=at)
        )
    await s.flush()
    chat = seeder.evidence_of[w.claims["sport_size"].id][1]
    boxes = await s.scalar(
        select(func.count())
        .select_from(Redaction)
        .where(
            Redaction.evidence_id == chat, Redaction.kind == "name", Redaction.status == "suggested"
        )
    )
    if not boxes:
        seeder.mismatches.append("moderation: no suggested name box on Karim's Sport Zone chat")
    w.cheat.append(("Moderator scene M18: a screenshot with a suggested name box (AI)", str(chat)))


async def _appeal_outcome(w: World) -> None:
    claim = w.claims["rayhana_date"]
    appeal = await AppealService(w.s, w.seeder.redis, w.seeder.crypto).file(
        w.user("buyer_karim"), "claim_outcome", claim.id, APPEAL_TEXT
    )
    appeal.created_at = ago(hours=3)
    await w.s.flush()
    w.cheat.append(
        ("Moderator scene M7: appeal of an outcome (decide as moderator)", str(appeal.id))
    )


async def _sanctions(w: World) -> None:
    s, redis = w.s, w.seeder.redis
    hamza = w.user("mod_hamza")
    sanctions = SanctionService(s, redis)
    imposed = ago(days=21)
    with happening_at(imposed):
        lookups = await sanctions.impose(
            w.user("moderator"),
            hamza.id,
            "lookups_suspended",
            "48 numéros différents vérifiés en une heure, sans commande liée.",
            7,
        )
    lookups.starts_at, lookups.ends_at, lookups.created_at = (
        imposed,
        imposed + timedelta(days=7),
        imposed,
    )
    lifted = imposed + timedelta(days=1)
    with happening_at(lifted):
        await sanctions.lift(
            w.user("moderator"),
            lookups.id,
            "Vérifications faites pour les commandes groupées de son quartier, expliquées dans "
            "un ticket ; volume normal depuis.",
        )
    lookups.lifted_at = lifted
    since = ago(hours=20)
    with happening_at(since):
        filing = await sanctions.impose(
            w.user("moderator2"),
            hamza.id,
            "filing_suspended",
            "Le même reçu D17 (réf. D17-88412) est joint à 2 réclamations sur 2 boutiques "
            "différentes ; ce fichier avait déjà été envoyé par un autre compte.",
            14,
        )
    filing.starts_at, filing.ends_at, filing.created_at = since, since + timedelta(days=14), since
    await s.flush()
    await s.execute(
        update(Notification)
        .where(Notification.user_id == hamza.id, Notification.kind == "sanction.imposed")
        .values(created_at=since)
    )
    appeal = await AppealService(s, redis, w.seeder.crypto).file(
        hamza,
        "sanction",
        filing.id,
        "Ce reçu correspond à une commande groupée pour deux boutiques ; je peux envoyer les deux "
        "bons de livraison.",
    )
    appeal.created_at = ago(hours=9)
    await s.flush()
    w.cheat += [
        (
            "Moderator scene M8: hamza.t (a lifted and an active sanction)",
            f"GET /api/v1/moderation/users/{hamza.id}",
        ),
        ("Moderator scene M7: appeal of a filing suspension (decide as moderator)", str(appeal.id)),
    ]


async def _identity_suggestions(w: World) -> None:
    seeder, s = w.seeder, w.s
    claim = w.claims["bijoux_bracelet"]
    chat_id = seeder.evidence_of[claim.id][0]
    ev = await s.get(Evidence, chat_id)
    read = candidates(ev.ocr_text, ev.extracted_fields, "instagram")
    if ("phone", BIJOUX_FOUND[0][1]) not in read or not any(k == "profile" for k, _ in read):
        printed = "\n".join(text for _, text in BIJOUX_MORE_LINES)
        ev.ocr_text = f"{ev.ocr_text}\n{printed}" if ev.ocr_text else printed
        await s.flush()
    await propose_for_claim(s, seeder.crypto, claim)
    await s.flush()
    found = list(
        await s.scalars(
            select(IdentifierEdge).where(
                IdentifierEdge.reason_code == "found_in_evidence",
                IdentifierEdge.source_id == str(chat_id),
            )
        )
    )
    ends = {x for e in found for x in (e.identifier_a_id, e.identifier_b_id)}
    for kind, value in BIJOUX_FOUND:
        ident = await seeder.identity.find(kind, value)
        if ident is None or ident.id not in ends:
            seeder.mismatches.append(f"moderation: {value} not suggested from Ines's chat")
    await s.execute(
        update(IdentifierEdge)
        .where(IdentifierEdge.id.in_([e.id for e in found]))
        .values(created_at=claim.created_at + timedelta(minutes=4))
    )
    suggested = await s.scalar(
        select(func.count()).select_from(IdentifierEdge).where(IdentifierEdge.status == "suggested")
    )
    await s.flush()
    w.cheat.append(
        (
            "Moderator scene M19: suggested links to decide (Identités)",
            f"GET /api/v1/moderation/identity/suggestions ({suggested} waiting)",
        )
    )


async def _flagged_store(w: World) -> None:
    seeder, s = w.seeder, w.s
    key, phone, nick, name, kind = VITRINE_OWNER
    owner = await _account(seeder, key, phone, nick, name, kind)
    await seeder.verified_store(owner, VITRINE, days_ago=75)
    await s.flush()
    lookups = LookupService(s, seeder.redis, seeder.crypto)
    numbers = [f"29 9{n:02d} {300 + 7 * n:03d}" for n in range(VITRINE_CHECKS - 1)]
    numbers.append(PHONES["buyer_problem"])
    limit_key = counter_key(f"lookup:phone:{owner.id}", 86_400)
    for n, number in enumerate(numbers):
        if seeder.redis is not None and n % 20 == 0:
            await seeder.redis.delete(limit_key)
        await lookups.phone(number, user=owner, ip=None)
    if seeder.redis is not None:
        await seeder.redis.delete(limit_key)
    rows = list(
        await s.scalars(
            select(Lookup).where(Lookup.user_id == owner.id).order_by(Lookup.created_at)
        )
    )
    for n, row in enumerate(rows):
        row.created_at = ago(days=29 - n, hours=(7 * n) % 11) if n < len(rows) - 1 else ago(days=2)
    await s.flush()
    flagged = await buyer_check_flags.scan(s)
    flag = await s.scalar(
        select(BuyerCheckFlag).where(
            BuyerCheckFlag.user_id == owner.id, BuyerCheckFlag.status == "open"
        )
    )
    if flag is None:
        seeder.mismatches.append(f"moderation: Vitrine Express not flagged ({flagged} flags)")
    else:
        night = datetime.now(TUNIS).replace(hour=3, minute=50, second=0, microsecond=0)
        if night > datetime.now(TUNIS):
            night -= timedelta(days=1)
        flag.created_at = flag.last_scan_at = night
    await s.flush()
    code = rows[-1].watermark_code if rows else None
    w.cheat += [
        (
            "Moderator scene M20: a store whose buyer checks far exceed its orders",
            "GET /api/v1/moderation/buyer-reports/flags (Vitrine Express, sami.v)",
        ),
        ("Moderator scene M20: trace this buyer report code (Rapports acheteurs)", str(code)),
    ]
    seeder.report.append(
        f"Staff tools: {len(BIJOUX_FOUND)} links read in a claimant's chat to decide, "
        f"Vitrine Express "
        f"flagged ({VITRINE_CHECKS} buyer checks, no order), report code {code} to trace"
    )


async def _deleted_account(w: World) -> None:
    seeder, s = w.seeder, w.s
    key, phone, nick, name, kind = DELETED_ACCOUNT
    user = await _account(seeder, key, phone, nick, name, kind)
    await s.execute(update(User).where(User.id == user.id).values(created_at=ago(days=210)))
    asked, done = ago(days=DELETION_ASKED_DAYS), ago(days=DELETION_DONE_DAYS)
    deletion = DeletionService(s, None, seeder.crypto, get_settings())
    with happening_at(asked):
        await deletion.request(user, nick, DEMO_PASSWORD)
    user.deletion_requested_at, user.deletion_due_at = asked, done
    with happening_at(done):
        await deletion.finish(user, seeder.s3, seeder.bucket, now=done)
    await s.flush()
    if user.status != "deleted":
        seeder.mismatches.append("moderation: the deleted account is not deleted")
    w.cheat.append(
        (
            "Moderator scene M16: a deleted account; free its number (ticket T-2055, number "
            f"{phone})",
            f"GET /api/v1/moderation/users/{user.id}",
        )
    )


async def _stores_to_verify(w: World) -> None:
    seeder, s = w.seeder, w.s
    ownership = OwnershipService(s, seeder.crypto)
    for key, url, handle, name, bio, same_code, hours in (
        (
            "mod_gadget_owner",
            GADGET,
            "gadget.house.demo",
            "Gadget House",
            "Écouteurs, montres et accessoires | {code}",
            True,
            4,
        ),
        (
            "mod_bijoux_owner",
            BIJOUX,
            "bijoux.lina.demo",
            "Bijoux Lina",
            "Bijoux plaqué or faits main | {code}",
            False,
            11,
        ),
    ):
        owner = w.user(key)
        challenge, _ = await ownership.start(owner, url)
        shown = challenge.code if same_code else new_code()
        shot = art.profile_screenshot(handle, name, bio.format(code=shown))
        evidence = await seeder.evidence(owner, "profile_screenshot", shot)
        await ownership.submit_screenshot(owner, challenge.id, evidence)
        await s.execute(
            update(OwnershipChallenge)
            .where(OwnershipChallenge.id == challenge.id)
            .values(created_at=ago(hours=hours + 1))
        )
        w.cheat.append(
            (
                f"Moderator scene M9: {name} waits for verification (the bio shows "
                f"{'its code' if same_code else 'another code'})",
                str(challenge.id),
            )
        )
    await s.flush()


async def _community(w: World) -> None:
    seeder, s = w.seeder, w.s
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    posts = PostService(s, None, media)
    post = await posts.create(
        w.user("buyer_karim"),
        PostInput(
            community="tiktok-shops",
            kind="discussion",
            title="Gadget House : avance payée il y a 8 jours, toujours rien",
            body="Khallast avance 45 DT 3al D17 l page gadget.house.demo men el live. 8 jours w ma "
            "jani chay, w ma3adech yjawbou. Ma techriwech menhom.",
        ),
    )
    w.posts["gadget_post"] = post
    reports = ContentModerationService(s)
    await reports.report(
        w.user("buyer_salma"),
        "post",
        post.id,
        "accusation",
        "Elle nomme une boutique et dit de ne pas acheter : c'est une réclamation à déposer.",
    )
    charger = seeder.posts["electronics_charger"]
    comment = await CommentService(s, None, media).create(
        w.user("mod_hamza"),
        charger.id,
        "Rbe7t 300 DT fi jem3a men dari, ab3athli message w nfasserlek kifech.",
    )
    for who in ("buyer_ines", "buyer_karim", "buyer_salma"):
        await reports.report(w.user(who), "comment", comment.id, "scam_ad", None)
    weights = await load_weights(s)
    post.created_at = post.last_activity_at = ago(hours=20)
    rescore_post(post, weights)
    comment.created_at = ago(hours=31)
    await s.flush()
    await _date_reports("post", post.id, [ago(hours=6)], s)
    await _date_reports("comment", comment.id, [ago(hours=29), ago(hours=28), ago(hours=27)], s)
    w.cheat += [
        (
            "Moderator scene M10: post reported as an accusation (ticket T-2053 + a member)",
            str(post.id),
        ),
        ("Moderator scene M10: comment hidden by 3 members' reports (hamza.t)", str(comment.id)),
    ]


async def _date_reports(target_type: str, target_id: uuid.UUID, when: list[datetime], s) -> None:
    ids = list(
        await s.scalars(
            select(ContentReport.id)
            .where(
                ContentReport.target_type == target_type,
                ContentReport.target_id == target_id,
                ContentReport.source == "user",
            )
            .order_by(ContentReport.created_at, ContentReport.id)
        )
    )
    for report_id, at in zip(ids, when, strict=False):
        await s.execute(
            update(ContentReport).where(ContentReport.id == report_id).values(created_at=at)
        )


async def _comment_before_its_report(w: World) -> None:
    seeder, s = w.seeder, w.s
    ticket = await s.scalar(select(Ticket).where(Ticket.number == "T-2041"))
    comment = await s.get(Comment, ticket.target_id) if ticket and ticket.target_id else None
    report = (
        await s.get(ContentReport, ticket.content_report_id)
        if ticket and ticket.content_report_id
        else None
    )
    if comment is None or report is None:
        seeder.mismatches.append("moderation: ticket T-2041's comment or report not found")
        return
    post = await s.get_one(Post, comment.post_id)
    room = report.created_at - post.created_at
    if room <= timedelta(0):
        seeder.mismatches.append("moderation: T-2041's post is newer than its report")
        room = timedelta(hours=3)
    written = report.created_at - min(room / 2, timedelta(minutes=90))
    decided = report.decided_at or report.created_at
    comment.created_at = written
    if comment.removed_at is not None:
        comment.removed_at = decided
    comment.updated_at = decided
    await s.flush()
    await s.execute(
        update(Notification)
        .where(
            Notification.kind.in_(("content.removed", "content.report_decided")),
            Notification.payload["target_id"].as_string() == str(comment.id),
        )
        .values(created_at=decided)
    )


async def _order_talks(w: World) -> None:
    seeder, s = w.seeder, w.s
    now = datetime.now(UTC)
    talks = ConversationService(s, None, s3_public=seeder.s3_public, bucket=seeder.bucket)
    for spec in ORDER_TALKS:
        buyer, owner = w.user(spec.buyer), w.user(spec.store)
        product = await s.scalar(select(Product).where(Product.name == _product_name(spec.product)))
        placed = now - timedelta(hours=spec.placed)
        confirmed = now - timedelta(hours=spec.confirmed)
        cards = MarketCards(s, buyer, s3_public=seeder.s3_public, bucket=seeder.bucket)
        with order_events_at(placed), happening_at(placed):
            order = await CheckoutService(s, seeder.crypto, cards).place(
                buyer,
                store_profile_id=product.profile_id,
                lines=[LineRequest(product.id, spec.options, 1)],
                delivery=spec.delivery,
                consent=True,
                commitment=True,
            )
        with order_events_at(confirmed), happening_at(confirmed):
            await StoreOrderService(s, seeder.crypto).confirm(owner, order.id)
        delay = (order.expected_on - tunis_today()) if order.expected_on else timedelta(0)
        order.created_at = order.buyer_confirmed_at = placed
        order.consent_at = order.commitment_at = placed
        order.confirmed_at = confirmed
        order.expected_on = placed.astimezone(TUNIS).date() + delay
        for kind, at in (("order.placed", placed), ("order.confirmed", confirmed)):
            await s.execute(
                update(Notification)
                .where(
                    Notification.kind == kind,
                    Notification.payload["order_id"].as_string() == str(order.id),
                )
                .values(created_at=at, read_at=at + timedelta(minutes=40))
            )

        first = now - timedelta(hours=spec.says[0][1])
        conv, _ = await talks.open(
            owner if spec.says[0][0] == "store" else buyer, order_id=order.id
        )
        sent: list[ConversationMessage] = []
        for side, hours, text in spec.says:
            who = buyer if side == "buyer" else owner
            _, _, message = await talks.send(who, conv.id, text, at=now - timedelta(hours=hours))
            sent.append(message)
        last = now - timedelta(hours=spec.says[-1][1])
        for reader in (buyer, owner):
            await talks.mark_read(reader, conv.id, at=last + timedelta(minutes=20))
        conv.created_at = first
        await s.flush()
        w.messages[spec.key] = sent[spec.reported]
        if sent[spec.reported].pay_first != spec.pay_first:
            seeder.mismatches.append(
                f"moderation: {spec.key}: the pay-first flag is not as written"
            )


async def _tickets(w: World) -> None:
    seeder, s = w.seeder, w.s
    filing = TicketFiling(s, seeder.redis)
    staff = TicketStaff(s)
    for spec in MOD_TICKETS:
        author = w.user(spec.author)
        target_type, target_id = None, None
        if spec.target is not None:
            kind, key = spec.target
            if kind == "delivery":
                target_type, target_id = "delivery_company", carrier_ref_id(key)
            elif kind == "message":
                target_type, target_id = "message", w.messages[key].id
            else:
                target_type, target_id = "post", w.posts[key].id
        proofs = [
            await seeder.evidence(
                author,
                kind,
                art.tracking_screenshot(
                    "ColisExpress", "CE-45120", "Livré - 5 DT demandés en plus"
                ),
            )
            for kind in spec.proofs
        ]
        created = await filing.create(
            author,
            TicketIn(
                subject=spec.subject,
                reason=spec.reason,
                target_type=target_type,
                target_id=target_id,
                body=spec.body,
                evidence_ids=proofs,
            ),
        )
        ticket = await s.get_one(Ticket, created.id)
        ticket.number = spec.number
        w.tickets[spec.number] = ticket.id
        sent = ago(hours=spec.hours_ago)
        answered = sent + timedelta(hours=2)
        if spec.assign:
            with happening_at(sent + timedelta(hours=1)):
                await staff.assign(w.user(spec.assign), ticket.id, None, False)
        if spec.answer:
            with happening_at(answered):
                await staff.answer(w.user(spec.assign or "moderator"), ticket.id, spec.answer)
        await s.flush()
        await s.execute(update(Ticket).where(Ticket.id == ticket.id).values(created_at=sent))
        await s.execute(
            update(TicketMessage)
            .where(TicketMessage.ticket_id == ticket.id)
            .values(created_at=answered)
        )
        await s.execute(
            update(Notification)
            .where(Notification.payload["ticket_id"].as_string() == str(ticket.id))
            .values(created_at=answered)
        )
        if ticket.content_report_id is not None:
            await s.execute(
                update(ContentReport)
                .where(ContentReport.id == ticket.content_report_id)
                .values(created_at=sent)
            )
    await s.flush()
    w.cheat += [
        (
            "Moderator scene M5: tickets T-2052 (new), T-2053 (a post), T-2049 (yours, answered), "
            "T-2047 (moderator2's), T-2054 (an order message), T-2055 (a number to free)",
            "GET /api/v1/admin/tickets",
        ),
        (
            "Moderator scene M17: T-2054, Mode Sfax's message asking to be paid first (remove it)",
            str(w.tickets["T-2054"]),
        ),
    ]


async def _proposals(w: World) -> None:
    s = w.s
    service = ProposalService(s)
    for who, name, about, why, hours in PROPOSALS:
        with happening_at(ago(hours=hours)):
            proposal = await service.propose(w.user(who), name, about, why)
        await s.execute(
            update(CommunityProposal)
            .where(CommunityProposal.id == proposal.id)
            .values(created_at=ago(hours=hours))
        )
    w.cheat.append(
        (
            "Moderator scene M11: 3 community proposals (as admin)",
            "GET /api/v1/admin/community-proposals",
        )
    )


def _product_name(key: str) -> str:
    return next(p.name for p in DEMO_PRODUCTS if p.key == key)


async def _market(w: World) -> None:
    seeder, s = w.seeder, w.s
    reports = ContentModerationService(s)
    pay_first = await s.scalar(
        select(ProductComment)
        .join(Product, Product.id == ProductComment.product_id)
        .where(
            Product.name == _product_name("veste"),
            ProductComment.flags["pay_first"].as_boolean().is_(True),
        )
        .limit(1)
    )
    if pay_first is None:
        seeder.mismatches.append("moderation: no flagged pay-first answer under the jacket")
    else:
        await reports.report(
            w.user("buyer_youssef"),
            "pcomment",
            pay_first.id,
            "other",
            "La boutique demande un virement avant l'envoi ; sur le Marché, on paie à la "
            "livraison.",
        )
        await reports.report(w.user("buyer_karim"), "pcomment", pay_first.id, "scam_ad", None)
        await _date_reports("pcomment", pay_first.id, [ago(hours=15), ago(hours=9)], s)

    perfume = await s.scalar(select(Product).where(Product.name == _product_name("parfum")))
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    push = await ProductCommentService(s, None, media).create(
        w.user("mod_hamza"),
        perfume.id,
        "Le même parfum à 25 DT sur ma page, écrivez-moi en privé.",
    )
    push.created_at = ago(hours=13)
    for who in ("darrayhana_owner", "buyer_salma"):
        await reports.report(w.user(who), "pcomment", push.id, "spam", None)
    await s.flush()
    await _date_reports("pcomment", push.id, [ago(hours=12), ago(hours=10)], s)

    phone = await s.scalar(select(Product).where(Product.name == _product_name("samsung")))
    await reports.report(
        w.user("buyer_mehdi"),
        "product",
        phone.id,
        "other",
        "La fiche dit batterie à 92 % ; le téléphone reçu de cette annonce affiche 71 % "
        "(réclamation en cours).",
    )
    await reports.report(
        w.user("buyer_youssef"),
        "product",
        phone.id,
        "other",
        "Garantie de 12 mois sur la fiche, 6 mois annoncés dans le live de la boutique hier.",
    )
    await _date_reports("product", phone.id, [ago(hours=26), ago(hours=4)], s)
    w.cheat += [
        (
            "Moderator scene M12: Marché reports (2 comments, 1 product)",
            "GET /api/v1/moderation/market",
        ),
        ("Moderator scene M12: the reported product (Tech Monastir's phone)", str(phone.id)),
    ]


async def _products_in_review(w: World) -> None:
    seeder, s = w.seeder, w.s
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    photos = ProductPhotoService(s, media)
    for spec in REVIEW_PRODUCTS:
        owner = w.user(spec.owner)
        products = ProductService(
            s, Presenter(s, owner, s3_public=seeder.s3_public, bucket=seeder.bucket)
        )
        made = await products.create(
            owner,
            ProductCreateIn(
                category_code=spec.category,
                type_code=spec.type_code,
                name=spec.name,
                description=spec.description,
                price=Decimal(spec.price),
                facts=[ProductFactIn(field=f, label=label, value=v) for f, label, v in spec.facts],
                hashtags=spec.hashtags,
            ),
        )
        await products.set_variants(
            owner, made.id, [ProductVariantIn(options={}, stock=spec.stock)]
        )
        picture = await seeder.community_photo(media, owner, spec.photo())
        await photos.add(owner, made.id, picture)
        await products.publish(owner, made.id, None)
        sent = ago(hours=spec.hours_ago)
        await s.execute(
            update(ProductEvent)
            .where(ProductEvent.product_id == made.id, ProductEvent.kind == "submitted")
            .values(created_at=sent)
        )
        await s.execute(
            update(Product)
            .where(Product.id == made.id)
            .values(created_at=sent - timedelta(hours=1))
        )
    await s.flush()


async def _ratings_and_photos(w: World) -> None:
    seeder, s = w.seeder, w.s
    ratings = RatingService(s, seeder.crypto)
    for who, store_url, title, amount, ref, scores, text in (
        (
            "buyer_salma",
            MODE,
            "Mode Sfax",
            "79.000",
            "R-MS-2207",
            {"matches_photos": 4, "delivery_time": 4, "communication": 5, "packaging": 4},
            "Robe conforme aux photos, envoyée en deux jours.",
        ),
        (
            "buyer_youssef",
            RAYHANA,
            "Dar Rayhana",
            "59.000",
            "R-DR-0931",
            {"matches_photos": 5, "delivery_time": 3, "communication": 4, "packaging": 5},
            "Parfum conforme, colis bien protégé.",
        ),
    ):
        user = w.user(who)
        receipt = await seeder.evidence(
            user, "purchase_receipt", art.receipt_photo(title, amount, ref)
        )
        rating = await ratings.rate(
            user,
            store_url=store_url,
            order_id=None,
            evidence_id=receipt,
            scores=scores,
            comment=text,
        )
        rating.created_at = ago(hours=18)

    bench_buyers = [w.user(f"bench_buyer_{i}").id for i in (1, 2, 3)]
    reviewed = select(StoreRating.order_id).where(StoreRating.order_id.is_not(None))
    orders = list(
        await s.scalars(
            select(Order)
            .where(
                Order.source == "market",
                Order.buyer_user_id.in_(bench_buyers),
                Order.buyer_received_at > ago(days=25),
                Order.id.not_in(reviewed),
            )
            .order_by(Order.buyer_received_at.desc())
        )
    )
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    writer = ReviewWriter(s, seeder.crypto, media)
    stores: set[uuid.UUID] = set()
    texts = [
        (4, True, "Le pantalon est comme sur les photos, la taille est juste.", (44, "REÇU")),
        (
            3,
            False,
            "La couleur est plus foncée que sur la photo, la coupe est bonne.",
            (45, "TEINTE"),
        ),
    ]
    for order in orders:
        if order.store_profile_id in stores or not texts:
            continue
        stars, described, text, photo = texts.pop(0)
        buyer = await s.get_one(User, order.buyer_user_id)
        picture = await seeder.community_photo(media, buyer, art.product_photo(*photo))
        review = await writer.write(
            buyer,
            order.id,
            stars=stars,
            as_described=described,
            text=text,
            photo_media_ids=[picture],
        )
        review.created_at = order.buyer_received_at + timedelta(days=1)
        stores.add(order.store_profile_id)
    if texts:
        seeder.mismatches.append(f"moderation: {len(texts)} review photo(s) without a bench order")
    await s.flush()


async def _jobs(w: World, before: set[uuid.UUID]) -> None:
    s = w.s
    stale = delete(OutboxJob)
    if before:
        stale = stale.where(OutboxJob.id.not_in(before))
    await s.execute(stale)
    failing = OutboxJob(
        job_type="claim.entry_added",
        payload={"claim_id": str(w.claims["tech_battery"].id)},
        attempts=MAX_ATTEMPTS,
        last_error="worker: OperationalError('canceling statement due to lock timeout')",
        created_at=ago(hours=3),
    )
    bestdeals = await w.seeder.profile("https://www.tiktok.com/@bestdeals.tn.demo")
    parked = OutboxJob(
        job_type="store.renamed",
        payload={
            "profile_id": str(bestdeals.id),
            "from": "bestdeals.demo",
            "to": "bestdeals.tn.demo",
        },
        created_at=ago(days=2),
    )
    s.add_all([failing, parked])
    await s.flush()
    w.cheat += [
        ("Moderator scene M15: failing job (as admin)", "GET /api/v1/admin/jobs?state=failing"),
        ("Moderator scene M15: parked job (as admin)", "GET /api/v1/admin/jobs?state=parked"),
    ]
