"""The words of the lookup rows (claim types, outcomes, evidence kinds) in fr / ar / en."""

from types import SimpleNamespace

import pytest

from app.core.errors import ValidationFailedError
from app.services.lookup_words import (
    ADMIN_LISTS,
    NAMED_LISTS,
    WORDED_LISTS,
    apply_words,
    descriptions_of,
    has_descriptions,
    merge_legacy_description,
    names_by_code,
    names_of,
    older_english,
    switchable,
    words_input,
)


def row(**words):
    base = dict.fromkeys(
        ("name_fr", "name_ar", "name_en", "description", "description_fr", "description_ar")
    )
    return SimpleNamespace(**{**base, **words})


def test_english_description_is_the_description_column():
    r = row(name_fr="Colis perdu", description="Parcel lost", description_ar="طرد مفقود")
    assert names_of(r) == {"fr": "Colis perdu", "ar": None, "en": None}
    assert descriptions_of(r) == {"fr": None, "ar": "طرد مفقود", "en": "Parcel lost"}


def test_older_description_field_is_english_unless_descriptions_en_is_sent():
    assert merge_legacy_description(None, None) is None
    assert merge_legacy_description(None, "Lost") == {"en": "Lost"}
    assert merge_legacy_description({"fr": "Perdu"}, "Lost") == {"fr": "Perdu", "en": "Lost"}
    assert merge_legacy_description({"en": "Parcel lost"}, "Lost") == {"en": "Parcel lost"}


def test_words_input_takes_the_words_out_of_the_body():
    data = {"name": {"fr": "A"}, "description": "B", "weight": 1.0}
    name, descriptions = words_input(data)
    assert (name, descriptions, data) == ({"fr": "A"}, {"en": "B"}, {"weight": 1.0})


def test_apply_changes_only_the_languages_given_and_trims():
    r = row(name_fr="Ancien", name_ar="قديم", name_en="Old", description="Old one")
    changes = apply_words(r, {"fr": "  Nouveau ", "ar": None}, {"en": "New one"}, creating=False)
    assert changes == {"name_fr": "Nouveau", "description": "New one"}
    assert (r.name_fr, r.name_ar, r.name_en, r.description) == (
        "Nouveau",
        "قديم",
        "Old",
        "New one",
    )
    # The same text again changes nothing.
    assert apply_words(r, {"fr": "Nouveau"}, None, creating=False) == {}


def test_blank_word_is_refused():
    with pytest.raises(ValidationFailedError) as e:
        apply_words(row(), {"ar": "   "}, None, creating=False)
    assert e.value.code == "invalid_input" and "name.ar" in str(e.value)


def test_new_row_needs_every_language():
    with pytest.raises(ValidationFailedError) as e:
        apply_words(
            row(), {"fr": "Message vocal", "en": "Voice note"}, {"en": "Voice"}, creating=True
        )
    message = str(e.value)
    assert "name.ar" in message and "descriptions.fr" in message
    assert "name.fr" not in message and "descriptions.en" not in message
    r = row()
    apply_words(
        r,
        {"fr": "Message vocal", "ar": "رسالة صوتية", "en": "Voice note"},
        {"fr": "Vocal", "ar": "صوتية", "en": "Voice"},
        creating=True,
    )
    assert descriptions_of(r) == {"fr": "Vocal", "ar": "صوتية", "en": "Voice"}


def test_older_english_field_stands_in_for_a_missing_english_name():
    """Named lists (migration 0045): `label` / `name` is the older English name."""
    method = SimpleNamespace(
        code="cod", label="Cash on delivery", name_fr="Paiement à la livraison", name_ar=None
    )
    method.name_en = None
    assert names_of(method, method.label) == {
        "fr": "Paiement à la livraison",
        "ar": None,
        "en": "Cash on delivery",
    }
    method.name_en = "Cash at delivery"  # a worded English name wins
    assert names_of(method, method.label)["en"] == "Cash at delivery"
    assert older_english(method, "payment_methods") == "Cash on delivery"
    platform = SimpleNamespace(code="x", name="X", name_fr=None, name_ar=None, name_en=None)
    assert older_english(platform, "platforms") == "X"
    assert older_english(row(), "roles") is None  # a worded list has no older name
    assert names_by_code("platforms", [platform]) == {"x": {"fr": None, "ar": None, "en": "X"}}


def test_every_worded_list_is_a_named_list():
    assert set(WORDED_LISTS) <= set(NAMED_LISTS)
    for key, (model, older) in NAMED_LISTS.items():
        columns = model.__table__.columns
        assert {"code", "name_fr", "name_ar", "name_en"} <= set(columns.keys()), key
        if key in WORDED_LISTS:
            assert {"description", "description_fr", "description_ar"} <= set(columns.keys())
        if older:
            assert older in columns, key


def test_the_lists_an_admin_words_through_the_generic_routes():
    """GET / PATCH /admin/lists/{list}: the other lists (the claim lists have their own
    routes); a kept code is only in a list that can be switched."""
    assert set(ADMIN_LISTS) == set(NAMED_LISTS) - {
        "claim_types",
        "claim_outcomes",
        "evidence_kinds",
    }
    assert switchable("payment_methods") and switchable("identifier_types")
    assert not switchable("roles")  # words only
    assert not switchable("store_statuses")  # no on/off flag in the table
    assert has_descriptions("roles") and not has_descriptions("platforms")
    for key, spec in ADMIN_LISTS.items():
        assert not spec.keep_active or switchable(key), key
