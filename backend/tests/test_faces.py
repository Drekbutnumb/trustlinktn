"""services/faces.py: the one face detector (YuNet, the Haar cascade as its fallback).

No real face photo lives in the repo, so these tests check the plumbing: the real model file
loads and runs, pictures without a face give no box, every fallback reaches the Haar cascade,
the thresholds come from the settings, and YuNet's rows become boxes in the picture's own
pixels (a stand-in detector returns known rows)."""

import hashlib
import io

import numpy as np
import pytest
from PIL import Image

from app.demo import art
from app.services import faces, imaging
from app.services.imaging import Box
from app.services.settings import DEFAULTS
from tests.images import make_image

MODEL = "face_detection_yunet_2023mar.onnx"
MODEL_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"
HAAR_BOX = Box(1, 2, 30, 30)


@pytest.fixture(autouse=True)
def fresh_params(monkeypatch):
    """Each test starts from the defaults (and leaves the values read last as they were)."""
    monkeypatch.setattr(faces, "_current", None)


@pytest.fixture
def haar_calls(monkeypatch):
    """The Haar cascade answers HAAR_BOX and counts its calls."""
    calls: list[tuple[int, int]] = []

    def fake(shown):
        calls.append(shown.size)
        return [HAAR_BOX]

    monkeypatch.setattr(faces, "_detect_haar", fake)
    return calls


def params(**values) -> faces.FaceParams:
    return faces.build_params(values)


def picture(data: bytes) -> Image.Image:
    return imaging.open_image(data)


class FakeYuNet:
    """Stands in for cv2.FaceDetectorYN: returns `rows` and keeps the input sizes it was given."""

    def __init__(self, rows):
        self.rows = None if rows is None else np.array(rows, dtype=np.float32)
        self.sizes: list[tuple[int, int]] = []
        self.seen: list[tuple[int, int]] = []

    def setInputSize(self, size):  # OpenCV's name
        self.sizes.append(tuple(size))

    def detect(self, bgr):
        self.seen.append((bgr.shape[1], bgr.shape[0]))
        return 1, self.rows


def row(x, y, w, h, score):
    return [x, y, w, h, *([0.0] * 10), score]


def use(monkeypatch, detector) -> None:
    monkeypatch.setattr(faces, "_detector", lambda p: detector)


# ---------- the model file ----------


def test_the_model_is_the_real_onnx_file_not_an_lfs_pointer():
    data = faces.model_path(MODEL).read_bytes()
    assert len(data) == 232_589
    assert hashlib.sha256(data).hexdigest() == MODEL_SHA256
    assert not data.startswith(b"version https://git-lfs")
    assert (faces.MODELS_DIR / "LICENSE-yunet").read_text().startswith("MIT License")


def test_the_defaults_are_settings_rows():
    p = faces.current_params()
    assert (p.engine, p.model) == (DEFAULTS["image_face_detector"], MODEL)
    assert p.score_min == DEFAULTS["image_face_score_min"]
    assert p.nms_iou == DEFAULTS["image_face_nms_iou"]
    assert p.top_k == DEFAULTS["image_face_top_k"]
    assert p.max_side == DEFAULTS["image_face_max_side"]


def test_yunet_loads_and_answers(haar_calls):
    assert faces.active_engine() == "yunet"
    assert faces.detect_faces(picture(make_image())) == []
    assert haar_calls == []  # YuNet answered, not the fallback


def test_no_face_on_the_demo_pictures(haar_calls):
    """Drawn screenshots, a receipt and product photos hold no face: no box (and no Haar)."""
    pictures = [
        art.chat_screenshot("Boutique Test", [("them", "Bonjour"), ("me", "Le colis ?")]),
        art.receipt_photo("Reçu", "120 DT", "REF-1"),
        art.profile_screenshot("@boutique.test", "Boutique Test", "Code TL-1234"),
        *(art.product_photo(seed, "Robe") for seed in range(3)),
    ]
    for data in pictures:
        assert faces.detect_faces(picture(data)) == []
    assert haar_calls == []


async def test_imaging_routes_through_faces(monkeypatch):
    seen = []

    def fake(img, params=None):
        seen.append(img.size)
        return [Box(3, 4, 5, 6, 0.9)]

    monkeypatch.setattr(faces, "detect_faces", fake)
    img = picture(make_image())
    assert imaging.detect_faces(img) == [Box(3, 4, 5, 6, 0.9)]
    assert await imaging.find_faces(img) == [Box(3, 4, 5, 6, 0.9)]  # on the OpenCV thread
    assert seen == [(320, 240), (320, 240)]


# ---------- the fallbacks ----------


def test_a_missing_model_falls_back_to_haar(haar_calls):
    p = params(model="no_such_model.onnx")
    assert faces.active_engine(p) == "haar"
    assert faces.detect_faces(picture(make_image()), p) == [HAAR_BOX]
    assert haar_calls == [(320, 240)]


def test_a_broken_model_falls_back_to_haar(haar_calls, monkeypatch, tmp_path):
    (tmp_path / "broken.onnx").write_bytes(b"version https://git-lfs.github.com/spec/v1\n")
    monkeypatch.setattr(faces, "MODELS_DIR", tmp_path)
    p = params(model="broken.onnx")
    assert faces.active_engine(p) == "haar"
    assert faces.detect_faces(picture(make_image()), p) == [HAAR_BOX]


def test_the_haar_setting_and_an_unknown_engine_use_haar(haar_calls):
    for engine in ("haar", "Haar ", "something-else"):
        p = params(engine=engine)
        assert faces.active_engine(p) == "haar"
        assert faces.detect_faces(picture(make_image()), p) == [HAAR_BOX]
    assert len(haar_calls) == 3


def test_yunet_failing_on_one_picture_falls_back_to_haar(haar_calls, monkeypatch):
    def broken(detector, shown, max_side):
        raise RuntimeError("cv2.error on this picture")

    monkeypatch.setattr(faces, "_detect_yunet", broken)
    assert faces.detect_faces(picture(make_image())) == [HAAR_BOX]
    assert len(haar_calls) == 1


def test_the_real_haar_cascade_still_runs():
    assert faces.detect_faces(picture(make_image()), params(engine="haar")) == []


# ---------- boxes in the picture's own pixels ----------


def test_boxes_come_back_in_the_pictures_pixels(monkeypatch, haar_calls):
    fake = FakeYuNet([row(100.4, 50.6, 40.2, 60.0, 0.912345), row(-6, -4, 30, 30, 0.8)])
    use(monkeypatch, fake)
    img = picture(make_image(size=(3840, 2160)))
    boxes = faces.detect_faces(img, params(max_side=1920))
    assert fake.sizes == fake.seen == [(1920, 1080)]  # scaled down, input size set per picture
    # Scale 0.5 back: x 200.8 -> 200, right edge 281.2 -> 282 (y 101.2 -> 101, bottom 221.2 ->
    # 222): a box covers every pixel the face touches; clipped at the top-left corner.
    assert boxes == [Box(200, 101, 82, 121, 0.912), Box(0, 0, 48, 52, 0.8)]
    assert haar_calls == []


def test_a_small_picture_is_not_scaled_and_boxes_are_clipped(monkeypatch):
    fake = FakeYuNet([row(300, 200, 50, 80, 0.95), row(400, 10, 20, 20, 0.9)])
    use(monkeypatch, fake)
    boxes = faces.detect_faces(picture(make_image()), params(max_side=1920))
    assert fake.sizes == [(320, 240)]
    assert boxes == [Box(300, 200, 20, 40, 0.95)]  # the second one lies outside: dropped


def test_no_rows_no_boxes_and_a_tiny_picture_is_not_read(monkeypatch):
    fake = FakeYuNet(None)
    use(monkeypatch, fake)
    assert faces.detect_faces(picture(make_image())) == []
    assert faces.detect_faces(picture(make_image(size=(12, 400)))) == []
    assert fake.sizes == [(320, 240)]


def test_the_exif_rotation_is_applied_first(monkeypatch):
    img = Image.new("RGB", (300, 200), (90, 120, 150))
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: rotate 90° (shown 200 x 300)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif)
    fake = FakeYuNet([row(10, 250, 40, 40, 0.9)])
    use(monkeypatch, fake)
    assert faces.detect_faces(picture(buf.getvalue())) == [Box(10, 250, 40, 40, 0.9)]
    assert fake.sizes == [(200, 300)]


# ---------- the settings ----------


def test_bad_setting_values_are_brought_back():
    p = params(
        engine=" YuNet ",
        score_min=1.7,
        nms_iou="not a number",
        top_k=0,
        max_side=10,
        model="../../somewhere/other.onnx",
    )
    assert p.engine == "yunet" and p.score_min == 1.0 and p.top_k == 1 and p.max_side == 64
    assert p.nms_iou == DEFAULTS["image_face_nms_iou"]
    assert faces.model_path(p.model) == faces.MODELS_DIR / "other.onnx"  # stays in the folder


async def test_the_values_read_last_are_used(monkeypatch, haar_calls):
    rows = {"image_face_detector": "haar", "image_face_score_min": 0.95}

    async def get_setting(session, key):
        return rows.get(key, DEFAULTS[key])

    monkeypatch.setattr(faces, "get_setting", get_setting)
    loaded = await faces.load_params(session=None)
    assert faces.current_params() == loaded
    assert (loaded.engine, loaded.score_min, loaded.top_k) == ("haar", 0.95, 5000)
    assert imaging.detect_faces(picture(make_image())) == [HAAR_BOX]  # no params: the loaded ones
