"""The live claim of the demo (docs/demo-script.md step 23): ready files the presenter files on
stage, so the claim goes public within seconds, as "Non vérifié".

The seed writes them each time it runs (`write_live_kit`, into data/demo-live/ at the repository's
root, a folder git ignores: the seed writes its .gitignore): a chat screenshot of a store that has
no claim yet ("Bijoux Hammamet", invented), showing its handle, the order date and the price, and
the matching payment screenshot. Both are drawn by app/demo/art.py, with pictures of their own (no
seeded file looks like them: the reuse check passes).

What the automatic checks then find (app/services/ai/checks.py), with the type, the amount and the
date the cheat sheet gives: every required check passes (the store's handle in the chat, the
payment proof and the conversation the type asks for, files never used by another reporter, a
reporter in good standing, facts only), so the claim goes public at once; the amount typed is the
order with its delivery (71 DT), which no file shows, and the payment screenshot went through a
photo editor (a sign, not a proof): the confidence stays under the fast-track bar
(`ai_fast_track_threshold`), so the public state is "Non vérifié", not "Revue finale".
"""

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
AMOUNT = PRICE + DELIVERY  # what the presenter types: the order with its delivery
ORDERED_DAYS_AGO = 6
# The buyers who may file it, first choice first: the first one in good standing is printed.
PERSONAS = ["buyer_amira", "buyer_salma", "buyer_ines", "buyer_youssef", "buyer_karim"]


@dataclass(frozen=True)
class LiveFile:
    name: str
    kind: str  # the evidence kind to choose in the claim window
    data: bytes


@dataclass(frozen=True)
class LiveKit:
    folder: Path
    files: list[LiveFile]
    ordered_on: date
    type_name: str
    persona: str | None  # None: no demo buyer is in good standing (the seed says so)

    def line(self) -> str:
        """The cheat sheet's line."""
        who = self.persona or "NO BUYER IN GOOD STANDING"
        return (
            f"files in {self.folder} | store {STORE_URL} | type '{self.type_name}' | amount "
            f"{AMOUNT} DT | date {self.ordered_on:%d/%m/%Y} | as {who} -> public at once as "
            "'Non vérifié'"
        )


def live_files(today: date | None = None) -> tuple[list[LiveFile], date]:
    """The two files and the order's day (`ORDERED_DAYS_AGO` days before today)."""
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
        # cropped in a photo editor before she sent it: a sign, not a proof
        LiveFile("2-paiement-d17.jpg", "payment_receipt", art.edited(paid, "Snapseed 2.21")),
    ], ordered


async def persona_in_good_standing(session: AsyncSession) -> str | None:
    """The first demo buyer whose account passes the check "reporter in good standing" (credibility
    at least `ai_min_reporter_credibility`, no strikes, no dismissed claim, no restriction)."""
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
    """Whether the live store has a claim already (the scene shows its first one)."""
    store = await IdentityService(session, get_crypto()).find("profile", STORE_URL)
    if store is None:
        return False
    first = await session.scalar(select(Claim.id).where(Claim.target_identifier_id == store.id))
    return first is not None


def save_files(folder: Path, files: list[LiveFile]) -> None:
    """The folder holds these files only (its earlier pictures removed), and a .gitignore so git
    never keeps them."""
    folder.mkdir(parents=True, exist_ok=True)
    (folder / ".gitignore").write_text(GITIGNORE, encoding="utf-8")
    for old in folder.glob("*.jpg"):
        old.unlink()
    for f in files:
        (folder / f.name).write_bytes(f.data)


async def write_live_kit(session: AsyncSession, folder: Path = FOLDER) -> LiveKit:
    """Writes the files and returns what the cheat sheet prints."""
    if await store_has_claims(session):  # never: the store is invented and the seed wipes first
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
