import io

from PIL import Image

from app.services import imaging
from tests.images import make_image


def test_metadata_keeps_useful_tags_and_flags_gps():
    meta = imaging.extract_metadata(imaging.open_image(make_image(exif=True)))
    assert meta["width"] == 320 and meta["height"] == 240
    assert meta["exif"]["Software"] == "Snapseed"
    assert meta["exif"]["Make"] == "TestMake"
    assert meta["has_gps"] is True


def test_metadata_without_exif():
    meta = imaging.extract_metadata(imaging.open_image(make_image()))
    assert "exif" not in meta


def test_phash_near_identical_vs_different():
    original = imaging.open_image(make_image(seed=7))
    # Same picture re-saved smaller at low quality (typical when forwarded on WhatsApp).
    buf = io.BytesIO()
    original.resize((160, 120)).save(buf, format="JPEG", quality=40)
    recompressed = imaging.open_image(buf.getvalue())
    other = imaging.open_image(make_image(seed=99))

    a, b, c = (imaging.phash64(i) for i in (original, recompressed, other))
    assert imaging.hamming64(a, b) <= 6
    assert imaging.hamming64(a, c) > 10
    for h in (a, b, c):
        assert -(1 << 63) <= h < (1 << 63)  # fits BIGINT


def test_no_faces_on_plain_image():
    assert imaging.detect_faces(imaging.open_image(make_image())) == []


def test_redacted_render_fills_boxes_and_drops_metadata():
    img = imaging.open_image(make_image(exif=True))
    out = Image.open(io.BytesIO(imaging.render_redacted(img, [imaging.Box(50, 60, 40, 30)])))
    r, g, b = out.convert("RGB").getpixel((70, 75))
    assert max(r, g, b) < 20  # black box (JPEG leaves tiny noise)
    assert not out.getexif()


async def test_find_faces_runs_on_the_opencv_thread():
    assert await imaging.find_faces(imaging.open_image(make_image())) == []
    assert imaging._cv_thread is not None and imaging._cv_thread.daemon
