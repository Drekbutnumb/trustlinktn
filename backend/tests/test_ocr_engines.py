import importlib.metadata as metadata
import io
import logging
import sys
from types import SimpleNamespace
from typing import ClassVar

import numpy as np
import pytest
from PIL import Image

from app.demo import art
from app.services import ocr, ocr_paddle
from app.services.imaging import Box
from app.services.ocr import NoOcr, OcrWord, RapidOcr, phones_in_text, words_from_lines
from app.services.ocr_paddle import PaddleOcr, words_from_paddle


def settings(engine: str) -> SimpleNamespace:
    return SimpleNamespace(
        ocr_engine=engine,
        ocr_paddle_det_model="det-model",
        ocr_paddle_rec_model="rec-model",
        ocr_paddle_det_max_side=1500,
        ocr_paddle_mkldnn=False,
    )


@pytest.fixture
def choose(monkeypatch):

    def build(engine: str):
        monkeypatch.setattr(ocr, "get_settings", lambda: settings(engine))
        ocr.get_ocr_engine.cache_clear()
        return ocr.get_ocr_engine()

    yield build
    ocr.get_ocr_engine.cache_clear()


@pytest.mark.parametrize("value", ["rapid", "rapidocr", " RapidOCR "])
def test_rapid_is_chosen_by_either_name(choose, value):
    engine = choose(value)
    assert isinstance(engine, RapidOcr)
    assert engine.name == "rapid"


def test_none_turns_ocr_off(choose):
    engine = choose("none")
    assert isinstance(engine, NoOcr)
    assert engine.read(Image.new("RGB", (8, 8))) == []


def test_unknown_engine_is_a_configuration_error(choose):
    with pytest.raises(RuntimeError, match="unknown OCR engine"):
        choose("tesseract")


@pytest.mark.parametrize("value", ["paddle", "paddleocr"])
def test_paddle_missing_falls_back_to_rapid_with_a_warning(choose, monkeypatch, caplog, value):
    monkeypatch.setattr(ocr_paddle, "available", lambda: False)
    with caplog.at_level(logging.WARNING, logger="app.services.ocr"):
        engine = choose(value)
    assert isinstance(engine, RapidOcr)
    assert "PaddleOCR is not installed" in caplog.text


def test_paddle_installed_is_built_from_the_settings(choose, monkeypatch):
    monkeypatch.setattr(ocr_paddle, "available", lambda: True)
    engine = choose("paddle")
    assert isinstance(engine, PaddleOcr)
    assert engine.name == "paddle"
    assert (engine.det_model, engine.rec_model) == ("det-model", "rec-model")
    assert (engine.det_max_side, engine.mkldnn) == (1500, False)
    assert isinstance(engine.fallback, RapidOcr)


def test_available_follows_the_installed_packages(monkeypatch):
    found = {"paddleocr": object(), "paddle": object()}
    monkeypatch.setattr(ocr_paddle.importlib.util, "find_spec", lambda name: found.get(name))
    assert ocr_paddle.available()
    del found["paddle"]
    assert not ocr_paddle.available()


class FakeEngine:
    name = "rapid"

    def __init__(self):
        self.reads = 0

    def read(self, img):
        self.reads += 1
        return [OcrWord("w0", "Tel 22 123 456", Box(1, 2, 30, 10, 0.9))]


def test_paddle_that_cannot_load_reads_with_the_fallback(monkeypatch, caplog):
    fallback = FakeEngine()
    engine = PaddleOcr(fallback=fallback)
    tries = []

    def broken():
        tries.append(1)
        raise OSError("no model files and no network")

    monkeypatch.setattr(engine, "_create", broken)
    img = Image.new("RGB", (40, 20), "white")
    with caplog.at_level(logging.WARNING, logger="app.services.ocr_paddle"):
        first = engine.read(img)
    second = engine.read(img)
    assert first == second == fallback.read(img)
    assert engine.name == "rapid"
    assert len(tries) == 1
    assert "PaddleOCR could not load" in caplog.text


def test_paddle_without_fallback_raises(monkeypatch):
    def broken():
        raise OSError("broken install")

    engine = PaddleOcr()
    monkeypatch.setattr(engine, "_create", broken)
    with pytest.raises(OSError):
        engine.read(Image.new("RGB", (8, 8)))


def test_lines_become_words_like_rapidocr():
    lines = [
        ([[10, 20], [110, 20], [110, 44], [10, 44]], "  Tel   22 123 456 ", 0.98765),
        ([[-4, 50], [60, 50], [60, 70], [-4, 70]], "edge", 0.9),
        ([[0, 0], [5, 0], [5, 9], [0, 9]], "faint", 0.2),
        ([[0, 80], [40, 80], [40, 80], [0, 80]], "flat", 0.99),
        ([[0, 90], [40, 90], [40, 99], [0, 99]], "   ", 0.99),
        ([[5, 100], [50, 98], [52, 120], [4, 122]], "السلام", 0.7),
    ]
    assert words_from_lines(lines, 0.5) == [
        OcrWord("w0", "Tel 22 123 456", Box(10, 20, 100, 24, 0.988)),
        OcrWord("w1", "edge", Box(0, 50, 60, 20, 0.9)),
        OcrWord("w2", "السلام", Box(4, 98, 48, 24, 0.7)),
    ]


def test_paddle_result_maps_to_the_same_words():
    result = {
        "rec_texts": ["Boutique Lina", "Tel 22 123 456", "x"],
        "rec_scores": np.array([0.97, 0.99, 0.3], dtype=np.float32),
        "rec_polys": [
            np.array([[71, 56], [232, 58], [232, 92], [71, 90]], dtype=np.int16),
            np.array([[114, 224], [407, 220], [407, 248], [114, 252]], dtype=np.int16),
            np.array([[0, 0], [9, 0], [9, 9], [0, 9]], dtype=np.int16),
        ],
    }
    words = words_from_paddle(result)
    assert words == [
        OcrWord("w0", "Boutique Lina", Box(71, 56, 161, 36, 0.97)),
        OcrWord("w1", "Tel 22 123 456", Box(114, 220, 293, 32, 0.99)),
    ]
    assert all(type(v) is int for w in words for v in (w.box.x, w.box.y, w.box.w, w.box.h))
    assert words_from_paddle(None) == words_from_paddle({}) == []
    assert words_from_paddle({"rec_texts": [], "rec_scores": None, "rec_polys": None}) == []


def test_paddle_result_with_uneven_lists_is_an_error():
    with pytest.raises(ValueError):
        words_from_paddle(
            {"rec_texts": ["a", "b"], "rec_scores": [0.9], "rec_polys": [[[0, 0], [1, 1]]]}
        )


def test_paddle_reads_blue_green_red_pixels(monkeypatch):
    seen = {}

    class Pipeline:
        def predict(self, array):
            seen["array"] = array
            return [
                {
                    "rec_texts": ["89 DT"],
                    "rec_scores": [0.99],
                    "rec_polys": [np.array([[1, 1], [9, 1], [9, 5], [1, 5]])],
                }
            ]

    engine = PaddleOcr()
    monkeypatch.setattr(engine, "_create", Pipeline)
    words = engine.read(Image.new("RGBA", (12, 8), (255, 0, 0, 255)))
    assert words == [OcrWord("w0", "89 DT", Box(1, 1, 8, 4, 0.99))]
    array = seen["array"]
    assert array.shape == (8, 12, 3) and array.flags["C_CONTIGUOUS"]
    assert array[0, 0].tolist() == [0, 0, 255]


def test_paddlex_sees_the_headless_opencv_build(monkeypatch):
    try:
        metadata.distribution("opencv-contrib-python")
        pytest.skip("opencv-contrib-python is really installed")
    except metadata.PackageNotFoundError:
        pass
    monkeypatch.setattr(sys, "meta_path", list(sys.meta_path))
    ocr_paddle._use_headless_opencv()
    ocr_paddle._use_headless_opencv()
    assert sum(isinstance(f, ocr_paddle._HeadlessOpenCv) for f in sys.meta_path) == 1
    headless = metadata.version("opencv-python-headless")
    assert metadata.version("opencv-contrib-python") == headless
    assert metadata.version("opencv_contrib_python") == headless
    with pytest.raises(metadata.PackageNotFoundError):
        metadata.version("opencv-python")


@pytest.fixture(scope="module")
def paddle_engine():
    if not ocr_paddle.available():
        pytest.skip("PaddleOCR is not installed (uv sync --extra ocr-paddle)")
    engine = PaddleOcr()
    try:
        engine._get()
    except Exception as exc:
        pytest.skip(f"PaddleOCR models unavailable: {exc!r}")
    return engine


def test_real_paddle_read_of_a_demo_screenshot(paddle_engine):
    data = art.chat_screenshot(
        "Boutique Lina",
        [("them", "Aslema, el robe mazelt mawjouda ?"), ("me", "Ey, 89 DT. Tel 22 123 456")],
    )
    img = Image.open(io.BytesIO(data))
    words = paddle_engine.read(img)
    assert paddle_engine.name == "paddle"
    assert [w.id for w in words] == [f"w{i}" for i in range(len(words))]
    text = "\n".join(w.text for w in words)
    assert "Lina" in text
    assert phones_in_text(text) == ["+21622123456"]
    for w in words:
        assert w.box.x >= 0 and w.box.x + w.box.w <= img.width + 2
        assert w.box.y >= 0 and w.box.y + w.box.h <= img.height + 2
        assert 0.5 <= w.box.confidence <= 1


def test_real_paddle_reads_arabic_script(paddle_engine):
    from PIL import ImageDraw, ImageFont

    from scripts.ocr_benchmark import visual

    img = Image.new("RGB", (480, 80), "white")
    try:
        font = ImageFont.truetype("segoeui.ttf", 30)
    except OSError:
        pytest.skip("no system font with Arabic letters")
    ImageDraw.Draw(img).text((20, 20), visual("السلام عليكم"), fill="black", font=font)
    words = paddle_engine.read(img)
    assert [w.text for w in words] == ["السلام عليكم"]


class FakeRapid:
    built: ClassVar[list[str]] = []
    broken_at = "init"

    def __init__(self, params):
        kind = params["Det.engine_type"].value
        FakeRapid.built.append(kind)
        self.kind = kind
        if kind == "openvino" and FakeRapid.broken_at == "init":
            raise RuntimeError("no openvino on this CPU")

    def __call__(self, img):
        if self.kind == "openvino":
            raise RuntimeError("openvino failed while reading")
        return SimpleNamespace(
            boxes=[[[0, 0], [40, 0], [40, 12], [0, 12]]], txts=("Tel 22 123 456",), scores=(0.9,)
        )


@pytest.fixture
def fake_rapid(monkeypatch):
    import rapidocr

    FakeRapid.built = []
    monkeypatch.setattr(rapidocr, "RapidOCR", FakeRapid)
    return FakeRapid


@pytest.mark.parametrize("broken_at", ["init", "read"])
def test_openvino_failure_falls_back_to_onnxruntime(fake_rapid, caplog, broken_at):
    fake_rapid.broken_at = broken_at
    engine = RapidOcr()
    with caplog.at_level(logging.WARNING, logger="app.services.ocr"):
        words = engine.read(Image.new("RGB", (8, 8)))
    assert fake_rapid.built == ["openvino", "onnxruntime"]
    assert engine.backend == "onnxruntime"
    assert [w.text for w in words] == ["Tel 22 123 456"]
    assert "using onnxruntime" in caplog.text
    engine.read(Image.new("RGB", (8, 8)))
    assert fake_rapid.built == ["openvino", "onnxruntime"]


def test_rapid_params_use_the_shipped_models_and_threads():
    from rapidocr import EngineType

    params = ocr.rapid_params(EngineType.OPENVINO, 3)
    for part, name in ocr.OCR_PARTS:
        assert params[f"{part}.engine_type"] is EngineType.OPENVINO
        assert (ocr.OCR_MODELS / name).is_file()
        assert params[f"{part}.model_path"] == str(ocr.OCR_MODELS / name)
    assert params["EngineConfig.openvino.inference_num_threads"] == 3
    assert params["EngineConfig.onnxruntime.intra_op_num_threads"] == 3
    assert not any("threads" in k for k in ocr.rapid_params(EngineType.OPENVINO, 0))


def test_real_openvino_and_onnxruntime_read_the_same_words():
    data = art.chat_screenshot(
        "Boutique Lina",
        [("them", "Aslema, el robe mazelt mawjouda ?"), ("me", "Ey, 89 DT. Tel 22 123 456")],
    )
    img = Image.open(io.BytesIO(data))
    fast, plain = RapidOcr(), RapidOcr()
    plain._build("onnxruntime")
    words = fast.read(img)
    assert fast.backend == "openvino"
    assert words == plain.read(img)
    text = "\n".join(w.text for w in words)
    assert "Lina" in text
    assert phones_in_text(text) == ["+21622123456"]


def line(x, y, text):
    return ([[x, y], [x + 30, y], [x + 30, y + 10], [x, y + 10]], text, 0.9)


def test_reading_order_is_top_to_bottom_then_left_to_right_on_a_line():
    lines = [line(200, 104, "right"), line(10, 100, "left"), line(10, 130, "next")]
    lines.append(line(0, 0, "top"))
    assert [t for _b, t, _s in ocr.reading_order(lines)] == ["top", "left", "right", "next"]


def test_reading_order_compares_lines_on_the_resized_image():
    lines = [line(400, 100, "upper"), line(10, 112, "lower")]
    assert [t for _b, t, _s in ocr.reading_order(lines)] == ["upper", "lower"]
    assert [t for _b, t, _s in ocr.reading_order(lines, 0.5)] == ["lower", "upper"]
    exact = [line(400, 100, "upper"), line(10, 112.0013, "lower")]
    scale = ocr.line_scale(1440, 2381)
    assert [t for _b, t, _s in ocr.reading_order(exact, scale)] == ["upper", "lower"]


def test_line_scale_follows_the_engine_resize():
    assert ocr.line_scale(1440, 900) == 1.0
    assert ocr.line_scale(1440, 2381) == 1984 / 2381
    assert ocr.line_scale(390, 5270) == 1984 / 5270
