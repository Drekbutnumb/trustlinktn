"""A store's message that asks to be paid before delivery is recognised (CAT-8), in French, Derja,
Arabic and English, without accents or case; a normal answer about payment at delivery is not."""

import pytest

from app.services.catalogue.market_settings import DEFAULTS
from app.services.catalogue.pay_first import detect_pay_first

PHRASES = DEFAULTS["pay_first_phrases"]


@pytest.mark.parametrize(
    "text",
    [
        "Il faut payer d'avance par virement.",
        "PAIEMENT D'AVANCE obligatoire, ensuite on expédie",
        "Paiement d’avance, merci",  # noqa: RUF001  (a curly apostrophe)
        "paiement a l'avance svp",  # no accent
        "On demande un paiement anticipé de 20 dt",
        "Vous payez avant la livraison, c'est la règle",
        "khalles 9bal el livraison",
        "Khalles el avance w nab3athlek",
        "الدفع المسبق فقط",
        "دفع مسبق",
        "Please pay first, then we ship",
        "Advance payment only",
        "Pay in advance",
    ],
)
def test_a_message_that_asks_to_be_paid_first_is_recognised(text):
    assert detect_pay_first(text, PHRASES) is True


@pytest.mark.parametrize(
    "text",
    [
        "Paiement à la livraison, comme partout ici.",
        "Vous payez au livreur, à la réception.",
        "Livré en avance, c'est rare mais ça arrive",
        "Oui, prenez votre taille habituelle.",
        "Le colis part demain avec une avance de livraison de deux jours",  # not a payment
        "",
    ],
)
def test_a_normal_message_is_not_flagged(text):
    assert detect_pay_first(text, PHRASES) is False


def test_the_phrases_are_the_admins_to_edit():
    assert detect_pay_first("envoie 10 dt sur mon wallet d'abord", PHRASES) is False
    assert detect_pay_first("envoie 10 dt sur mon wallet d'abord", ["sur mon wallet d'abord"])
    assert detect_pay_first("anything", []) is False
    # Whole words: a phrase inside another word is not a match.
    assert detect_pay_first("prepayments are not offered", ["prepayment"]) is False
