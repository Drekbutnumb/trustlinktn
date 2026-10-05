"""Text masking before a text is public (services/text_masking.py, build map PUB-3)."""

import pytest

from app.services.settings import DEFAULTS
from app.services.text_masking import MASK, MaskRules, find_spans, mask, name_variants

RULES = MaskRules(
    label_words=tuple(DEFAULTS["label_words"]),
    address_words=tuple(DEFAULTS["public_mask_address_words"]),
    address_max_chars=DEFAULTS["public_mask_address_max_chars"],
    name_min_length=DEFAULTS["public_mask_name_min_length"],
)
PEOPLE = RULES.with_people(["Amira Ben Salah", "amira.bs", "Sami"], ["Chic Store", "chic.store"])


def shown(text: str, rules: MaskRules = PEOPLE) -> tuple[str | None, list[str]]:
    m = mask(text, rules)
    if m.text is not None:  # every mask points at a "•••" in the masked text
        assert all(m.text[x.start : x.end] == MASK for x in m.masks)
    return m.text, [x.kind for x in m.masks]


@pytest.mark.parametrize(
    "number",
    ["+216 98 100 200", "98100200", "98.100.200", "00216 98 100 200", "٩٨١٠٠٢٠٠", "06 12 34 56 78"],
)
def test_phone_numbers_are_masked(number):
    assert shown(f"J'ai écrit sur {number} le jour même.") == (
        f"J'ai écrit sur {MASK} le jour même.",
        ["phone"],
    )


def test_numbers_that_are_not_phones_stay():
    for text in (
        "Payé 89 DT le 25.12.2024",
        "Tailles 40 42 44 46",
        "Commande #CS-1042",
        "store_22123456 sur Instagram",
    ):
        assert shown(text) == (text, [])


def test_emails_addresses_and_names():
    text, kinds = shown("Contact: amira.b@gmail.com. Livrée au 12 rue Ibn Khaldoun, Ariana.")
    assert text == f"Contact: {MASK}. Livrée au {MASK}, Ariana."
    assert kinds == ["email", "address"]
    text, kinds = shown("Le livreur (Sami) a appelé Amira Ben Salah puis @amira.bs.")
    assert text == f"Le livreur ({MASK}) a appelé {MASK} puis {MASK}."
    assert kinds == ["name", "name", "name"]
    # A part of the full name alone, any case.
    assert shown("Bonjour amira, merci.") == (f"Bonjour {MASK}, merci.", ["name"])


def test_addresses_end_with_their_clause():
    assert shown("Résidence Les Jasmins bloc B appartement 4; livré hier.") == (
        f"{MASK}; livré hier.",
        ["address"],
    )
    assert shown("Sakna fi نهج الحرية عدد 5، تونس") == (f"Sakna fi {MASK}، تونس", ["address"])
    # "en route" is not an address; "route de ..." is.
    assert shown("Le colis était en route depuis 3 jours.") == (
        "Le colis était en route depuis 3 jours.",
        [],
    )
    assert shown("Livré route de Bizerte km 4.")[1] == ["address"]
    long = "avenue " + "x" * 200
    text, _ = shown(long)
    assert text.startswith(MASK) and len(text) < len(long)  # capped, the rest stays visible


def test_store_names_are_never_masked():
    rules = RULES.with_people(["Chic"], ["Chic Store"])  # a name that is also the store's
    assert shown("Chic Store a répondu, Chic a remboursé.", rules) == (
        f"Chic Store a répondu, {MASK} a remboursé.",
        ["name"],
    )


def test_label_words_withhold_the_text():
    m = mask("Ce vendeur est un arnaqueur, il a gardé mes 89 DT.", PEOPLE)
    assert m.withheld and m.text is None and m.masks == []
    assert m.label_words == ["arnaqueur"]
    start, end = m.label_spans[0]
    assert "Ce vendeur est un arnaqueur, il a gardé mes 89 DT."[start:end] == "arnaqueur"
    assert mask("نصاب ما رجعش الفلوس", PEOPLE).withheld


def test_overlapping_spans_merge():
    text = "Amira +216 98 100 200 ok"
    spans = find_spans(text, RULES.with_people(["Amira +216"]))
    assert [(s.start, s.end) for s in spans] == [(0, len(text) - 3)]


def test_name_variants():
    assert name_variants(["Amira B.", "@amira_b", "Al"], 3) == ["Amira B.", "amira_b", "Amira"]
    assert name_variants(["x" * 61], 3) == []


def test_empty_text():
    assert shown("") == ("", [])
