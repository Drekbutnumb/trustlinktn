from collections import defaultdict
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select, update

from app.demo import art
from app.demo.account import build_account
from app.demo.account_data import build_account_data
from app.demo.bench import build_bench
from app.demo.drawn_gaps import build_drawn_gaps
from app.demo.market import COMMUNITY_CATEGORIES, build_market
from app.demo.preferences import build_preferences
from app.demo.profiles import build_profiles
from app.demo.proofs import build_proofs
from app.demo.reviews import build_reviews
from app.demo.saved import build_saved
from app.demo.saved_alerts import build_saved_alerts
from app.demo.seed_posts import DEMO_POSTS
from app.demo.seed_world import (
    CHIC,
    COMMUNITIES,
    COMMUNITY_FOLLOWS,
    DEMO_CARRIER,
    ELECTRO,
    MODE,
    MONTRES,
    MORE_DISPUTES,
    NEWSHOP,
    PROMO,
    STORE_FOLLOWS,
    STORE_OF,
    TEACH_EXAMPLES,
    Talk,
)
from app.demo.store_analysis import build_store_analysis
from app.demo.store_board import build_store_board
from app.demo.store_market import build_store_market
from app.demo.store_page import build_store_page
from app.demo.store_settings import build_store_settings
from app.demo.store_today import build_store_today
from app.demo.tickets import build_tickets
from app.models.ai import AiModel
from app.models.community import Comment, Media, Post
from app.models.ownership import OwnershipChallenge
from app.services.ai import dashboard as ai_dashboard
from app.services.ai import fasttrack, training
from app.services.ai.community_ai import analyze_media
from app.services.ai.internal import CLAIM_TYPE
from app.services.appeals import AppealService
from app.services.community.comments import CommentService
from app.services.community.communities import CommunityService
from app.services.community.discovery import DiscoveryService
from app.services.community.media import MediaService
from app.services.community.moderation import ContentModerationService, report_from_ai
from app.services.community.posts import PostService
from app.services.community.reactions import ReactionService
from app.services.moderation import ModerationService
from app.services.ownership import new_code
from app.services.ratings import RatingService
from app.services.threads import ThreadService
from app.services.trust_cards import TrustCardService, card_url


class MoreScenes:
    async def scene_live_queues(self) -> None:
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
            filed_ago=timedelta(hours=21),
        )
        self.electro = electro
        self.cheat.append(
            ("Step 5: claim waiting in the moderation queue (Electro)", str(electro.id))
        )
        newshop = await self.profile(NEWSHOP)
        code = new_code()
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
        u = self.users
        await self.verified_store(u["promo_owner"], PROMO, days_ago=20)
        self.stores = {name: await self.profile(url) for name, url in STORE_OF.items()}
        media = MediaService(self.s, None, self.s3, self.s3_public, self.bucket)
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
                product_category_code=COMMUNITY_CATEGORIES.get(slug),
            )
        members: dict[str, set[str]] = defaultdict(set)
        for who, slugs in COMMUNITY_FOLLOWS.items():
            for slug in slugs.split():
                await communities.follow(self.who(who), slug)
                members[slug].add(who)

        self.posts: dict[str, Post] = {}
        self.talks: dict[str, Comment] = {}
        threads: dict[str, list[Comment]] = {}
        for spec in sorted(DEMO_POSTS, key=lambda p: -p.hours_ago):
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
            for who in sorted(members[spec.community] | active):
                await posts.record_view(post, self.who(who))
            if spec.accepted:
                await comments.accept(self.who(spec.who), post.id, self.talks[spec.accepted].id)

        discovery = DiscoveryService(self.s, self.redis, self.crypto)
        for store, names in STORE_FOLLOWS.items():
            for who in names.split():
                await discovery.set_follow(self.who(who), self.stores[store].id, True)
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
        for name in training.SPECS:
            await training.ensure_model(self.s, name)
        await self.s.execute(
            update(AiModel)
            .values(created_at=datetime.now(UTC) - timedelta(days=14))
            .execution_options(synchronize_session=False)
        )
        await self.s.flush()

    async def scene_ai_learning(self) -> None:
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
        result.row.created_at = datetime.now(UTC) - timedelta(hours=20)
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
                filed_ago=(
                    timedelta(days=row.days_ago - 1, hours=2, minutes=17 + len(made))
                    if row.verify
                    else timedelta(hours=2 + 3 * len(made), minutes=7)
                ),
            )
            if row.verify:
                await self.approve(claim)
                outcome = "verified"
            else:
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
            filed_ago=timedelta(hours=26, minutes=13),
        )
        await fasttrack.analyze_claim(self.s, delayed.id, self.crypto, wait=False)
        self.report.append(
            "More public disputes: "
            + ", ".join(f"{t} ({o})" for t, o in made)
            + ", ColisExpress delay"
        )

    async def scene_market(self) -> None:
        await build_market(self, {"chic_owner": CHIC, "mode_owner": MODE, "promo_owner": PROMO})
        cards = TrustCardService(self.s, self.redis, self.crypto)
        for key in ("mode_owner", "darrayhana_owner", "safa_owner"):
            card = await cards.create(self.users[key], None)
            self.report.append(f"{key} trust card: {card_url(card.slug)}")

    async def scene_tickets(self) -> None:
        await build_tickets(self, {"chic": CHIC, "mode": MODE})

    async def scene_store_page(self) -> None:
        await build_store_page(self, {"chic": CHIC, "mode": MODE})

    async def scene_profiles(self) -> None:
        await build_profiles(self)

    async def scene_account(self) -> None:
        await build_account(self)

    async def scene_preferences(self) -> None:
        await build_preferences(self)

    async def scene_saved(self) -> None:
        await build_saved(self)

    async def scene_saved_alerts(self) -> None:
        await build_saved_alerts(self)

    async def scene_store_settings(self) -> None:
        await build_store_settings(self)

    async def scene_account_data(self) -> None:
        await build_account_data(self)

    async def scene_store_board(self) -> None:
        await build_store_board(self, {"chic": CHIC})

    async def scene_store_today(self) -> None:
        await build_store_today(self, {"chic": CHIC}, art.edited)

    async def scene_store_analysis(self) -> None:
        await build_store_analysis(self, {"chic": CHIC})

    async def scene_store_market(self) -> None:
        await build_store_market(self, {"chic": CHIC, "mode": MODE, "promo": PROMO})

    async def scene_bench(self) -> None:
        await build_bench(self, {"chic": CHIC})

    async def scene_reviews(self) -> None:
        await build_reviews(self, {"chic": CHIC})

    async def scene_drawn_gaps(self) -> None:
        await build_drawn_gaps(self, {"chic": CHIC})

    async def scene_proofs(self) -> None:
        await build_proofs(self)
