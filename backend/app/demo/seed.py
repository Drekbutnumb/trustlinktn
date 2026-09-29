"""Demo world for the jury: realistic Tunisian cases, every feature in a known state.

    uv run python -m app.demo.seed --yes-wipe [--admin-phone "22 123 456"]
        [--moderator-phone "20 111 222" --moderator-phone "20 333 444"]

WIPES all data first (lookup tables and settings are kept). Everything is generated
(images, chats, numbers); nothing is fetched from the internet and no message is
sent (background jobs created while seeding are cleared at the end).
Store handles end with ".demo" so they can't be confused with real accounts.
Sign in as any demo account with its number: the OTP code appears in the backend log
(or use the dev account switcher, GET /api/v1/dev/personas).

Changing the demo later:
- a new account (moderator, store, buyer): one line in app/demo/personas.py;
- a new story: one `async def scene_...` method below, added to SCENES (order matters:
  later scenes may use what earlier ones created, kept on `self`).
Then re-run the seed. The cheat sheet printed at the end lists the ids the demo needs.
"""

import argparse
import asyncio
import hashlib
import re
import sys
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, text, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.db import SessionLocal, engine
from app.demo import art
from app.demo.personas import PERSONAS, PHONES
from app.models.claims import Claim, ClaimEntry, Evidence, Redaction
from app.models.commerce import Carrier, CarrierRepresentative, Order
from app.models.credibility import TrustScore
from app.models.identity import IdentifierLink, Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.users import User
from app.redis_client import create_redis
from app.services import embeddings, maintenance, receipts
from app.services.appeals import AppealService
from app.services.browser import PageFetch
from app.services.claims import ClaimsService
from app.services.credibility import apply_claim_closed
from app.services.evidence_processing import process_evidence
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.image_index import ImageIndexService
from app.services.moderation import ModerationService
from app.services.orders import OrderService
from app.services.originals import OriginalsService
from app.services.outcomes import OutcomeService
from app.services.ownership import new_code
from app.services.ratings import RatingService
from app.services.redaction import RedactionService
from app.services.store_check import StoreCheckService
from app.services.threads import ThreadService
from app.services.trust_cards import TrustCardService, card_url
from app.services.trust_score import SIDES, TrustScoreService
from app.storage import create_s3_client

DATA_TABLES = [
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
PRODUCTS = ["SAC CUIR", "NIKE AIR 42", "ROBE ETE", "MONTRE", "PARFUM", "CASQUE"]
STOLEN = [0, 2, 3, 4]  # product photos bestdeals copies from chic
# When TrustLinkTN first saw each store (the fact sheet's "first seen"): Chic is old,
# BestDeals renamed itself recently, the new shop just appeared.
STORE_AGE_DAYS = {
    CHIC: 420,
    BESTDEALS_OLD: 200,
    BESTDEALS: 35,
    MODE: 260,
    ELECTRO: 90,
    NEWSHOP: 6,
}


DEMO_CARRIER = "colisexpress"  # fictional: demo reports never name a real company


class Seeder:
    def __init__(self, session, redis, s3, bucket, s3_public=None):
        self.s, self.redis, self.s3, self.bucket = session, redis, s3, bucket
        self.crypto = get_crypto()
        self.identity = IdentityService(session, self.crypto)
        self.redaction = RedactionService(session, s3, s3_public or s3, bucket)
        self.users: dict[str, User] = {}
        self.evidence_of: dict[uuid.UUID, list[uuid.UUID]] = {}  # claim id -> its evidence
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
        user = User(
            phone_identifier_id=ident.id, role_code=role, display_name=label.split(" (")[0][:64]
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
    ) -> Claim:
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
        return claim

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
        await self.age_stores()
        # Scores of every target (buyers and carriers too), as the nightly job would.
        await TrustScoreService(self.s).recompute_all()
        await self.s.flush()
        await self.check_tiers()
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

    SCENES = (
        "scene_chic",
        "scene_bestdeals",
        "scene_mode",
        "scene_chic_commerce",
        "scene_refused_parcels",
        "scene_delivery",
        "scene_live_queues",
        "scene_moderation_stages",
    )

    async def scene_chic(self) -> None:
        """1. Chic Store: honest, verified, originals registered."""
        u = self.users
        chic = await self.verified_store(u["chic_owner"], CHIC, days_ago=120)
        originals = OriginalsService(self.s, self.s3, self.bucket, self.crypto)
        for i, label in enumerate(PRODUCTS):
            ev = await self.evidence(u["chic_owner"], "original_photo", art.product_photo(i, label))
            await originals.register(u["chic_owner"], ev, None)
        await self.snapshot(
            chic,
            {
                f"https://demo.trustlink.tn/chic/{i}.jpg": art.product_photo(i, PRODUCTS[i])
                for i in range(3)
            },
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
                f"https://demo.trustlink.tn/bestdeals/{i}.jpg": art.product_photo(
                    i, PRODUCTS[i], copy=True
                )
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
                ("listing_screenshot", art.product_photo(0, "SAC CUIR", copy=True)),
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
            text_="Commandit taille L, jatni M.",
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
            art.tracking_screenshot("Aramex", "AR99812", "Livré - taille L"),
        )
        await ThreadService(self.s, self.redis, self.crypto).add_entry(
            u["mode_owner"],
            c4.id,
            "response",
            "Le colis contenait bien la taille L (bon de livraison et photo au départ).",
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
                # a screenshot of the listing (not the store's own file)
                ("listing_screenshot", art.product_photo(1, "NIKE AIR 42", copy=True)),
                ("item_photo", art.product_photo(10, "NIKE ROUGE")),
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
                        art.tracking_screenshot("Aramex", tracking, "Refusé par le client"),
                    ),
                ],
                amount="75.000",
                days_ago=10,
                order_id=o.id,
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
        )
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
            art.tracking_screenshot("Aramex", "AR99977", "Livré - colis contrôlé"),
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
        return claim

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


async def main(admin_phones: list[str], moderator_phones: list[str]) -> None:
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
    print("        mode.sfax.demo (Facebook), electro.bizerte.demo (Facebook, unverified)")
    for line in report:
        print(" -", line)
    print("\nCheat sheet (ids for docs/demo-script.md):")
    for what, value in sorted(seeder.cheat, key=_step):
        print(f"  {what}:\n      {value}")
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
    args = parser.parse_args()
    if not args.yes_wipe:
        parser.error("this wipes all data; run again with --yes-wipe")
    asyncio.run(main(args.admin_phone, args.moderator_phone))
