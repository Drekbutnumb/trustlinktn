"""Receipt PDF: French, Arabic and mixed names print in their own script (Noto Sans + Noto Naskh
Arabic, shaped, right to left inside a line); without the fonts or the shaping package the receipt
still renders with the standard font ("?" for Arabic), with a warning."""

import json
import logging
import sys
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.services import receipts
from tests.pdf_text import MISSING, read_cells


@pytest.fixture(autouse=True)
def _receipt_warnings(caplog):
    """The receipts logger's warnings reach caplog even when another test's logging set-up stops
    them on the way to the root logger."""
    receipts.logger.addHandler(caplog.handler)
    yield
    receipts.logger.removeHandler(caplog.handler)


@pytest.fixture(autouse=True)
def _fresh_font_chain():
    receipts.font_chain.cache_clear()
    yield
    receipts.font_chain.cache_clear()


def _order(names: list[str]) -> SimpleNamespace:
    items = [{"name": name, "qty": 1, "unit_price": "10.000"} for name in names]
    items[0]["size"] = "M"
    return SimpleNamespace(
        reference="ORD-AB12CD",
        items=items,
        total=Decimal(10 * len(names)),
        payment_method="cod",
        delivery_company="ColisExpress",
        tracking_number="CE123456",
    )


def _render(names: list[str], handle: str = "laila.store") -> bytes:
    store = SimpleNamespace(current_handle=handle, platform_code="instagram")
    issued = datetime(2026, 10, 8, tzinfo=UTC)
    return receipts.render_receipt(_order(names), store, "R-202610-ABC234", issued, None, True)


# ---------- a small reader for the PDFs fpdf2 writes ----------


def _visual(text: str) -> str:
    """How an Arabic text is drawn: its letters right to left (no lam-alef in the test words)."""
    return text[::-1]


# ---------- with the fonts ----------


def test_receipt_prints_french_arabic_and_mixed_names_in_their_own_script():
    french, arabic, mixed = "Robe en soie à fleurs", "فستان سهرة أحمر", "Sac en cuir حقيبة جلد"
    pdf = _render([french, arabic, mixed], handle="متجر_ليلى")
    cells, fonts = read_cells(pdf)

    assert {"NotoSans", "NotoSansBold", "NotoNaskhArabic", "NotoNaskhArabicBold"} <= fonts
    assert pdf.count(b"/FontFile2") >= 2  # the fonts are embedded (subsets)
    assert b"/Helvetica" not in pdf
    text = [cell.replace(MISSING, "") for cell in cells]
    assert f"{french} (M)" in text  # French, accents kept, left to right
    assert _visual(arabic) in text  # Arabic: joined glyphs, drawn right to left
    assert "Sac en cuir " + _visual("حقيبة جلد") in text  # one line, both directions
    assert "Reçu R-202610-ABC234" in text and "Qté" in text  # French labels unchanged
    assert not any("?" in cell or "\x00" in cell for cell in cells)  # no "?", no empty box


def test_new_page_uses_the_font_list_with_shaping_and_the_arabic_fallback():
    page = receipts.new_page()
    assert page.family == "NotoSans"
    assert page.pdf.text_shaping and page.pdf.text_shaping["use_shaping_engine"]
    assert {"notonaskharabic", "notonaskharabicB"} <= set(page.pdf._fallback_font_ids)
    assert page.text("فستان") == "فستان"  # people's text is never made Latin-1


def test_fit_cuts_long_names_to_the_column_with_an_ellipsis():
    page = receipts.new_page()
    page.font("", 9)
    room = 78 - 2 * page.pdf.c_margin
    assert page.fit("Robe (M)", 78) == "Robe (M)"
    for long in ("Chaussures de sport légères " * 4, "عباية سوداء مطرزة بخيوط ذهبية " * 4):
        cut = page.fit(long, 78)
        assert cut.endswith("…") and long.startswith(cut[:-1])
        assert page.pdf.get_string_width(cut) <= room


def test_font_list_accepts_a_file_name_or_a_file_with_variations(tmp_path):
    fonts = receipts.FONTS_DIR
    manifest = {
        "chain": [
            {
                "family": "Main",
                "regular": str(fonts / "NotoSans-Regular.ttf"),
                "bold": {"file": str(fonts / "NotoSans-Bold.ttf")},
            },
            {
                "family": "Arabic",
                "regular": {"file": "naskh.ttf", "variations": {"wght": 400}},
                "bold": "naskh.ttf",
            },
        ]
    }
    (tmp_path / "fonts.json").write_text(json.dumps(manifest), encoding="utf-8")
    (tmp_path / "naskh.ttf").write_bytes((fonts / "NotoNaskhArabic-Regular.ttf").read_bytes())
    chain = receipts.font_chain(tmp_path)
    assert [(f.family, f.style) for f in chain] == [
        ("Main", ""),
        ("Main", "B"),
        ("Arabic", ""),
        ("Arabic", "B"),
    ]
    assert chain[1].path == fonts / "NotoSans-Bold.ttf" and chain[1].variations is None
    assert chain[2].path == tmp_path / "naskh.ttf" and chain[2].variations == {"wght": 400}


def test_the_shipped_fonts_have_their_licence_and_readme():
    names = {p.name for p in receipts.FONTS_DIR.iterdir()}
    assert {"OFL.txt", "OFL-NotoSans.txt", "README.md", "fonts.json"} <= names
    for face in receipts.font_chain(receipts.FONTS_DIR):
        assert face.path.is_file()


# ---------- without the fonts: today's behaviour, never an error ----------


def _assert_standard_font(pdf: bytes, caplog, why: str) -> None:
    cells, fonts = read_cells(pdf)
    assert fonts <= {"Helvetica", "Helvetica-Bold"} and b"/FontFile2" not in pdf
    assert "Robe en soie à fleurs (M)" in cells  # Latin-1 still prints
    assert "????? ???? ????" in cells  # Arabic replaced, as before
    assert any(why in r.getMessage() for r in caplog.records if r.levelno == logging.WARNING)


def test_missing_font_files_fall_back_to_the_standard_font(tmp_path, monkeypatch, caplog):
    monkeypatch.setattr(receipts, "FONTS_DIR", tmp_path)
    with caplog.at_level(logging.WARNING, logger=receipts.__name__):
        pdf = _render(["Robe en soie à fleurs", "فستان سهرة أحمر"])
    _assert_standard_font(pdf, caplog, "fonts.json")


def test_a_missing_listed_file_falls_back_too(tmp_path, monkeypatch, caplog):
    manifest = {"chain": [{"family": "X", "regular": "X-Regular.ttf", "bold": "X-Bold.ttf"}]}
    (tmp_path / "fonts.json").write_text(json.dumps(manifest), encoding="utf-8")
    monkeypatch.setattr(receipts, "FONTS_DIR", tmp_path)
    with caplog.at_level(logging.WARNING, logger=receipts.__name__):
        pdf = _render(["Robe en soie à fleurs", "فستان سهرة أحمر"])
    _assert_standard_font(pdf, caplog, "X-Regular.ttf, X-Bold.ttf")


def test_a_broken_font_file_falls_back(tmp_path, monkeypatch, caplog):
    manifest = {"chain": [{"family": "X", "regular": "X.ttf", "bold": "X.ttf"}]}
    (tmp_path / "fonts.json").write_text(json.dumps(manifest), encoding="utf-8")
    (tmp_path / "X.ttf").write_bytes(b"not a font")
    monkeypatch.setattr(receipts, "FONTS_DIR", tmp_path)
    with caplog.at_level(logging.WARNING, logger=receipts.__name__):
        pdf = _render(["Robe en soie à fleurs", "فستان سهرة أحمر"])
    _assert_standard_font(pdf, caplog, "did not load")


def test_without_the_shaping_package_the_receipt_uses_the_standard_font(monkeypatch, caplog):
    monkeypatch.setitem(sys.modules, "uharfbuzz", None)  # import fails
    with caplog.at_level(logging.WARNING, logger=receipts.__name__):
        pdf = _render(["Robe en soie à fleurs", "فستان سهرة أحمر"])
    _assert_standard_font(pdf, caplog, "uharfbuzz")


def test_fit_in_the_standard_font_uses_three_dots(tmp_path, monkeypatch):
    monkeypatch.setattr(receipts, "FONTS_DIR", tmp_path)
    page = receipts.new_page()
    assert page.family is None
    page.font("", 9)
    cut = page.fit("Chaussures de sport légères " * 4, 78)
    assert cut.endswith("...") and page.pdf.get_string_width(cut) <= 78 - 2 * page.pdf.c_margin
    assert page.fit("فستان", 78) == "?????"


def test_the_standard_font_fallback_keeps_its_latin_helper():
    # PdfPage.text uses it when the fonts do not load.
    assert receipts._latin("Reçu فستان") == "Reçu ?????"
