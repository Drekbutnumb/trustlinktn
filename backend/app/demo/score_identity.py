from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, select, update

from app.demo import art
from app.demo.bench import _account
from app.models.ai import WatcherAlert
from app.models.claims import Claim
from app.models.identity import Identifier
from app.models.system import OutboxJob
from app.models.users import OtpChallenge, User
from app.services.ai import watcher
from app.services.claims import ClaimsService
from app.services.trust_score import TOP_TIER, TrustScoreService

STORE = "https://www.facebook.com/goldphones.ariana.demo"
STORE_NAME = "Gold Phones Ariana"
HOME_NETWORK = "203.0.113.7"
OTHER_NETWORK = "198.51.100.20"
TYPE = "paid_not_received"


@dataclass(frozen=True)
class Reporter:
    key: str
    phone: str
    nickname: str
    label: str
    created_ago: timedelta
    network: str | None
    filed_ago: timedelta
    amount: str


REPORTERS = (
    Reporter(
        "gold_rim",
        "21 960 301",
        "rim.k",
        "Rim K.",
        timedelta(days=3),
        HOME_NETWORK,
        timedelta(hours=27),
        "320",
    ),
    Reporter(
        "gold_skander",
        "21 960 302",
        "skander.b",
        "Skander B.",
        timedelta(days=3, minutes=-40),
        HOME_NETWORK,
        timedelta(hours=26),
        "290",
    ),
    Reporter(
        "gold_aziz",
        "21 960 303",
        "aziz.m",
        "Aziz M.",
        timedelta(days=2),
        OTHER_NETWORK,
        timedelta(hours=22),
        "310",
    ),
    Reporter(
        "gold_nadia",
        "21 960 304",
        "nadia.r",
        "Nadia R.",
        timedelta(days=140),
        None,
        timedelta(hours=30),
        "450",
    ),
)

CHAT = [
    ("me", "Bonsoir, j'ai payé l'iPhone 13 par D17 hier."),
    ("them", "Oui reçu, envoi demain matin inchallah"),
    ("me", "Toujours rien, vous pouvez me donner le suivi ?"),
]
NADIA_CHAT = [
    ("me", "J'ai envoyé 450 DT pour le Galaxy S22."),
    ("them", "C'est noté madame, livraison sous 48h"),
    ("me", "Ça fait une semaine, aucune réponse."),
]


def _files(r: Reporter, rim_chat: bytes) -> list[tuple[str, bytes]]:
    receipt = art.payment_screenshot(
        "D17", f"{r.amount},000", f"D17-{r.phone[-3:]}88", STORE_NAME, "il y a 9 jours"
    )
    if r.key == "gold_aziz":
        chat = art.copied(rim_chat, width=520, quality=68)
    elif r.key == "gold_nadia":
        chat = art.chat_screenshot(STORE_NAME, NADIA_CHAT, "21:05", variant=4)
    elif r.key == "gold_skander":
        chat = art.chat_screenshot(STORE_NAME, CHAT[:2], "09:12", variant=2)
    else:
        chat = rim_chat
    return [("payment_receipt", receipt), ("chat_screenshot", chat)]


async def _signed_up_on(seeder, user: User, network: str, at: datetime) -> None:
    phone_hmac = await seeder.s.scalar(
        select(Identifier.value_hmac).where(Identifier.id == user.phone_identifier_id)
    )
    seeder.s.add(
        OtpChallenge(
            phone_hmac=phone_hmac,
            code_hash=seeder.crypto.hmac("otp", "demo"),
            purpose="signup",
            max_attempts=5,
            expires_at=at + timedelta(minutes=10),
            consumed_at=at + timedelta(minutes=1),
            ip_hash=seeder.crypto.hmac("ip", network),
            created_at=at,
        )
    )


async def build_score_identity(seeder) -> None:
    s = seeder.s
    now = datetime.now(UTC)
    jobs_before = set(await s.scalars(select(OutboxJob.id)))
    rim_chat = art.chat_screenshot(STORE_NAME, CHAT, "22:41", variant=11)
    claims: dict[str, Claim] = {}
    for r in REPORTERS:
        user = await _account(seeder, r.key, r.phone, r.nickname, r.label, "buyer")
        created = now - r.created_ago
        await s.execute(update(User).where(User.id == user.id).values(created_at=created))
        if r.network:
            await _signed_up_on(seeder, user, r.network, created)
        evidence = [await seeder.evidence(user, kind, data) for kind, data in _files(r, rim_chat)]
        claim = await ClaimsService(s, seeder.redis, seeder.crypto).file_claim(
            user,
            title="Payé par D17, téléphone jamais reçu",
            type_code=TYPE,
            direction="buyer_to_seller",
            target_type="profile",
            target_value=STORE,
            target_provider=None,
            platform=None,
            incident_date=date.today() - timedelta(days=9),
            amount=Decimal(r.amount),
            text="J'ai payé d'avance par D17 comme demandé. Depuis, plus de réponse ni de colis.",
            evidence_ids=evidence,
            ip=r.network,
        )
        await s.flush()
        await seeder.forget_daily_limit(user.id)
        await seeder.approve(claim)
        claims[r.key] = claim

    earlier = seeder.filed_ago
    seeder.filed_ago = {claims[r.key].id: r.filed_ago for r in REPORTERS}
    try:
        await seeder.backdate_claims()
    finally:
        seeder.filed_ago = {**earlier, **seeder.filed_ago}
    stale = delete(OutboxJob)
    if jobs_before:
        stale = stale.where(OutboxJob.id.not_in(jobs_before))
    await s.execute(stale)
    await watcher.run(s)
    row = await TrustScoreService(s).recompute_for_claim(claims["gold_nadia"].id)
    await s.flush()
    await _check(seeder, row, claims)


async def _check(seeder, row, claims: dict[str, Claim]) -> None:
    b = row.breakdown if row else {}
    held = sorted({h["kind"] for h in b.get("held_by", [])})
    reasons = sorted({code for g in b.get("groups", []) for code in g.get("reasons", {})})
    expected = (2, TOP_TIER, None, ["created_together", "similar_photo"])
    actual = (
        b.get("independent_groups"),
        b.get("candidate_tier"),
        row.proposed_tier if row else "no score",
        reasons,
    )
    if actual != expected or "sybil_filing" not in held:
        seeder.mismatches.append(
            f"{STORE_NAME}: expected 4 reporters in 2 groups, top tier held by sybil_filing; "
            f"got {actual}, held by {held}"
        )
    alerts = await seeder.s.scalar(
        select(WatcherAlert.id).where(
            WatcherAlert.kind == "sybil_filing",
            WatcherAlert.subject_id == claims["gold_rim"].target_cluster_id,
            WatcherAlert.resolved_at.is_(None),
        )
    )
    seeder.report.append(
        f"Score and identity: {STORE_NAME}, 4 reviewed claims from 2 independent groups "
        f"(score {row.score if row else '-'}), top tier held by {', '.join(held) or 'nothing'}"
    )
    seeder.cheat += [
        ("Moderator scene M21: the coordinated claims (score panel)", str(claims["gold_rim"].id)),
        ("Moderator scene M21: the independent claim", str(claims["gold_nadia"].id)),
        ("Moderator scene M21: the watcher alert", str(alerts)),
    ]
