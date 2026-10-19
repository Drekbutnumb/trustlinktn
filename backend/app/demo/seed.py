import argparse
import asyncio
import hashlib
import re
import sys
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select, text, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.rate_limit import counter_key
from app.db import SessionLocal, engine
from app.demo.ai_evidence import build_ai_evidence
from app.demo.live_claim import FOLDER as LIVE_FOLDER
from app.demo.live_claim import LiveKit, write_live_kit
from app.demo.moderation import build_moderation
from app.demo.personas import DEMO_EMAIL_DOMAIN, DEMO_PASSWORD, PERSONAS, PHONES, nickname
from app.demo.rules_accounts import build_rules_accounts
from app.demo.score_identity import build_score_identity
from app.demo.seed_helpers import SeedHelpers
from app.demo.seed_posts import DEMO_POSTS
from app.demo.seed_scenes_claims import ClaimScenes
from app.demo.seed_scenes_more import MoreScenes
from app.demo.seed_world import (
    ACCOUNT_AGE_DAYS,
    BESTDEALS,
    BESTDEALS_OLD,
    CHIC,
    CHIC_ORIGINALS,
    COMMUNITIES,
    DATA_TABLES,
    DEMO_CARRIER,
    ELECTRO,
    JASMIN,
    MODE,
    MONTRES,
    MORE_DISPUTES,
    STORE_AGE_DAYS,
    chic_original,
)
from app.demo.store_numbers import build_store_numbers
from app.models.ai import WatcherAlert
from app.models.claims import (
    Claim,
    ClaimEntry,
    ClaimResolution,
    ClaimType,
    Evidence,
    Redaction,
)
from app.models.commerce import Carrier
from app.models.credibility import TrustScore
from app.models.identity import IdentifierLink, Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.users import User
from app.redis_client import create_redis
from app.services import embeddings
from app.services.ai import watcher
from app.services.claims import DAILY_CLAIMS_WINDOW, ClaimsService, daily_claims_key
from app.services.credibility import apply_claim_closed
from app.services.email import email_hmac, encrypt_email
from app.services.evidence_processing import process_evidence
from app.services.guide.service import GUIDE_START
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.moderation import ModerationService
from app.services.ownership import new_code
from app.services.passwords import hash_password
from app.services.redaction import RedactionService
from app.services.settings import get_setting
from app.services.trust_score import SIDES, TrustScoreService
from app.storage import create_s3_client

__all__ = [
    "BESTDEALS",
    "BESTDEALS_OLD",
    "CHIC",
    "CHIC_ORIGINALS",
    "COMMUNITIES",
    "DEMO_CARRIER",
    "DEMO_POSTS",
    "ELECTRO",
    "JASMIN",
    "MODE",
    "MONTRES",
    "MORE_DISPUTES",
    "Seeder",
    "chic_original",
    "main",
    "mark_guide_seen",
]


class Seeder(ClaimScenes, MoreScenes, SeedHelpers):
    def __init__(self, session, redis, s3, bucket, s3_public=None):
        self.s, self.redis, self.s3, self.bucket = session, redis, s3, bucket
        self.s3_public = s3_public or s3
        self.crypto = get_crypto()
        self.demo_password_hash = hash_password(DEMO_PASSWORD)
        self.identity = IdentityService(session, self.crypto)
        self.redaction = RedactionService(session, s3, s3_public or s3, bucket)
        self.users: dict[str, User] = {}
        self.evidence_of: dict[uuid.UUID, list[uuid.UUID]] = {}
        self.filed_ago: dict[uuid.UUID, timedelta] = {}
        self.report: list[str] = []
        self.cheat: list[tuple[str, str]] = []
        self.mismatches: list[str] = []

    async def accounts(self) -> None:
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
        e164 = normalize_phone(phone)
        ident, _ = await self.identity.add("phone", e164, source="demo")
        user = await self.s.scalar(select(User).where(User.phone_identifier_id == ident.id))
        if user is None:
            user = User(phone_identifier_id=ident.id, role_code=role)
            self.s.add(user)
        user.role_code = role
        user.password_hash = user.password_hash or self.demo_password_hash
        await self.s.flush()
        return f"{role.capitalize()}: {mask_phone(e164)} (password + SMS code)"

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
        kit = await write_live_kit(self.s, folder)
        if kit.persona is None:
            self.mismatches.append("live claim: no demo buyer is in good standing to file it")
        else:
            await self.forget_daily_limit(self.users[kit.persona].id)
        self.cheat.append(("Step 23: a live claim that goes public at once", kit.line()))
        return kit

    async def forget_daily_limit(self, user_id: uuid.UUID) -> None:
        if self.redis is not None:
            await self.redis.delete(counter_key(daily_claims_key(user_id), DAILY_CLAIMS_WINDOW))

    async def review_boxes(self, claim_id: uuid.UUID) -> None:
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
        if claim.case_number:
            await self.redaction.publish_claim(claim.id, self.users["moderator"])

    async def close(self, claim: Claim) -> None:
        await apply_claim_closed(self.s, self.redis, claim.id)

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
        await TrustScoreService(self.s).recompute_all()
        await self.s.flush()
        await self.check_tiers()
        await self.watch()
        return self.report

    async def demo_carrier(self) -> None:
        if await self.s.get(Carrier, DEMO_CARRIER) is None:
            self.s.add(Carrier(code=DEMO_CARRIER, name="ColisExpress", active=True))
            await self.s.flush()

    async def age_stores(self) -> None:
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


def _step(item: tuple[str, str]) -> int:
    m = re.match(r"Step (\d+)", item[0])
    return int(m.group(1)) if m else 99


async def mark_guide_seen(session) -> int:
    result = await session.execute(
        text(
            "INSERT INTO user_guides (user_id, guide, status, dismissed_at) "
            "SELECT id, :guide, 'dismissed', now() FROM users "
            "ON CONFLICT (user_id, guide) DO NOTHING"
        ),
        {"guide": GUIDE_START},
    )
    return result.rowcount


GUIDE_OFF = (
    "Guide: opens on each account's first visit; turn it off: Système › Réglages › "  # noqa: RUF001
    "guide_auto_start = false, or 'Ne plus afficher'"
)
GUIDE_ASK = "it opens from the account menu (Guide de démarrage) or Paramètres › Aide"  # noqa: RUF001


async def main(
    admin_phones: list[str], moderator_phones: list[str], guide_seen: bool = False
) -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    settings = get_settings()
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
            await session.execute(text("TRUNCATE outbox"))
            await build_moderation(seeder)
            await build_ai_evidence(seeder)
            await build_score_identity(seeder)
            await build_store_numbers(seeder)
            await seeder.live_claim_kit()
            await build_rules_accounts(seeder)
            guide_rows = await mark_guide_seen(session) if guide_seen else 0
            await session.commit()
    finally:
        await redis.aclose()
        await engine.dispose()

    print("\nDemo data ready.\n")
    print("Accounts (sign in with the number; the code is in the backend log; staff: the number,")
    print(f"the password {DEMO_PASSWORD}, then the code; or /dev/login-as without a code):")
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
