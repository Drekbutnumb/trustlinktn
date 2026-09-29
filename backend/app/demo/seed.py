"""Demo world for the jury: realistic Tunisian cases, every feature in a known state.

    uv run python -m app.demo.seed --yes-wipe [--admin-phone "22 123 456"]

WIPES all data first (lookup tables and settings are kept). Everything is generated
(images, chats, numbers); nothing is fetched from the internet and no message is
sent (background jobs created while seeding are cleared at the end).
Store handles end with ".demo" so they can't be confused with real accounts.
Sign in as any demo account with its number: the OTP code appears in the backend log.
"""

import argparse
import asyncio
import hashlib
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select, text, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.db import SessionLocal, engine
from app.demo import art
from app.models.claims import Claim, Evidence
from app.models.commerce import CarrierRepresentative, Order
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.users import User
from app.redis_client import create_redis
from app.services import maintenance, receipts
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
from app.services.store_check import StoreCheckService
from app.services.threads import ThreadService
from app.services.trust_cards import TrustCardService, card_url
from app.services.trust_score import TrustScoreService
from app.storage import create_s3_client

DATA_TABLES = [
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

PHONES = {
    "moderator": "20 400 100",
    "moderator2": "20 400 200",
    "chic_owner": "98 100 200",
    "mode_owner": "97 300 400",
    "newshop_owner": "95 222 333",
    "buyer_amira": "22 510 101",
    "buyer_youssef": "23 510 102",
    "buyer_salma": "24 510 103",
    "buyer_karim": "25 510 104",
    "buyer_ines": "26 510 105",
    "buyer_mehdi": "27 510 106",
    "buyer_problem": "29 510 107",
    "intigo_rep": "20 700 900",
    "agent_intigo": "53 700 301",
    "bestdeals_chat": "50 610 201",
    "bestdeals_parcel": "52 610 202",
}
CHIC = "https://www.instagram.com/chic.store.demo/"
BESTDEALS_OLD = "https://www.tiktok.com/@bestdeals.demo"
BESTDEALS = "https://www.tiktok.com/@bestdeals.tn.demo"
MODE = "https://www.facebook.com/mode.sfax.demo"
ELECTRO = "https://www.facebook.com/electro.bizerte.demo"
NEWSHOP = "https://www.instagram.com/nouveau.shop.demo/"
PRODUCTS = ["SAC CUIR", "NIKE AIR 42", "ROBE ETE", "MONTRE", "PARFUM", "CASQUE"]
STOLEN = [0, 2, 3, 4]  # product photos bestdeals copies from chic


class Seeder:
    def __init__(self, session, redis, s3, bucket):
        self.s, self.redis, self.s3, self.bucket = session, redis, s3, bucket
        self.crypto = get_crypto()
        self.identity = IdentityService(session, self.crypto)
        self.users: dict[str, User] = {}

    # ---------- basics ----------

    async def user(self, key: str, role: str = "user", age_days: int = 120) -> User:
        ident, _ = await self.identity.add("phone", PHONES[key], source="demo")
        user = User(phone_identifier_id=ident.id, role_code=role, display_name=key.split("_")[-1])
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
        )
        await self.s.flush()
        return claim

    async def approve(self, claim: Claim, note: str | None = None) -> None:
        await ModerationService(self.s, self.crypto).approve(
            self.users["moderator"], claim.id, None, note
        )

    async def close(self, claim: Claim) -> None:
        await apply_claim_closed(self.s, self.redis, claim.id)

    # ---------- the world ----------

    async def run(self, admin_phone: str | None) -> list[str]:
        report: list[str] = []
        for k in ("moderator", "moderator2"):
            await self.user(k, role="moderator", age_days=200)
        for k in ("chic_owner", "mode_owner", "newshop_owner"):
            await self.user(k, age_days=300)
        for k in (
            "buyer_amira",
            "buyer_youssef",
            "buyer_salma",
            "buyer_karim",
            "buyer_ines",
            "buyer_mehdi",
            "buyer_problem",
        ):
            await self.user(k, age_days=150)
        if admin_phone:
            ident, _ = await self.identity.add("phone", normalize_phone(admin_phone), source="demo")
            admin = await self.s.scalar(select(User).where(User.phone_identifier_id == ident.id))
            if admin is None:
                self.s.add(User(phone_identifier_id=ident.id, role_code="admin"))
            else:
                admin.role_code = "admin"
            await self.s.flush()
            report.append(f"Admin: {mask_phone(normalize_phone(admin_phone))}")
        u = self.users

        # 1. Chic Store: honest, verified, originals registered, happy buyers.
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

        # 2. BestDeals (TikTok): renamed, photos copied from Chic, 3 independent claims.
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
        report.append(
            f"BestDeals (TikTok, renamed): tier {row.tier}, 3 independent claims, "
            f"photos copied from Chic; linked numbers {mask_phone(normalize_phone(chat_phone))}"
            f" and {mask_phone(normalize_phone(parcel_phone))}"
        )

        # 3. Mode Sfax: verified store that answered a claim with evidence.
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

        # 4. Chic: a settled claim (refunded), orders, ratings, receipt, trust card.
        c5 = await self.claim(
            u["buyer_ines"],
            {"type": "profile", "value": CHIC},
            type_code="different_product",
            title="Couleur différente",
            text_="Jatni couleur okhra, 7kit m3ahom w rajja3ouli flousi.",
            kinds=[
                ("listing_screenshot", art.product_photo(1, "NIKE AIR 42")),
                ("item_photo", art.product_photo(10, "NIKE ROUGE")),
                (
                    "chat_screenshot",
                    art.chat_screenshot(
                        "Chic Store",
                        [("me", "couleur mouch hiya"), ("them", "sorry, nraj3oulek flousek")],
                    ),
                ),
            ],
            amount="189.500",
            days_ago=60,
        )
        await self.approve(c5)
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
            await ratings.rate(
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
                comment="Conforme",
            )
            if i == 0:
                number, issued = receipts.issue(o)
                o.receipt_number, o.receipt_issued_at = number, issued
                report.append(f"Receipt to verify: {receipts.verify_url(number)}")
        shipped = await self.order(orders, u["chic_owner"], "buyer_salma", "PARFUM", "120.000")
        await orders.confirm(u["buyer_salma"], shipped.confirm_token)
        await orders.set_status(u["chic_owner"], shipped.id, "shipped", None, "AR2001")

        # 5. A buyer who refuses parcels, reported by two verified stores.
        for owner_key in ("chic_owner", "mode_owner"):
            o = await self.order(orders, u[owner_key], "buyer_problem", "CASQUE", "75.000")
            await orders.set_status(u[owner_key], o.id, "confirmed", None, None)
            await orders.set_status(u[owner_key], o.id, "shipped", None, "AR3001")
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
                    (
                        "chat_screenshot",
                        art.chat_screenshot(
                            "Client", [("them", "ey confirmit, ab3ath"), ("me", "c bon ba3thneh")]
                        ),
                    ),
                    (
                        "delivery_slip",
                        art.tracking_screenshot("Aramex", "AR3001", "Refusé par le client"),
                    ),
                ],
                amount="75.000",
                days_ago=10,
            )
            c.order_id = o.id
            await self.approve(c)
            await self.s.execute(
                update(Claim)
                .where(Claim.id == c.id)
                .values(response_deadline=datetime.now(UTC) - timedelta(hours=1))
            )
        await maintenance.close_unanswered(self.s)

        # 5b. Delivery: the refused-parcel buyer shows the agent never called; a store's
        #     COD cash not paid back; the company's representative settles another one.
        last_refusal = await self.s.scalar(
            select(Claim)
            .where(Claim.claim_type_code == "refused_on_delivery")
            .order_by(Claim.created_at.desc())
        )
        agent_report = await self.delivery_claim(
            u["buyer_problem"],
            {"type": "phone", "value": PHONES["agent_intigo"]},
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
                        "Intigo", "IN-44102", "Client injoignable (19/09 10:05)"
                    ),
                ),
            ],
            timeline=[
                {"at": "2026-09-19T09:40", "event": "Colis en livraison selon le suivi"},
                {"at": "2026-09-19T10:05", "event": "Marqué 'injoignable'"},
                {"at": "2026-09-19T18:00", "event": "Aucun appel dans mon journal"},
            ],
            related=last_refusal.id if last_refusal else None,
        )
        await self.approve(agent_report)
        unpaid = await self.delivery_claim(
            u["chic_owner"],
            {"type": "carrier", "value": "intigo"},
            "cod_not_remitted",
            "Contre-remboursement non reversé (3 colis)",
            "3 colis livrés en août, 267 DT encaissés, toujours pas reversés.",
            [
                ("remittance_statement", art.receipt_photo("Relevé Intigo", "0.000", "AOUT-2026")),
                ("tracking_screenshot", art.tracking_screenshot("Intigo", "IN-3301", "Livré")),
            ],
            as_store=True,
            amount="267.000",
        )
        await self.approve(unpaid)
        rep_user = await self.user("intigo_rep", age_days=90)
        self.s.add(
            CarrierRepresentative(user_id=rep_user.id, carrier_code="intigo", granted_by=None)
        )
        await self.s.flush()
        settled = await self.delivery_claim(
            u["mode_owner"],
            {"type": "carrier", "value": "intigo"},
            "cod_not_remitted",
            "Paiement COD en retard",
            "Paiement de septembre en retard de 3 semaines.",
            [
                ("remittance_statement", art.receipt_photo("Relevé Intigo", "0.000", "SEPT-2026")),
                ("tracking_screenshot", art.tracking_screenshot("Intigo", "IN-3390", "Livré")),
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
        report.append(
            "Delivery: buyer_problem reported the Intigo agent (linked to the refused "
            "parcel claim); Intigo has 1 open COD report + 1 settled "
            "(representative: 20 700 900)"
        )

        # 6. Queues for the live demo: a claim to review, a store to verify, a pending
        #    rating, an open appeal.
        await self.claim(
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
        newshop = await self.profile(NEWSHOP)
        ch = OwnershipChallenge(
            user_id=u["newshop_owner"].id,
            profile_id=newshop.id,
            code=new_code(),
            status="pending_review",
            method="screenshot",
            expires_at=datetime.now(UTC) + timedelta(hours=40),
            evidence_id=await self.evidence(
                u["newshop_owner"],
                "profile_screenshot",
                art.chat_screenshot(
                    "nouveau.shop.demo", [("them", "Bio: vêtements femme | TL-DEMO42")]
                ),
            ),
        )
        self.s.add(ch)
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
        from app.services.appeals import AppealService

        await AppealService(self.s, self.redis, self.crypto).file(
            u["buyer_karim"],
            "claim_outcome",
            c4.id,
            "J'ai la vidéo d'ouverture du colis qui montre l'étiquette M, je peux l'envoyer.",
        )

        card = await TrustCardService(self.s, self.redis, self.crypto).create(u["chic_owner"], None)
        report.append(f"Chic Store trust card: {card_url(card.slug)}")
        await self.s.flush()
        return report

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
            carrier_code="intigo",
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
            delivery_company="Intigo",
            tracking_number=None,
            city="Tunis",
            note=None,
            ip=None,
        )
        return created.order


async def main(admin_phone: str | None) -> None:
    settings = get_settings()
    redis = create_redis()
    s3 = create_s3_client()
    try:
        async with SessionLocal() as session:
            await session.execute(text(f"TRUNCATE {', '.join(DATA_TABLES)} CASCADE"))
            await redis.flushdb()
            seeder = Seeder(session, redis, s3, settings.s3_bucket_evidence)
            report = await seeder.run(admin_phone)
            # Nothing should run in the background for demo data (no real fetches, no messages).
            await session.execute(text("TRUNCATE outbox"))
            await session.commit()
    finally:
        await redis.aclose()
        await engine.dispose()

    print("\nDemo data ready.\n")
    print("Accounts (sign in with the number; the code is in the backend log):")
    for key, phone in PHONES.items():
        if not key.startswith("bestdeals"):
            print(f"  {key:15} {phone}")
    print("\nStores: chic.store.demo (Instagram), bestdeals.tn.demo (TikTok, ex bestdeals.demo),")
    print("        mode.sfax.demo (Facebook), electro.bizerte.demo (Facebook, unverified)")
    for line in report:
        print(" -", line)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(prog="app.demo.seed")
    parser.add_argument("--yes-wipe", action="store_true", help="required: wipes all data")
    parser.add_argument("--admin-phone", help="your number: made admin")
    args = parser.parse_args()
    if not args.yes_wipe:
        parser.error("this wipes all data; run again with --yes-wipe")
    asyncio.run(main(args.admin_phone))
