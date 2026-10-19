"""Text masking before a text is public (services/text_masking.py, build map PUB-3)."""

import pytest

from app.services.settings import DEFAULTS
from app.services.text_masking import (
    MASK,
    MaskRules,
    NameWords,
    find_spans,
    mask,
    name_variants,
)

RULES = MaskRules(
    label_words=tuple(DEFAULTS["label_words"]),
    address_words=tuple(DEFAULTS["public_mask_address_words"]),
    address_max_chars=DEFAULTS["public_mask_address_max_chars"],
    name_min_length=DEFAULTS["public_mask_name_min_length"],
    name_words=NameWords.of(
        DEFAULTS["public_mask_name_words"], DEFAULTS["redaction_name_words"]["first_names"]
    ),
)
PEOPLE = RULES.with_people(["Amira Ben Salah", "amira.bs", "Sami"], ["Chic Store", "chic.store"])
NO_PARTIES = RULES.with_people([], ["Chic Store", "chic.store"])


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


@pytest.mark.parametrize(
    ("text", "public"),
    [
        (
            "Le livreur Mohamed Trabelsi m'a dit que le colis était parti. "
            "Sami Jaziri le gérant a gardé mon argent.",
            "Le livreur ••• m'a dit que le colis était parti. ••• le gérant a gardé mon argent.",
        ),
        (
            "Bonjour, M. Trabelsi a livré le colis, signé par Nour Ben Youssef.",
            "Bonjour, M. ••• a livré le colis, signé par •••.",
        ),
        ("Mme Trabelsi et M. Gharbi ont refusé.", "Mme ••• et M. ••• ont refusé."),
        ("Mohamed Ali Ben Salah a signé le bon.", "••• a signé le bon."),
        ("La commande d'Ahmed n'est jamais arrivée.", "La commande d'••• n'est jamais arrivée."),
        ("MOHAMED TRABELSI A REFUSÉ LE COLIS.", "••• A REFUSÉ LE COLIS."),
        ("Merci Ben Salah pour le retour.", "Merci ••• pour le retour."),
    ],
)
def test_person_names_in_french_without_an_ai(text, public):
    assert shown(text, NO_PARTIES) == (public, ["name"] * public.count(MASK))


@pytest.mark.parametrize(
    ("text", "public"),
    [
        (
            "El livreur Mo7amed 9alli el colis rja3. Sahbi 9alli ma tkhallasch.",
            "El livreur ••• 9alli el colis rja3. Sahbi 9alli ma tkhallasch.",
        ),
        ("Tkallamt m3a Si Lotfi w 9alli ghodwa.", "Tkallamt m3a Si ••• w 9alli ghodwa."),
        (
            "Khallast l Yosra Hammami w ma jatni chay.",
            "Khallast l ••• w ma jatni chay.",
        ),
    ],
)
def test_person_names_in_derja_without_an_ai(text, public):
    assert shown(text, NO_PARTIES) == (public, ["name"] * public.count(MASK))


@pytest.mark.parametrize(
    ("text", "public"),
    [
        (
            "السيد محمد الطرابلسي قال لي الكولي خرج.",
            "السيد ••• قال لي الكولي خرج.",
        ),
        ("محمد بن علي الجزيري هو اللي جاب الكولي.", "••• هو اللي جاب الكولي."),
        ("تكلمت مع سامي ومحمد في الماسنجر.", "تكلمت مع ••• في الماسنجر."),
        ("السيدة بن صالح ما جاوبتش.", "السيدة ••• ما جاوبتش."),
    ],
)
def test_person_names_in_arabic_without_an_ai(text, public):
    assert shown(text, NO_PARTIES) == (public, ["name"] * public.count(MASK))


@pytest.mark.parametrize(
    "text",
    [
        "Commandit robe taille L. Jatni taille M. El livreur 9alli ghodwa.",
        "J'ai commandé la robe taille M. Elle est arrivée déchirée.",
        "Eya ok, Hedi el commande mte3i, Slim fit taille 40.",
        "Amal w Nour fi el commande?",
        "si Dieu le veut, le colis arrivera.",
        "Précommande pendant un live TikTok : robe à 65 DT, livraison « sous 10 jours ».",
        "Livré à Ben Arous, puis renvoyé à Ben Gardane.",
        "J'ai acheté chez Amira Shop, puis chez Chic Store.",
        "Ali Express vend le même article.",
        "le livreur mohamed a appelé",
        "كذب علي وما رجعش الفلوس، عمر البطارية ساعتين.",
        "Talbou menni tasbi9 30dt 3al D17 bech yab3athli el commande.",
    ],
)
def test_words_that_are_not_person_names_stay(text):
    assert shown(text, NO_PARTIES) == (text, [])


def test_store_names_and_addresses_keep_their_kind():
    rules = RULES.with_people([], ["Sami Store", "Chez Amira"])
    assert shown("Sami Store et Chez Amira ont répondu.", rules) == (
        "Sami Store et Chez Amira ont répondu.",
        [],
    )
    assert shown("Livré au 14 rue Habib Thameur, Sfax.", rules) == (
        f"Livré au {MASK}, Sfax.",
        ["address"],
    )
    assert shown("Livrée lel 7 rue Ibn Khaldoun, Ariana, b esmi Salma.", NO_PARTIES) == (
        f"Livrée lel {MASK}, Ariana, b esmi {MASK}.",
        ["address", "name"],
    )


def test_without_name_words_only_the_given_names_are_masked():
    bare = MaskRules(name_min_length=3)
    assert shown("Le livreur Mohamed Trabelsi a appelé.", bare) == (
        "Le livreur Mohamed Trabelsi a appelé.",
        [],
    )


SEEDED_STORIES = [
    (
        "Commandit robe taille L, el commande b esmi Karim. Jatni taille M. El livreur "
        "3ayatli men 22 700 301 9bal ma ywassel w 9alli el colis 7addretou el page.",
        "Commandit robe taille L, el commande b esmi •••. Jatni taille M. El livreur "
        "3ayatli men ••• 9bal ma ywassel w 9alli el colis 7addretou el page.",
    ),
    (
        "Le colis, livré au 14 rue Habib Thameur, contenait bien la taille L (bon de "
        "livraison et photo au départ).",
        "Le colis, livré au •••, contenait bien la taille L (bon de livraison et photo au départ).",
    ),
    (
        "Khallast 120 DT bel D17 9bal el envoi kif ma tlabou, el reçu b esmi Salma. Livraison "
        "lel 7 rue Ibn Khaldoun, Ariana. 3addew 10 ayyem, ma jani chay w ma ya9raw ch el "
        "messages. Le reçu D17 et la conversation sont joints.",
        "Khallast 120 DT bel D17 9bal el envoi kif ma tlabou, el reçu b esmi •••. Livraison "
        "lel •••, Ariana. 3addew 10 ayyem, ma jani chay w ma ya9raw ch el "
        "messages. Le reçu D17 et la conversation sont joints.",
    ),
    (
        "Commandit sabbat pointure 44, mektouba fel commande. Jani 42. 9oltelhom, 9alouli "
        "« ab3athhom bel frais mte3ek ». Je demande l'échange sans frais.",
        None,
    ),
    (
        "Commandit sac cuir men el page, jani sac plastique mouch kif taswira. "
        "Ba3thtlou msg w ma jawebnich.",
        None,
    ),
    ("Jatni couleur okhra, 7kit m3ahom w rajja3ouli flousi.", None),
    (
        "Commandit sweat noir taille L men el page, 79 DT w 7 DT livraison. "
        "Jani taille S. Ba3atht photo mta3 l'étiquette w ma jawbounich.",
        None,
    ),
    (
        "Commandit montre b précommande (10 jours) w khallast avance 45 DT 3al D17. "
        "Fatou 3 jem3at w ma wselt chay, w ma3adech yjawbou 3al messages.",
        None,
    ),
    (
        "Le bon de livraison indique la taille L; la photo du client ne montre pas l'étiquette.",
        None,
    ),
]


@pytest.mark.parametrize(("text", "public"), SEEDED_STORIES)
def test_seeded_public_stories_read_the_same(text, public):
    assert shown(text, NO_PARTIES)[0] == (public or text)


def test_more_seeded_disputes_read_the_same():
    from app.demo.seed import MORE_DISPUTES

    for row in MORE_DISPUTES:
        assert shown(row.title, NO_PARTIES) == (row.title, [])
        text, kinds = shown(row.text, NO_PARTIES)
        if "esmi Salma" in row.text:
            assert kinds == ["name", "address"] and "Salma" not in text
        else:
            assert (text, kinds) == (row.text, [])
