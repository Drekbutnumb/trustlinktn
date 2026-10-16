"""The demo's proof locker "Mes preuves" (project-context 14): what Amira keeps before any problem.

Amira bought a linen dress from an invented Instagram store outside the platform; before it even
arrives she keeps the chat where the store confirmed the order (size, price, cash on delivery) and
the listing as it was shown, with a private note. The purchase goes through the real service
(`ProofLockerService.create`), so its rules (the store link, the day, the kinds kept) are the app's
own. Her proofs of purchase sent from Vérifier show in the locker too (the ratings' own hook).

The in-app recordings are filmed live by the presenter (an unboxing on Amira's purchase, a packing
on a Chic Store order in "Mode préparation"): a recording is real only with the camera and the
server's own time, so none is seeded. Invented stores and people only.
"""

from datetime import timedelta

from app.api.v1.proof_schemas import ProofPurchaseIn
from app.core.tz import tunis_today
from app.demo import art
from app.services.proofs.locker import ProofLockerService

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
