import uuid

import pytest

from app.demo.ai_evidence import pdf_receipt
from app.models.claims import Evidence
from app.services import pdf_pages
from app.services.settings import DEFAULTS

RECEIPT = pdf_receipt("Banque Demo", "230.000", "VIR-1", "Meubles K.", "13/10/2026")


def test_each_page_becomes_a_picture_within_the_size_limit():
    result = pdf_pages.render(RECEIPT, 5, 1000)
    assert result.total == 2 and not result.truncated
    assert [p.index for p in result.pages] == [0, 1]
    assert all(max(p.width, p.height) == 1000 for p in result.pages)
    assert all(p.png.startswith(b"\x89PNG") for p in result.pages)


def test_only_the_first_pages_are_rendered():
    result = pdf_pages.render(RECEIPT, 1, 800)
    assert result.total == 2 and result.truncated and len(result.pages) == 1
    ev_id = uuid.uuid4()
    facts = pdf_pages.facts(ev_id, result)
    assert facts["pages"] == 2 and facts["truncated"] is True
    assert facts["rendered"] == [
        {"index": 0, "key": f"pdf-pages/{ev_id}/0.png", "width": 564, "height": 800}
    ]


def test_a_broken_file_is_refused():
    with pytest.raises(Exception):  # noqa: B017
        pdf_pages.render(b"%PDF-1.4 not really a pdf", 5, 800)


def test_an_uploaded_pdf_is_shown_as_pages_but_one_made_here_as_a_file():
    uploaded = Evidence(mime="application/pdf", storage_key="raw/u/e", captured_in_app=False)
    made = Evidence(mime="application/pdf", storage_key="evidence/e", captured_in_app=True)
    claimed = Evidence(mime="application/pdf", storage_key="raw/u/e", captured_in_app=True)
    image = Evidence(mime="image/jpeg", storage_key="raw/u/e", captured_in_app=False)
    assert pdf_pages.pages_only(uploaded) and pdf_pages.pages_only(claimed)
    assert not pdf_pages.pages_only(made) and not pdf_pages.pages_only(image)


def test_the_page_cap_and_size_are_settings():
    assert DEFAULTS["pdf_render_max_pages"] == 5
    assert DEFAULTS["pdf_render_max_side"] == 1600
