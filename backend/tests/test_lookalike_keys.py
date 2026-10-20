import pytest

from app.services.lookalike.service import Rules, closeness, page_key
from app.services.lookalike.settings import DEFAULTS
from app.services.native_store import name_key

RULES = Rules(
    similarity_min=DEFAULTS["lookalike_similarity_min"],
    contains_min=DEFAULTS["lookalike_contains_min"],
    key_min=DEFAULTS["lookalike_key_min_length"],
    suffixes=tuple(
        sorted({name_key(w) for w in DEFAULTS["lookalike_strip_suffixes"]}, key=len, reverse=True)
    ),
    prefixes=tuple(
        sorted({name_key(w) for w in DEFAULTS["lookalike_strip_prefixes"]}, key=len, reverse=True)
    ),
)


def close(a: str, b: str) -> float | None:
    return closeness(page_key(a, RULES), page_key(b, RULES), RULES)


@pytest.mark.parametrize(
    "copy",
    [
        "chic.store.demo.tn",
        "chic_store_demo",
        "chic.store.demo2",
        "chic.st0re.dem0",
        "\u0441hic.store.demo",
        "CHIC.STORE.DEMO.OFFICIEL",
        "the.chic.store.demo",
        "chic.store.dem",
    ],
)
def test_copies_of_a_handle_look_alike(copy):
    assert close(copy, "chic.store.demo") is not None


@pytest.mark.parametrize(
    "other",
    ["mode.sfax.demo", "promo.nabeul.demo", "electro.bizerte.demo", "chez.hana.demo", "chic"],
)
def test_other_names_do_not(other):
    assert close(other, "chic.store.demo") is None


def test_folding_steps():
    assert page_key("Chic.Store.Demo.tn", RULES) == page_key("chic_store_demo", RULES)
    assert page_key("chic.store.demo2024", RULES) == page_key("chic.store.demo", RULES)
    assert page_key("shop", RULES) == "shop"
    assert page_key("rnode.store", RULES) == page_key("mode.store", RULES)


def test_short_keys_never_match():
    assert closeness("abc", "abc", RULES) is None
    assert close("chic", "chic") is None


def test_a_name_contained_in_a_longer_one():
    assert close("darrayhana", "dar.rayhana.boutique.sousse") is not None
