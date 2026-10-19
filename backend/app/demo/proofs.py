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
PACKING_SECONDS = 4
PACKING_ORDER = "demo-amira_confirmed"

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
    owner = seeder.who("chic")
    order = await seeder.s.scalar(select(Order).where(Order.confirm_token == PACKING_ORDER))
    data = PACKING_VIDEO.read_bytes()
    locker = ProofLockerService(seeder.s, seeder.s3_public, seeder.bucket, seeder.crypto)
    evidence = EvidenceService(seeder.s, seeder.redis, seeder.s3, seeder.s3_public, seeder.bucket)
    recorder = RecorderService(seeder.s, seeder.redis, evidence, locker)
    capture = await recorder.open(owner, CaptureSessionIn(purpose="packing", order_id=order.id))
    await asyncio.sleep(PACKING_SECONDS)
    upload = await recorder.upload(owner, capture.id, capture.nonce, "video/mp4", len(data))
    raw = await seeder.s.get_one(Evidence, upload.evidence.id)
    await asyncio.to_thread(
        seeder.s3.put_object,
        Bucket=seeder.bucket,
        Key=raw.storage_key,
        Body=data,
        ContentType="video/mp4",
    )
    done = await recorder.complete(owner, capture.id, capture.nonce)
    await process_evidence(seeder.s, seeder.s3, seeder.bucket, upload.evidence.id)
    seconds = done.file.recording.seconds if done.file.recording else None
    seeder.report.append(
        f"Proof locker: Chic Store filmed the packing of order {order.reference} in the app "
        f"({seconds} s on the server's clock, level {done.file.evidence.strength_level})"
    )
    seeder.cheat.append(("Mes envois (as chic_owner): the packing filmed here", str(order.id)))
