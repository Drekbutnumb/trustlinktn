import asyncio
from datetime import date, timedelta
from pathlib import Path

from app.demo import art
from app.demo.live_claim import FOLDER as LIVE_FOLDER
from app.services.ai import fasttrack

LIVE_SIGNS = LIVE_FOLDER / "signes"
LIVE_NAMES = {"chat_screenshot": "1-conversation-horloge.jpg", "payment_receipt": "2-recu-d17.jpg"}

FORGED_STORE = "https://www.instagram.com/phone.store.gabes.demo/"
FORGED_HANDLE = "phone.store.gabes.demo"
FORGED_AMOUNT = "120.000"
FORGED_DAYS_AGO = 4


def forged_files(today: date | None = None) -> list[tuple[str, bytes]]:
    day = (today or date.today()) - timedelta(days=FORGED_DAYS_AGO)
    chat = art.chat_screenshot(
        FORGED_HANDLE,
        [
            ("them", "Écouteurs sans fil 120 DT, payez par D17"),
            ("me", "C'est envoyé, 120 DT sur D17"),
            ("them", "Bien reçu, envoi demain"),
            ("me", f"Toujours rien depuis le {day:%d/%m}"),
        ],
        time="09:12",
        stamps=["13:58", "14:02", "14:05", "14:07"],
        variant=9_2026,
    )
    receipt = art.forged_payment(
        "D17", FORGED_AMOUNT, "D17-55120", "Phone S. (•••• 2290)", f"{day:%d/%m/%Y} 13:40"
    )
    return [("chat_screenshot", chat), ("payment_receipt", receipt)]


async def _forged_claim(seeder) -> None:
    claim = await seeder.claim(
        seeder.users["buyer_youssef"],
        {"type": "profile", "value": FORGED_STORE},
        type_code="paid_not_received",
        title="Écouteurs payés 120 DT sur D17, rien reçu",
        text_="Khallast 120 DT 3al D17 l'écouteurs, 9alouli yousel ghodwa w ma jani chay.",
        kinds=forged_files(),
        amount=FORGED_AMOUNT,
        days_ago=FORGED_DAYS_AGO,
        filed_ago=timedelta(hours=3),
    )
    await fasttrack.analyze_claim(seeder.s, claim.id, seeder.crypto, wait=False)
    await seeder.s.refresh(claim)
    checks = {c["code"]: c for c in (claim.ai_checks or {}).get("checks") or []}
    signs = checks.get("screenshot_signs") or {}
    if signs.get("passed") is not False:
        seeder.mismatches.append(f"AI evidence E1: no picture sign on the forged files ({signs})")
    seeder.cheat.append(
        ("Moderator scene E1: a forged D17 receipt and a chat clock (Signes)", str(claim.id))
    )


def save_live(folder: Path, files: list[tuple[str, bytes]]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.jpg"):
        old.unlink()
    for kind, data in files:
        (folder / LIVE_NAMES[kind]).write_bytes(data)


async def build_ai_evidence(seeder, live: Path = LIVE_SIGNS) -> None:
    await _forged_claim(seeder)
    await asyncio.to_thread(save_live, live, forged_files())
    seeder.cheat.append(
        (
            "Moderator scene E1: the same forged files to file live",
            f"{live} (store {FORGED_STORE}, amount {FORGED_AMOUNT} DT)",
        )
    )
    seeder.report.append(
        "AI evidence: a claim whose D17 receipt has its amount pasted over and whose chat clock "
        "is earlier than its messages (Moderation > Preuves > Signes)"
    )
