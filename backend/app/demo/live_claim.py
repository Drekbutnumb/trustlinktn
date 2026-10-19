import asyncio
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.tz import tunis_today
from app.demo import art
from app.demo.personas import PHONES
from app.models.claims import Claim, ClaimType
from app.models.users import User
from app.services.ai.checks import reporter_standing
from app.services.identity.service import IdentityService

FOLDER = Path(__file__).resolve().parents[3] / "data" / "demo-live"
GITIGNORE = "# written by the demo seed: nothing here is kept by git\n*\n"
STORE_URL = "https://www.instagram.com/bijoux.hammamet.demo/"
HANDLE = "bijoux.hammamet.demo"
TYPE_CODE = "paid_not_received"
PRICE, DELIVERY = Decimal("64"), Decimal("7")
AMOUNT = PRICE + DELIVERY
ORDERED_DAYS_AGO = 6
PERSONAS = ["buyer_amira", "buyer_salma", "buyer_ines", "buyer_youssef", "buyer_karim"]


@dataclass(frozen=True)
class LiveFile:
    name: str
    kind: str
    data: bytes


@dataclass(frozen=True)
class LiveKit:
    folder: Path
    files: list[LiveFile]
    ordered_on: date
    type_name: str
    persona: str | None

    def line(self) -> str:
        who = self.persona or "NO BUYER IN GOOD STANDING"
        return (
            f"files in {self.folder} | store {STORE_URL} | type '{self.type_name}' | amount "
            f"{AMOUNT} DT | date {self.ordered_on:%d/%m/%Y} | as {who} -> public at once as "
            "'Non vérifié'"
        )


def live_files(today: date | None = None) -> tuple[list[LiveFile], date]:
    ordered = (today or tunis_today()) - timedelta(days=ORDERED_DAYS_AGO)
    day = f"{ordered:%d/%m/%Y}"
    chat = art.chat_screenshot(
        HANDLE,
        [
            ("them", f"Coffret bijoux argent : {PRICE} DT + livraison {DELIVERY} DT"),
            ("me", "Nheb nechri, kifech nkhalles?"),
            ("them", "Khallas 9bal 3al D17 w nab3athlek ghodwa"),
            ("me", f"Ba3atht {PRICE} DT 3al D17 lyoum {day}"),
            ("them", f"Merci, commande confirmée le {day}"),
            ("me", f"{ORDERED_DAYS_AGO} ayyem w ma jani chay, wa9tech yousel?"),
        ],
        time="19:05",
        variant=23_2026,
    )
    paid = art.payment_screenshot(
        "D17",
        f"{PRICE}.000",
        "D17-71946",
        "Bijoux H. (•••• 4471)",
        f"{day} 18:42",
    )
    return [
        LiveFile("1-conversation-bijoux-hammamet.jpg", "chat_screenshot", chat),
        LiveFile("2-paiement-d17.jpg", "payment_receipt", art.edited(paid, "Snapseed 2.21")),
    ], ordered


async def persona_in_good_standing(session: AsyncSession) -> str | None:
    identity = IdentityService(session, get_crypto())
    for key in PERSONAS:
        phone = await identity.find("phone", PHONES[key])
        user = phone and await session.scalar(
            select(User).where(User.phone_identifier_id == phone.id, User.status == "active")
        )
        if user is not None and (await reporter_standing(session, user.id)).passed:
            return key
    return None


async def store_has_claims(session: AsyncSession) -> bool:
    store = await IdentityService(session, get_crypto()).find("profile", STORE_URL)
    if store is None:
        return False
    first = await session.scalar(select(Claim.id).where(Claim.target_identifier_id == store.id))
    return first is not None


def save_files(folder: Path, files: list[LiveFile]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / ".gitignore").write_text(GITIGNORE, encoding="utf-8")
    for old in folder.glob("*.jpg"):
        old.unlink()
    for f in files:
        (folder / f.name).write_bytes(f.data)


async def write_live_kit(session: AsyncSession, folder: Path = FOLDER) -> LiveKit:
    if await store_has_claims(session):
        raise RuntimeError(f"{STORE_URL} has a claim already: the live scene needs a new store")
    files, ordered = live_files()
    await asyncio.to_thread(save_files, folder, files)
    ctype = await session.get(ClaimType, TYPE_CODE)
    return LiveKit(
        folder=folder,
        files=files,
        ordered_on=ordered,
        type_name=(ctype.name_fr if ctype and ctype.name_fr else TYPE_CODE),
        persona=await persona_in_good_standing(session),
    )
