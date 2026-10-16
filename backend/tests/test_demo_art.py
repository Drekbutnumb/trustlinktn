"""The demo's pictures made from its real photos (app/demo/art.py) and the live claim's files
(app/demo/live_claim.py): copies stay the same photo for the reverse-image check, the live files
are pictures of their own."""

import io
from datetime import date

from PIL import Image

from app.demo import art
from app.demo.live_claim import AMOUNT, PRICE, live_files
from app.demo.seed import CHIC_ORIGINALS, chic_original
from app.services.imaging import extract_metadata, hamming64, phash64
from app.services.settings import DEFAULTS

MATCH = DEFAULTS["image_phash_max_distance"]


def _hash(data: bytes) -> int:
    return phash64(Image.open(io.BytesIO(data)))


def test_copies_of_chics_photos_are_still_its_photos():
    # BestDeals' copies and Promo Nabeul's repost must match Chic Store's registered originals
    for i in range(len(CHIC_ORIGINALS)):
        original = chic_original(i)
        for copy in (art.copied(original), art.reposted(original)):
            assert copy != original
            assert hamming64(_hash(original), _hash(copy)) <= MATCH, CHIC_ORIGINALS[i]


def test_a_buyers_own_shot_is_another_file():
    original = art.real_photo("chemise")
    shot = art.own_shot(original, crop=0.12, light=1.22)
    assert shot != original and Image.open(io.BytesIO(shot)).format == "JPEG"


def test_the_packed_parcel_is_a_photo_sized_jpeg():
    data = art.packed_parcel(art.real_photo("sac"), ["Chic Store", "ORD-TEST", "→ Tunis"])
    img = Image.open(io.BytesIO(data))
    assert (img.format, img.size) == ("JPEG", (900, 900))


def test_the_live_files_are_pictures_of_their_own():
    files, ordered = live_files(date(2026, 10, 16))
    assert ordered == date(2026, 10, 10)
    assert [f.kind for f in files] == ["chat_screenshot", "payment_receipt"]
    chat, paid = (f.data for f in files)
    sizes = {Image.open(io.BytesIO(d)).size for d in (chat, paid)}
    assert len(sizes) == 2  # never "two versions of the same picture"
    assert hamming64(_hash(chat), _hash(paid)) > MATCH
    # nor close to a drawn paper receipt of the seed
    receipt = art.receipt_photo("D17", f"{PRICE}.000", "D17-00001")
    assert hamming64(_hash(paid), _hash(receipt)) > MATCH
    # the payment went through a photo editor: a sign the checks note, not a proof
    meta = extract_metadata(Image.open(io.BytesIO(paid)))
    assert "snapseed" in str(meta.get("exif", {}).get("Software", "")).lower()
    assert AMOUNT == PRICE + 7  # typed: the order with its delivery, shown in no file
