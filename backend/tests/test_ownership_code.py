import re

from app.services.ownership import code_in_text, new_code


def test_code_format_avoids_confusable_characters():
    for _ in range(200):
        code = new_code()
        assert re.fullmatch(r"TL-[A-HJKMNP-Z2-9]{6}", code)


def test_code_found_tolerantly():
    assert code_in_text("TL-7F3K9Q", "Vente vêtements 🇹🇳 | TL-7F3K9Q | livraison 58 wilayas")
    assert code_in_text("TL-7F3K9Q", "code: tl 7f3k9q")
    assert code_in_text("TL-7F3K9Q", "TL7F3K9Q")
    assert not code_in_text("TL-7F3K9Q", "TL-7F3K9")
    assert not code_in_text("TL-7F3K9Q", "")
