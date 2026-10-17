"""The demo's proof locker "Mes preuves" (project-context 14): what Amira keeps before any problem.

Amira bought a linen dress from an invented Instagram store outside the platform; before it even
arrives she keeps the chat where the store confirmed the order (size, price, cash on delivery) and
the listing as it was shown, with a private note. The purchase goes through the real service
(`ProofLockerService.create`), so its rules (the store link, the day, the kinds kept) are the app's
own. Her proofs of purchase sent from Vérifier show in the locker too (the ratings' own hook).

Chic Store's "Mes envois" is not empty on a fresh seed: the packing of Amira's bag (the order Chic
has to ship) is recorded through the real recorder (`RecorderService`): a capture session with the
server's start, the clip's length waited for real (the server's end), the upload, the bytes frozen
with their sha256 and kept in the store's side of the locker, so it shows as "Filmé ici" at level 2
(recorded live with the server's time). The clip (videos/emballage.mp4, 4 s) was made with ffmpeg
from the real parcel photo photos/colis.jpg (CC BY 2.0, videos/credits.json); the seed only reads
it. The presenter still films an unboxing (Amira) or another packing live. Invented stores and
people only.
"""

import asyncio
from datetime import timedelta
from pathlib import Path

from sqlalchemy import select

from app.api.v1.proof_schemas import CaptureSessionIn, ProofPurchaseIn
from app.core.tz import tunis_today
from app.demo import art
from app.models.claims import Evidence
from app.models.commerce import Order
from app.services.evidence import EvidenceService
from app.services.evidence_processing import process_evidence
from app.services.proofs.locker import ProofLockerService
from app.services.proofs.recorder import RecorderService

PACKING_VIDEO = Path(__file__).parent / "videos" / "emballage.mp4"
PACKING_SECONDS = 4  # the clip's length: the session lasts as long, on the server's clock
PACKING_ORDER = "demo-amira_confirmed"  # Amira's bag at Chic Store, confirmed, to ship

# An invented store with a page elsewhere, not in the rest of the seed: the locker works for a
# store TrustLinkTN has no record of.
STORE = "https://www.instagram.com/lina.robes.demo/"
LABEL = "Robe en lin, taille M"
NOTE = "69 DT à la livraison. Taille M confirmée par la boutique sur Instagram."
CHAT = [
    ("me", "Bonjour, la robe en lin beige existe en M ?"),
    ("them", "Bonjour, oui en M. 69 DT, livraison comprise, paiement à la livraison."),
    ("me", "Je la prends : Amira, Sfax, route de Tunis km 4."),
    ("them", "C'est noté, commande confirmée. Envoi demain par ColisExpress."),
]


async def build_proofs(seeder) -> None:
    """Writes Amira's locker (see the module docstring)."""
    amira = seeder.who("amira")
    chat = await seeder.evidence(
        amira, "chat_screenshot", art.chat_screenshot("Lina Robes", CHAT, "10:12", variant=52)
    )
    listing = await seeder.evidence(
        amira, "listing_screenshot", art.product_photo(52, "Robe en lin beige · 69 DT")
    )
    locker = ProofLockerService(seeder.s, seeder.s3_public, seeder.bucket, seeder.crypto)
    purchase = await locker.create(
        amira,
        ProofPurchaseIn(
            store_url=STORE,
            purchased_on=tunis_today() - timedelta(days=3),
            label=LABEL,
            note=NOTE,
            evidence_ids=[chat, listing],
        ),
    )
    seeder.report.append(
        f"Proof locker: Amira keeps {len(purchase.files)} files for a purchase outside "
        f"({STORE}); her Vérifier proofs of purchase show there too"
    )
    seeder.cheat += [
        ("Mes preuves (as buyer_amira)", "GET /api/v1/me/proofs"),
        ("Depuis mes preuves (the claim window's picker)", "GET /api/v1/me/proofs/files"),
    ]
    await build_packing_video(seeder)


async def build_packing_video(seeder) -> None:
    """Chic Store films the packing of Amira's bag (see the module docstring)."""
    owner = seeder.who("chic")
    order = await seeder.s.scalar(select(Order).where(Order.confirm_token == PACKING_ORDER))
    data = PACKING_VIDEO.read_bytes()
    locker = ProofLockerService(seeder.s, seeder.s3_public, seeder.bucket, seeder.crypto)
    evidence = EvidenceService(seeder.s, seeder.redis, seeder.s3, seeder.s3_public, seeder.bucket)
    recorder = RecorderService(seeder.s, seeder.redis, evidence, locker)
    capture = await recorder.open(owner, CaptureSessionIn(purpose="packing", order_id=order.id))
    await asyncio.sleep(PACKING_SECONDS)  # the camera runs: the server's end comes after it
    upload = await recorder.upload(owner, capture.id, capture.nonce, "video/mp4", len(data))
    raw = await seeder.s.get_one(Evidence, upload.evidence.id)
    await asyncio.to_thread(  # the browser's PUT to the presigned link
        seeder.s3.put_object,
        Bucket=seeder.bucket,
        Key=raw.storage_key,
        Body=data,
        ContentType="video/mp4",
    )
    done = await recorder.complete(owner, capture.id, capture.nonce)
    # the worker's step (the seed runs none): the video's own length, frames and faces
    await process_evidence(seeder.s, seeder.s3, seeder.bucket, upload.evidence.id)
    seconds = done.file.recording.seconds if done.file.recording else None
    seeder.report.append(
        f"Proof locker: Chic Store filmed the packing of order {order.reference} in the app "
        f"({seconds} s on the server's clock, level {done.file.evidence.strength_level})"
    )
    seeder.cheat.append(("Mes envois (as chic_owner): the packing filmed here", str(order.id)))
