from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.demo import art
from app.demo.personas import PHONES
from app.demo.seed_world import (
    BESTDEALS,
    BESTDEALS_OLD,
    CHIC,
    CHIC_ORIGINALS,
    DEMO_CARRIER,
    MODE,
    PRODUCTS,
    REPOSTED,
    STOLEN,
    chic_original,
)
from app.models.claims import (
    Claim,
)
from app.models.commerce import CarrierRepresentative, Order
from app.services import maintenance, receipts
from app.services.business_phone import BusinessPhoneService
from app.services.identity.normalize import normalize_phone
from app.services.orders import OrderService
from app.services.originals import OriginalsService
from app.services.outcomes import OutcomeService
from app.services.ratings import RatingService
from app.services.threads import ThreadService
from app.services.trust_cards import TrustCardService, card_url
from app.services.trust_score import TrustScoreService


class ClaimScenes:
    async def scene_chic(self) -> None:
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
                ("listing_screenshot", art.copied(chic_original(0))),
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
        u = self.users
        scores = TrustScoreService(self.s)
        await self.verified_store(u["mode_owner"], MODE, days_ago=200)
        c4 = await self.claim(
            u["buyer_karim"],
            {"type": "profile", "value": MODE},
            type_code="wrong_variant",
            title="Taille différente de la commande",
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
        self.c4 = c4
        self.cheat.append(("Step 7: Mode Sfax claim answered with a delivery slip", str(c4.id)))

    async def scene_chic_commerce(self) -> None:
        u = self.users
        scores = TrustScoreService(self.s)
        c5 = await self.claim(
            u["buyer_ines"],
            {"type": "profile", "value": CHIC},
            type_code="different_product",
            title="Couleur différente",
            text_="Jatni couleur okhra, 7kit m3ahom w rajja3ouli flousi.",
            kinds=[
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
            await self.s.execute(
                update(Order)
                .where(Order.id == o.id)
                .values(created_at=datetime.now(UTC) - timedelta(days=2 + i % 3))
            )
            if i < 2:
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
        u = self.users
        linked = self.refused_claims[0]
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
            await self.s.execute(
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
