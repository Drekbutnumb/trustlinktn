import io

from PIL import Image, ImageDraw
from sqlalchemy import select

from app.models.images import Image as IndexedImage
from app.services.browser import PageFetch
from app.services.image_index import ImageIndexService
from app.services.store_check import StoreCheckService

PICTURE_URL = "https://demo.trustlink.tn/jasmin/profile.jpg"
RSQ = "\N{RIGHT SINGLE QUOTATION MARK}"
PAGE = {
    "title": "Jasmin Déco",
    "description": (
        f"Jasmin Déco. 2 345 mentions J{RSQ}aime · 12 en parlent. Coussins, nappes et rideaux "
        "brodés à la main à Sousse. Commandes en message ☎ 20 000 000 #faitmain #broderie #sousse"
    ),
}


def _picture() -> bytes:
    img = Image.new("RGB", (480, 480), (92, 52, 84))
    draw = ImageDraw.Draw(img)
    for i in range(5):
        x, y = [(240, 150), (325, 212), (292, 312), (188, 312), (155, 212)][i]
        draw.ellipse((x - 62, y - 62, x + 62, y + 62), fill=(250, 246, 238))
    draw.ellipse((205, 205, 275, 275), fill=(232, 196, 92))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


async def build_store_prefill(seeder) -> None:
    from app.demo.seed import JASMIN

    profile = await seeder.profile(JASMIN)
    picture = _picture()

    async def fetch(url: str) -> PageFetch:
        return PageFetch(
            result="ok",
            url=url,
            final_url=url,
            status=200,
            title=PAGE["title"],
            description=PAGE["description"],
            image_url=PICTURE_URL,
            image_urls=[PICTURE_URL],
            text="x" * 300,
            html=b"<html></html>",
            screenshot=None,
        )

    async def download(url: str) -> bytes:
        return picture

    snapshot, _ = await StoreCheckService(
        seeder.s, seeder.s3, seeder.bucket, seeder.crypto, fetch
    ).snapshot_profile(profile)
    indexer = ImageIndexService(seeder.s, seeder.s3, seeder.bucket, seeder.crypto, download)
    pending = await seeder.s.scalars(
        select(IndexedImage.id).where(
            IndexedImage.snapshot_id == snapshot.id, IndexedImage.status == "pending"
        )
    )
    for image_id in list(pending):
        await indexer.index(image_id)
    seeder.report.append(
        "Store prefill: Jasmin Déco has a reading of its Facebook page (line, category, "
        'hashtags, picture) for "Remplir depuis ma page"'
    )
    seeder.cheat.append(
        (
            'Step 18: /setup as jasmin_owner, "Remplir depuis ma page Facebook"',
            'GET /api/v1/me/store/prefill (nothing saved until "Enregistrer")',
        )
    )
