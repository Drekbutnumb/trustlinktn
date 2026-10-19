import pytest

from app.services.ai.brief import _blocked_words, _without_labels
from app.services.imaging import Box
from app.services.ocr import OcrWord, plain_text
from app.services.ocr_masks import (
    ALL_LABELS,
    MaskRules,
    label_of,
    line_phone_spans,
    name_fold,
    ocr_digits,
    propose,
    propose_names,
)
from app.services.settings import DEFAULTS


def _plain(items) -> tuple[str, ...]:
    return tuple(dict.fromkeys(plain_text(w) for w in items))


NAME_WORDS = DEFAULTS["redaction_name_words"]
ADDRESS_WORDS = DEFAULTS["redaction_address_words"]
RULES = MaskRules(
    labels=frozenset(DEFAULTS["redaction_ocr_labels"]),
    margin=DEFAULTS["redaction_ocr_margin_px"],
    phone_max_lines=DEFAULTS["redaction_ocr_phone_max_lines"],
    strong=_plain(ADDRESS_WORDS["strong"]),
    weak=_plain(ADDRESS_WORDS["weak"]),
    address_labels=_plain(ADDRESS_WORDS["labels"]),
    fillers=_plain(ADDRESS_WORDS["fillers"]),
    name_labels=tuple(sorted(_plain(NAME_WORDS["labels"]), key=len, reverse=True)),
    name_fillers=_plain(NAME_WORDS["fillers"]),
    first_names=frozenset(name_fold(n) for n in NAME_WORDS["first_names"]),
    particles=frozenset(name_fold(n) for n in NAME_WORDS["particles"]),
    name_min_length=DEFAULTS["public_mask_name_min_length"],
    name_line_max_words=DEFAULTS["redaction_name_line_max_words"],
    header_share=DEFAULTS["redaction_name_header_share"],
)
HEIGHT = 1000


def lines(*items: tuple[str, int]) -> list[OcrWord]:
    return [OcrWord(f"w{i}", t, Box(10, y, 300, 30, 0.9)) for i, (t, y) in enumerate(items)]


def names_found(words, names=(), keep=()) -> list[str]:
    out = propose_names(words, 800, HEIGHT, RULES, names=names, keep=keep)
    assert all((p.label, p.kind, p.source) == ("name", "name", "ai") for p in out)
    return [words[p.lines[0]].text for p in out]


def test_every_label_is_on_by_default_and_reads_back():
    assert set(DEFAULTS["redaction_ocr_labels"]) == set(ALL_LABELS)
    assert label_of("ai", "name") == "name" and label_of("ocr", "name") == "handle"
    assert label_of("ocr", "other") == "email" and label_of("ocr", "phone") == "phone"
    assert label_of("ai", "face") is None and label_of("moderator", "name") is None


@pytest.mark.parametrize(
    "written",
    [
        "22 123 456",
        "22123456",
        "22.123.456",
        "22-123-456",
        "2 2 1 2 3 4 5 6",
        "+216 22 123 456",
        "+21622123456",
        "(+216) 22-123-456",
        "+216 (22) 123 456",
        "00216 22 123 456",
        "0021622123456",
        "216 22 123 456",
        "٢٢ ١٢٣ ٤٥٦",
        "+٢١٦ ٢٢ ١٢٣ ٤٥٦",
        "۰۰۲۱۶۲۲۱۲۳۴۵۶",
        "22.12.34.56",
        "22 12 34 56",
        "+216 22.12.34.56",
        "٢٢.١٢.٣٤.٥٦",
        "2O 123 456",
        "22 l23 456",
        "Tel:22123456",
        "WhatsApp 22 123 456 svp",
    ],
)
def test_a_tunisian_number_is_found_however_it_is_written(written):
    spans = line_phone_spans(f"Mon numéro {written} merci")
    assert [p for _, _, p in spans] == (
        ["+21620123456"] if written.startswith("2O") else ["+21622123456"]
    )
    [p] = propose(lines((f"Mon numéro {written}", 40)), 800, HEIGHT, RULES)
    assert (p.label, p.kind, p.source) == ("phone", "phone", "ocr")


@pytest.mark.parametrize(
    "text",
    [
        "le 12.09.2026",
        "22.09.26 14:30",
        "Total 1 250,500 DT",
        "RIB 08 006 0123456789",
        "Commande 2026-09-12 85 DT",
        "D17",
        "Taille S 38",
    ],
)
def test_what_is_not_a_number(text):
    assert line_phone_spans(text) == []


def test_look_alike_letters_are_read_as_digits_only_inside_digit_groups():
    assert ocr_digits("Tel 2O 123 456") == "Tel 20 123 456"
    assert ocr_digits("22 l23 4S6") == "22 123 456"
    assert ocr_digits("Bonjour SOS 3la D17 Ok") == "Bonjour SOS 3la D17 Ok"
    assert len(ocr_digits("2O 1Z3")) == len("2O 1Z3")


def test_a_number_split_over_two_lines_in_pairs_is_one_box():
    words = lines(("Appelez-moi au 22.12", 100), ("34.56 svp", 135))
    [p] = propose(words, 800, HEIGHT, RULES)
    assert (p.label, p.lines) == ("phone", (0, 1))


def test_names_are_compared_folded():
    assert name_fold("Mo7amed") == name_fold("Mohammed") == name_fold("MOHAMED") == "mohamed"
    assert name_fold("Sarra") == name_fold("Sara") and name_fold("3ali") == "ali"
    assert name_fold("Hédi") == "hedi" and name_fold("أميرة") == name_fold("اميره")


def test_the_parties_names_are_found_in_any_line():
    words = lines(
        ("Hela vient de payer le colis", 600),
        ("@hela.g sur Instagram", 640),
        ("Ghar bi", 680),
        ("Merci beaucoup", 720),
    )
    found = names_found(words, names=["Hela Gharbi", "hela.g"])
    assert found == ["Hela vient de payer le colis", "@hela.g sur Instagram"]


def test_a_name_part_shorter_than_three_letters_or_a_particle_is_not_looked_for():
    words = lines(("Ben oui, je confirme", 600), ("Al Capone", 640))
    assert names_found(words, names=["Amira Ben Salah", "Al"]) == []


def test_arabizi_spelling_of_a_given_name_is_found():
    assert names_found(lines(("ya Mo7amed winek", 600)), names=["Mohamed Trabelsi"]) == [
        "ya Mo7amed winek"
    ]


def test_a_name_label_marks_its_line_or_the_next_one():
    words = lines(
        ("Destinataire : Sami Jlassi", 100),
        ("Nom et prénom :", 140),
        ("Rania Mejri", 175),
        ("Livreur: Mo7amed", 220),
        ("الاسم: أميرة", 260),
        ("Client satisfait", 300),
        ("Client : 22 123 456", 340),
    )
    assert names_found(words) == [
        "Destinataire : Sami Jlassi",
        "Rania Mejri",
        "Livreur: Mo7amed",
        "الاسم: أميرة",
    ]


def test_name_shaped_lines():
    words = lines(
        ("Yassine", 20),
        ("Amira Ben Salah", 300),
        ("أميرة بن صالح", 340),
        ("Bonjour Mohamed", 380),
        ("Sami", 600),
        ("bonjour mohamed", 640),
        ("Livraison Rapide Tunis", 680),
        ("Mohamed a dit que le colis arrive demain matin", 720),
    )
    assert names_found(words) == [
        "Yassine",
        "Amira Ben Salah",
        "أميرة بن صالح",
        "Bonjour Mohamed",
    ]


def test_a_store_name_is_never_a_name():
    words = lines(("Amira Shop", 20), ("Maison Ben Arous", 300), ("Amira Shop livre demain", 600))
    keep = ["Amira Shop", "Maison Ben Arous", "amira.shop"]
    assert names_found(words, names=["Amira Shop"], keep=keep) == []
    assert names_found(words[:2]) == ["Amira Shop", "Maison Ben Arous"]


def test_names_can_be_turned_off_by_the_settings():
    no_names = MaskRules(**{**RULES.__dict__, "labels": frozenset({"phone"})})
    assert propose_names(lines(("Amira Ben Salah", 20)), 800, HEIGHT, no_names) == []


def test_propose_alone_never_proposes_a_name():
    out = propose(lines(("Amira Ben Salah", 20), ("Tel 22 123 456", 60)), 800, HEIGHT, RULES)
    assert [(p.label, p.source) for p in out] == [("phone", "ocr")]


def test_the_brief_never_quotes_a_label_word_and_blocks_verdicts():
    words = DEFAULTS["label_words"]
    assert _without_labels("C'est un arnaqueur, un vrai nassab", words) == (
        "C'est un [word removed], un vrai [word removed]"
    )
    blocked = DEFAULTS["ai_claim_brief_blocked_words"]
    assert _blocked_words("The store is guilty of this", blocked) == ["guilty"]
    assert _blocked_words("The screenshot looks falsified", blocked) == ["falsifi*"]
    assert _blocked_words("We recommend dismissing it", blocked) == ["recommend*"]
    assert _blocked_words("Le commentaire du livreur", blocked) == []
    assert _blocked_words("The amounts differ: 89 DT and 120 DT", blocked) == []
