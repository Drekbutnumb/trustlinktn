"""Tunable thresholds: default here, override with a row in the `settings` table."""

from typing import Any

from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.system import Setting
from app.services.account.settings import DEFAULTS as _ACCOUNT_DEFAULTS
from app.services.account_data.settings import DEFAULTS as _ACCOUNT_DATA_DEFAULTS
from app.services.addresses.settings import DEFAULTS as _ADDRESS_DEFAULTS
from app.services.ai.settings import DEFAULTS as _AI_DEFAULTS
from app.services.buyer_reports.settings import DEFAULTS as _BUYER_REPORT_DEFAULTS
from app.services.catalogue.market_settings import DEFAULTS as _MARKET_DEFAULTS
from app.services.community.settings import DEFAULTS as _COMMUNITY_DEFAULTS
from app.services.conversations.settings import DEFAULTS as _CONVERSATION_DEFAULTS
from app.services.guide.settings import DEFAULTS as _GUIDE_DEFAULTS
from app.services.identity.settings import DEFAULTS as _IDENTITY_DEFAULTS
from app.services.listing_seller.settings import DEFAULTS as _LISTING_SELLER_DEFAULTS
from app.services.market_orders.settings import DEFAULTS as _ORDER_DEFAULTS
from app.services.market_orders.store_settings import DEFAULTS as _STORE_ORDER_DEFAULTS
from app.services.preferences.settings import DEFAULTS as _PREFERENCE_DEFAULTS
from app.services.profiles.settings import DEFAULTS as _PROFILE_DEFAULTS
from app.services.proofs.settings import DEFAULTS as _PROOF_DEFAULTS
from app.services.push.settings import DEFAULTS as _PUSH_DEFAULTS
from app.services.saved.settings import DEFAULTS as _SAVED_DEFAULTS
from app.services.saved_alerts.settings import DEFAULTS as _SAVED_ALERTS_DEFAULTS
from app.services.store_analysis.settings import DEFAULTS as _STORE_ANALYSIS_DEFAULTS
from app.services.store_board.settings import DEFAULTS as _STORE_BOARD_DEFAULTS
from app.services.store_inbox.settings import DEFAULTS as _STORE_INBOX_DEFAULTS
from app.services.store_market.settings import DEFAULTS as _STORE_MARKET_DEFAULTS
from app.services.store_notices.settings import DEFAULTS as _STORE_NOTICES_DEFAULTS
from app.services.store_page.settings import DEFAULTS as _STORE_PAGE_DEFAULTS
from app.services.store_settings.settings import DEFAULTS as _STORE_SETTINGS_DEFAULTS
from app.services.store_today.settings import DEFAULTS as _STORE_TODAY_DEFAULTS
from app.services.tickets.settings import DEFAULTS as _TICKET_DEFAULTS

DEFAULTS: dict[str, Any] = {
    # Automatic check reporter_in_good_standing: the account is at least this old.
    "reporter_established_min_account_days": 7,
    "claims_per_user_per_day": 5,
    # A claim needs at least this many photos or screenshots (images): a PDF or a video
    # alone is not enough (user, 2026-10-05). Replies need a proof of any kind.
    "claim_min_photos": 1,
    # Thread turns (services/turns.py): turns after the opening, per side; the first
    # answer of the reported side has `default_response_window_days` (claims with a type:
    # that type's own window), every later turn `thread_turn_window_days`.
    "thread_max_rounds_per_side": 3,
    "thread_turn_window_days": 10,
    "default_response_window_days": 10,  # unclassified claims
    "moderation_assignment_minutes": 30,  # a claim stays with one moderator this long
    "evidence_max_image_mb": 15,
    "evidence_max_video_mb": 200,
    "evidence_max_pdf_mb": 10,
    "evidence_per_user_per_day": 60,
    # Video evidence (services/video_evidence.py): still frames kept for moderators (first, evenly
    # spaced, last), their longest side in pixels, and how many seconds of video are read at most
    # when the file does not say how many frames it holds.
    "video_keyframes": 6,
    "video_keyframe_max_side": 1280,
    "video_max_seconds_scanned": 600,
    "evidence_upload_url_ttl_seconds": 900,
    "phone_lookups_per_user_per_day": 30,
    "store_lookups_per_ip_per_hour": 60,
    # Vérifier (services/lookup.py, services/checks.py): the report rows and timeline events of a
    # store / company answer (newest ones), what "my checks" keeps and lists, and the share links.
    "lookup_report_rows": 20,
    "my_checks_recent_max": 20,  # GET /me/checks: the other (not followed) stores I checked
    "my_checks_followed_max": 50,  # ...and the stores I follow
    "check_share_per_ip_per_hour": 30,  # POST /lookup/store/share
    "check_share_code_length": 8,  # /check/s/<code>
    # Store ownership
    "ownership_challenge_ttl_hours": 48,
    "ownership_valid_days": 90,  # re-verify after this (stores with a page elsewhere only)
    # New store: set-up and the store born here (build map section 1, decisions.md "Two kinds
    # of store", "New store, second pass").
    "store_name_min_length": 3,  # a store born here: its name at sign-up and on a rename
    "store_name_max_length": 60,
    "store_tagline_min_length": 10,  # "en une phrase": the identity step needs this much
    "store_returns_text_min_length": 20,  # the store's own return rule
    "store_hashtags_max": 5,
    "store_faq_max": 10,
    "native_store_open_orders_max": 5,  # a store born here: open orders at most...
    "native_store_finished_orders_to_unlock": 3,  # ...until this many orders are finished
    # A store born here may not take a name this close to a verified store's (0..1, 1 = same).
    "native_store_name_similarity_max": 0.85,
    # ...or holds a verified store's name whole once that name has this many letters
    # ("Chic Store Officiel" holds "Chic Store").
    "native_store_name_contains_min": 6,
    # The delivery step's ready choices start from these fees (DT; the store changes them).
    "store_default_flat_fee": 7,
    "store_default_south_fee": 9,
    # The store's catalogue (services/catalogue/): what one product may hold. The name stops at 120
    # characters and the hashtags at 20 whatever the setting says (the columns' own caps).
    "product_photos_max": 8,
    "product_hashtags_max": 8,
    "product_name_max": 120,
    "product_description_max": 4000,
    "product_facts_max": 20,  # lines of the sheet + the store's own lines
    "product_variants_max": 60,  # cells of the stock grid
    "product_low_stock": 2,  # "plus que 2": a cell with this much stock or less
    # E-mail confirmation by its 6-digit code: tries per account per hour (then 429).
    "email_code_tries_per_hour": 5,
    # A store must be verified this long before it can check buyers (no fresh store
    # created just to peek at buyers).
    "buyer_check_min_ownership_days": 7,
    # Reporter credibility (0..1)
    "credibility_start": 0.5,
    # Not used since the public states (every claim starts private); kept for old rows.
    "credibility_min_established": 0.4,
    "credibility_gain_upheld": 0.05,  # claim held up (not answered / not contradicted)
    "credibility_gain_resolved": 0.02,  # claim led to a settlement
    "strikes_to_suspend_filing": 3,
    "strike_suspension_days": 90,
    # Appeals
    "appeal_window_days": 7,
    # Trust score (internal 0..100) and tiers
    "score_saturation": 2.0,  # higher = more claims needed to approach 100
    "score_half_life_days": 365,  # a claim's weight halves every year
    "corroboration_min_reporters": 2,  # independent reporters for "corroborated"
    "corroborated_score_enter": 40.0,
    "corroborated_score_stay": 30.0,  # hysteresis: no flapping around the threshold
    # Image matching (calibrate on real photos; see project-context)
    "image_phash_max_distance": 6,  # of 64 bits: same photo resized / recompressed
    "image_similarity_staff": 0.93,  # CLIP cosine: shown to moderators as "similar"
    "image_similarity_public": 0.97,  # CLIP cosine: counts in the public photo fact
    # Face suggestions (services/faces.py; a moderator confirms every box): "yunet" (the model
    # file below, in app/assets/models) or "haar" (OpenCV's Haar cascade, also the fallback when
    # the model file is missing or does not load).
    "image_face_detector": "yunet",
    "image_face_model": "face_detection_yunet_2023mar.onnx",
    "image_face_score_min": 0.7,  # YuNet: a box scoring under this is not suggested (0..1)
    "image_face_nms_iou": 0.3,  # YuNet: of two boxes overlapping more than this, the weaker goes
    "image_face_top_k": 5000,  # YuNet: candidate boxes kept before that
    "image_face_max_side": 1920,  # a longer picture is scaled down first (boxes scaled back)
    "store_photos_per_snapshot": 12,
    "store_snapshot_min_hours": 24,  # don't re-fetch the same store more often
    # STO-8 "Remplir depuis ma page" (services/store_prefill.py): a reading of the store's page
    # older than this is still proposed, and a new one is asked (outbox, never waited for); a
    # reading asked less than N minutes ago and not answered yet is "en cours".
    "store_prefill_max_age_days": 30,
    "store_prefill_refresh_wait_minutes": 15,
    # Words of a page that point to a category of the app (top-level code -> words in any
    # language; case, accents, Arabic letter forms and a plural ending are ignored). A code that
    # is not an active top-level category is skipped; no word found = no category proposed.
    "store_prefill_category_words": {
        "fashion": [
            "vêtement",
            "habits",
            "mode",
            "prêt-à-porter",
            "robe",
            "chemise",
            "jean",
            "chaussure",
            "sacs à main",
            "maroquinerie",
            "bijoux",
            "fripe",
            "clothing",
            "clothes",
            "fashion",
            "dress",
            "shoes",
            "lebsa",
            "ملابس",
            "أزياء",
            "موضة",
            "لبسة",
            "حوايج",
        ],
        "beauty": [
            "beauté",
            "cosmétique",
            "soins",
            "parfum",
            "maquillage",
            "savon",
            "beauty",
            "skincare",
            "makeup",
            "perfume",
            "cosmetics",
            "عطور",
            "عطر",
            "تجميل",
            "مكياج",
            "مستحضرات",
        ],
        "home": [
            "décoration",
            "déco",
            "meuble",
            "ameublement",
            "coussin",
            "nappe",
            "rideau",
            "linge de maison",
            "luminaire",
            "vaisselle",
            "tapis",
            "home decor",
            "furniture",
            "أثاث",
            "ديكور",
            "مفروشات",
        ],
        "electronics": [
            "électronique",
            "smartphone",
            "informatique",
            "ordinateur",
            "pc portable",
            "accessoires téléphone",
            "électroménager",
            "gaming",
            "electronics",
            "laptop",
            "إلكترونيات",
            "هواتف",
            "حواسيب",
        ],
        "food_craft": [
            "artisanat",
            "épices",
            "huile d'olive",
            "pâtisserie",
            "gâteau",
            "miel",
            "dattes",
            "poterie",
            "céramique",
            "harissa",
            "bsissa",
            "handicraft",
            "crafts",
            "pastry",
            "spices",
            "honey",
            "حلويات",
            "زيت زيتون",
            "عسل",
            "فخار",
            "بسيسة",
            "هريسة",
            "صناعات تقليدية",
        ],
    },
    # What a page's short description adds around the bio, left out of the proposed phrase:
    # `counters` (a part where one follows a number: "1 234 followers"), `phrases` (the
    # platform's own sentence, cut to the end of its part), `phone_words` (the word that announces
    # a phone number, removed with it: "Tél : 98 …").
    "store_prefill_page_noise": {
        "counters": [
            "followers",
            "following",
            "abonnés",
            "abonnements",
            "publications",
            "posts",
            "mentions",
            "j'aime",
            "likes",
            "talking about this",
            "en parlent",
            "check-ins",
            "videos",
            "vidéos",
            "متابع",
            "متابعين",
            "منشورات",
            "إعجاب",
        ],
        "phrases": [
            "see instagram photos and videos from",
            "découvrez les photos et vidéos instagram de",
            "voir les photos et vidéos instagram de",
            "watch the latest video from",
            "regardez la dernière vidéo de",
            "شاهد صور ومقاطع فيديو",
        ],
        "phone_words": [
            "téléphone",
            "tél",
            "tel",
            "phone",
            "numéro",
            "numero",
            "num",
            "whatsapp",
            "viber",
            "wa",
            "appelez",
            "appel",
            "call",
            "contact",
            "رقم",
            "هاتف",
            "واتساب",
        ],
    },
    # Delivery companies
    "carrier_stats_min_orders": 5,  # below: no delivery rates shown
    "carrier_stats_min_stores": 2,  # rates need orders from this many different stores
    # Ratings: evidence kinds accepted as proof of purchase (receipt photo)
    "rating_proof_kinds": ["purchase_receipt", "delivery_slip", "parcel_label", "payment_receipt"],
    # Sign-in (OTP) and public checks: rate limits
    "otp_per_phone_10min": 3,
    "otp_per_phone_day": 10,
    "otp_per_ip_hour": 20,
    "card_checks_per_ip_per_hour": 30,
    # A rotated refresh token reused within this window = parallel refresh (two tabs),
    # not theft: refused without killing the session family.
    "refresh_reuse_grace_seconds": 30,
    # Sign-up form: phone confirmed by SMS first, then the form within this window
    "signup_token_ttl_seconds": 900,
    "password_min_length": 8,
    # Password sign-in: failures per phone / e-mail before a short lock (the screen counts down)
    "login_max_failures": 5,
    "login_failure_window_seconds": 900,
    "login_lock_seconds": 300,
    # Nicknames nobody may take (lowercase; also refused as a prefix, e.g. "admin_tn")
    "nickname_reserved": [
        "admin",
        "administrator",
        "moderator",
        "modo",
        "staff",
        "support",
        "help",
        "trustlink",
        "trustlinktn",
        "official",
        "officiel",
        "root",
        "system",
        "security",
    ],
    # Email confirmation links (optional step)
    "email_token_ttl_hours": 48,
    "email_resend_per_user_hour": 3,
    # Claims
    "claim_deadline_reminder_days": 2,  # in-app reminder before the reply deadline
    # The claim window (build map section 5): drafts kept on the account (CLM-2: how many an
    # account keeps, how big one may be), the reporter's own masking boxes on a screenshot
    # (CLM-3: at most this many per image), and how often a follower of a public dispute is told
    # that it moved (THR-5: at most one notice per dispute in this many hours).
    "claim_drafts_max": 10,
    "claim_draft_max_kb": 64,
    "reporter_masks_max_boxes": 20,
    "dispute_moved_notice_hours": 24,
    # The home page's Litiges side (services/home.py): "À vous" news and quotes, the week's
    # platform counts (cached in Redis), what changed at the stores you follow.
    "home_info_days": 7,  # "Pour info": news of the last days that needs nothing
    "home_info_max": 5,
    "home_quote_chars": 280,  # the other side's last entry, shortened in "À vous"
    "home_week_cache_seconds": 300,  # GET /stats/week is computed at most this often
    "home_news_max_items": 20,  # GET /me/following/stores/news
    "home_following_max_stores": 100,  # followed stores read for that news (the newest follows)
    # Public disputes (claims against stores and delivery companies, services/public_disputes.py).
    # Every required automatic check passed, the fast-track conditions not met: published at
    # once as "Non vérifié" (weight 0 until a moderator's final review). False: such claims
    # wait private for a moderator.
    "claims_publish_unverified": True,
    "public_case_prefix": "TL",  # case numbers: TL-2026-0143
    # Text masking before a text is public (services/text_masking.py): a street address is
    # masked from one of these words to the end of its clause (at most this many characters);
    # the parties' names are masked whole and by parts of at least this many letters; with an
    # AI provider on, it labels other person names too.
    "public_mask_address_words": [
        "rue",
        "avenue",
        "av.",
        "boulevard",
        "bd",
        "impasse",
        "route de",
        "route du",
        "cité",
        "cite",
        "résidence",
        "residence",
        "immeuble",
        "imm.",
        "appartement",
        "appt",
        "lotissement",
        "nahj",
        "nahej",
        "نهج",
        "شارع",
        "حي",
        "طريق",
        "زنقة",
        "عمارة",
        "إقامة",
        "اقامة",
    ],
    "public_mask_address_max_chars": 80,
    "public_mask_name_min_length": 3,
    "public_mask_ai_names": True,
    "public_mask_name_words": {
        "titles": [
            "si",
            "mr",
            "m.",
            "mme",
            "madame",
            "mlle",
            "mademoiselle",
            "monsieur",
            "mrs",
            "سي",
            "السيد",
            "السيدة",
        ],
        "particles": ["ben", "ibn", "بن"],
        "common_first_names": [
            "amal",
            "salem",
            "nour",
            "farah",
            "lina",
            "malek",
            "sana",
            "hana",
            "rim",
            "adel",
            "amine",
            "salah",
            "eya",
            "hedi",
            "slim",
            "sahbi",
            "kamel",
            "siwar",
            "أمل",
            "نور",
            "فرح",
            "سالم",
            "صالح",
            "عادل",
            "أمين",
            "علي",
            "عمر",
        ],
        "size_words": ["taille", "size", "pointure", "en", "t"],
        "store_words": [
            "shop",
            "store",
            "boutique",
            "market",
            "fashion",
            "mode",
            "collection",
            "beauty",
            "style",
            "express",
            "officiel",
            "official",
            "tn",
            "tunisie",
            "tunisia",
            "center",
            "centre",
            "house",
            "home",
            "kids",
            "deco",
            "design",
            "cosmetics",
            "cosmetique",
            "parfums",
            "bijoux",
            "accessoires",
            "electro",
            "phone",
            "phones",
            "telecom",
            "sarl",
            "group",
            "groupe",
            "company",
            "services",
            "shoes",
            "sport",
            "couture",
        ],
        "not_names": [
            "le",
            "la",
            "les",
            "l",
            "un",
            "une",
            "des",
            "du",
            "de",
            "d",
            "au",
            "aux",
            "et",
            "ou",
            "mais",
            "donc",
            "puis",
            "alors",
            "ensuite",
            "enfin",
            "car",
            "que",
            "qu",
            "qui",
            "quand",
            "comme",
            "il",
            "elle",
            "ils",
            "elles",
            "je",
            "j",
            "tu",
            "on",
            "nous",
            "vous",
            "ce",
            "c",
            "ça",
            "cela",
            "cette",
            "cet",
            "ces",
            "mon",
            "ma",
            "mes",
            "ton",
            "ta",
            "tes",
            "son",
            "sa",
            "ses",
            "notre",
            "nos",
            "votre",
            "vos",
            "leur",
            "leurs",
            "en",
            "dans",
            "sur",
            "sous",
            "avec",
            "pour",
            "par",
            "sans",
            "chez",
            "depuis",
            "pendant",
            "après",
            "avant",
            "hier",
            "demain",
            "aujourd",
            "oui",
            "non",
            "ok",
            "merci",
            "bonjour",
            "bonsoir",
            "salut",
            "svp",
            "stp",
            "rien",
            "pas",
            "ne",
            "n",
            "aucun",
            "aucune",
            "tout",
            "toute",
            "tous",
            "toutes",
            "sinon",
            "aussi",
            "encore",
            "déjà",
            "toujours",
            "jamais",
            "dieu",
            "livreur",
            "livreuse",
            "vendeur",
            "vendeuse",
            "client",
            "cliente",
            "gérant",
            "gérante",
            "acheteur",
            "acheteuse",
            "colis",
            "commande",
            "vérifié",
            "vérifiée",
            "revue",
            "finale",
            "modérateur",
            "modératrice",
            "litige",
            "lycée",
            "école",
            "collège",
            "hôpital",
            "clinique",
            "mosquée",
            "faculté",
            "université",
            "rue",
            "avenue",
            "cité",
            "quartier",
            "résidence",
            "agence",
            "poste",
            "bureau",
            "magasin",
            "dépôt",
            "the",
            "a",
            "an",
            "and",
            "or",
            "but",
            "then",
            "so",
            "i",
            "he",
            "she",
            "they",
            "we",
            "you",
            "it",
            "my",
            "his",
            "her",
            "their",
            "our",
            "your",
            "hello",
            "hi",
            "thanks",
            "thank",
            "please",
            "yes",
            "no",
            "from",
            "to",
            "at",
            "in",
            "with",
            "of",
            "for",
            "by",
            "buyer",
            "seller",
            "w",
            "wa",
            "el",
            "ya",
            "ena",
            "ana",
            "enti",
            "enta",
            "howa",
            "houwa",
            "hiya",
            "hia",
            "homa",
            "ahna",
            "ama",
            "ken",
            "kif",
            "ki",
            "mel",
            "men",
            "fi",
            "fel",
            "bel",
            "b",
            "3al",
            "3la",
            "mta3",
            "salam",
            "aslema",
            "3aslema",
            "ahla",
            "barcha",
            "yezzi",
            "mouch",
            "ey",
            "eyh",
            "behi",
            "taw",
            "ba3d",
            "9bal",
            "ghodwa",
            "lyoum",
            "bech",
            "wallah",
            "inchallah",
            "hamdoullah",
            "khouya",
            "okhti",
            "jani",
            "jatni",
            "9alli",
            "9al",
            "trustlinktn",
            "trustlink",
            "facebook",
            "instagram",
            "tiktok",
            "tayara",
            "whatsapp",
            "messenger",
            "marketplace",
            "google",
            "d17",
            "flouci",
            "colisexpress",
            "و",
            "في",
            "من",
            "الى",
            "إلى",
            "مع",
            "قال",
            "قالي",
            "قالت",
            "قلي",
            "حكا",
            "حكالي",
            "هو",
            "هي",
            "انا",
            "يا",
            "ما",
            "لا",
            "اللي",
            "الي",
            "عند",
            "كي",
            "باش",
            "هذا",
            "هذي",
            "هاذي",
            "توا",
            "بعد",
            "قبل",
            "الكولي",
            "الأصلي",
            "العادي",
            "الثاني",
            "الباقي",
            "الجاي",
            "الماضي",
            "الحقيقي",
            "الليفرور",
            "البائع",
            "التاجر",
            "المدير",
            "الحريف",
        ],
        "keep": ["Ben Arous", "Ben Gardane", "Ben Guerdane", "بن عروس", "بن قردان"],
    },
    # Label words: never how we describe people. Flagged in the moderation queue and
    # hinted in the claim form ("describe what happened"). Lowercase; admins edit the list.
    "label_words": [
        "scam",
        "scammer",
        "fraud",
        "fraudster",
        "thief",
        "liar",
        "crook",
        "arnaque",
        "arnaqueur",
        "arnaqueuse",
        "escroc",
        "escroquerie",
        "voleur",
        "voleuse",
        "menteur",
        "fraudeur",
        "nassab",
        "na9ab",
        "sarrak",
        "sara9",
        "7allab",
        "kadheb",
        "kadhab",
        "نصاب",
        "نصابة",
        "سارق",
        "سراق",
        "محتال",
        "كذاب",
        "حلاب",
        "تحيل",
    ],
}

# Module settings (each module owns its defaults).
DEFAULTS.update(_COMMUNITY_DEFAULTS)
DEFAULTS.update(_AI_DEFAULTS)
DEFAULTS.update(_MARKET_DEFAULTS)
DEFAULTS.update(_ORDER_DEFAULTS)
DEFAULTS.update(_STORE_ORDER_DEFAULTS)
DEFAULTS.update(_CONVERSATION_DEFAULTS)
DEFAULTS.update(_STORE_PAGE_DEFAULTS)
DEFAULTS.update(_TICKET_DEFAULTS)
DEFAULTS.update(_PROFILE_DEFAULTS)
DEFAULTS.update(_ACCOUNT_DEFAULTS)
DEFAULTS.update(_ACCOUNT_DATA_DEFAULTS)
DEFAULTS.update(_PREFERENCE_DEFAULTS)
DEFAULTS.update(_PUSH_DEFAULTS)
DEFAULTS.update(_ADDRESS_DEFAULTS)
DEFAULTS.update(_SAVED_DEFAULTS)
DEFAULTS.update(_SAVED_ALERTS_DEFAULTS)
DEFAULTS.update(_STORE_SETTINGS_DEFAULTS)
DEFAULTS.update(_STORE_TODAY_DEFAULTS)
DEFAULTS.update(_STORE_BOARD_DEFAULTS)
DEFAULTS.update(_STORE_ANALYSIS_DEFAULTS)
DEFAULTS.update(_STORE_MARKET_DEFAULTS)
DEFAULTS.update(_STORE_NOTICES_DEFAULTS)
DEFAULTS.update(_STORE_INBOX_DEFAULTS)
DEFAULTS.update(_LISTING_SELLER_DEFAULTS)
DEFAULTS.update(_PROOF_DEFAULTS)
DEFAULTS.update(_IDENTITY_DEFAULTS)
DEFAULTS.update(_BUYER_REPORT_DEFAULTS)
DEFAULTS.update(_GUIDE_DEFAULTS)

# Demo defaults (only with the demo tools on: APP_ENV=dev and DEMO_TOOLS). On demo day
# everything reaches the backend from one laptop and one IP (the web app's proxy, the
# e2e runs, the screenshot script, the rehearsal, then the jury demo), so the hourly
# per-IP limits were used up by a rehearsal alone and locked the scanner on stage.
# Same keys, wider defaults; a `settings` row still wins; production keeps DEFAULTS.
DEMO_DEFAULTS: dict[str, Any] = {
    "store_lookups_per_ip_per_hour": 1000,
    "card_checks_per_ip_per_hour": 1000,
    "otp_per_ip_hour": 500,
    "ai_assistant_anon_per_hour": 500,
}


def default_of(key: str) -> Any:
    """The default in force: DEMO_DEFAULTS with the demo tools on, else DEFAULTS."""
    if key in DEMO_DEFAULTS and get_settings().demo_tools_enabled:
        return DEMO_DEFAULTS[key]
    return DEFAULTS[key]


# One request reads dozens of settings (a few hundred call sites, most of them answered by the
# default because no row exists, which `session.get` never remembers: one query each time). So the
# rows are read once per session, in one query, and kept in `session.info` until something could
# have changed them: a flush that wrote one, the end of a transaction (commit, rollback,
# savepoint), or a statement that writes the table. While a `Setting` is pending in the session
# (added, edited or deleted, not flushed yet) the cache is bypassed and the old lookup runs, so a
# value set a line before is read at once.
_CACHE_KEY = "settings_rows"


def drop_settings_cache(session: AsyncSession | Session) -> None:
    """Forget the rows kept for this session (the next `get_setting` reads the table again)."""
    session.info.pop(_CACHE_KEY, None)


def _setting_pending(session: AsyncSession) -> bool:
    return any(
        isinstance(obj, Setting)
        for pending in (session.new, session.dirty, session.deleted)
        for obj in pending
    )


@event.listens_for(Session, "after_flush")
def _flushed(session: Session, flush_context) -> None:
    if any(
        isinstance(obj, Setting)
        for pending in (session.new, session.dirty, session.deleted)
        for obj in pending
    ):
        drop_settings_cache(session)


@event.listens_for(Session, "after_transaction_end")
def _ended(session: Session, transaction) -> None:
    drop_settings_cache(session)  # a commit, a rollback, a savepoint released or rolled back


@event.listens_for(Session, "do_orm_execute")
def _statement(state) -> None:
    if state.is_select:
        return
    if any(m.class_ is Setting for m in state.all_mappers) or (
        getattr(state.statement, "table", None) is Setting.__table__  # a core insert / update
    ):
        drop_settings_cache(state.session)


async def get_setting(session: AsyncSession, key: str) -> Any:
    if _setting_pending(session):
        row = await session.get(Setting, key)  # flushes first: the pending value is seen
        return row.value if row is not None else default_of(key)
    rows = session.info.get(_CACHE_KEY)
    if rows is None:
        rows = session.info[_CACHE_KEY] = {
            k: v for k, v in (await session.execute(select(Setting.key, Setting.value))).all()
        }
    if key in rows:
        return rows[key]
    return default_of(key)
