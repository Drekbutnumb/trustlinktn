"""The other lookup lists in three languages (migration 0045): report reasons, post kinds,
reaction kinds, payment methods, platforms (a name), roles, store statuses, identifier types,
edge reasons, verification kinds (a name and a description)."""

import re

from sqlalchemy import delete

from app.models.commerce import PaymentMethod
from app.models.users import Role
from app.services.lookup_words import NAMED_LISTS, WORDED_LISTS

NEW_NAMED = (
    "content_report_reasons",
    "post_kinds",
    "reaction_kinds",
    "payment_methods",
    "platforms",
)
NEW_WORDED = ("roles", "store_statuses", "identifier_types", "edge_reasons", "verification_kinds")
ARABIC = re.compile(r"[؀-ۿ]")
# Brand names stay as they are in every language.
SAME_IN_EVERY_LANGUAGE = {("platforms", "trustlinktn"), ("payment_methods", "flouci")}


async def test_every_list_is_worded_in_three_languages(api):
    ref = (await api.get("/api/v1/reference")).json()
    assert set(ref["names"]) == set(NAMED_LISTS)
    assert set(ref["descriptions"]) == set(NEW_WORDED)
    assert set(WORDED_LISTS) >= set(NEW_WORDED)
    for key in (*NEW_NAMED, *NEW_WORDED):
        assert ref["names"][key], key
        for code, words in ref["names"][key].items():
            assert all(words.values()), (key, code, words)
            if (key, code) not in SAME_IN_EVERY_LANGUAGE:
                assert ARABIC.search(words["ar"]), (key, code, words)
    for key in NEW_WORDED:
        assert set(ref["descriptions"][key]) == set(ref["names"][key])
        for code, words in ref["descriptions"][key].items():
            assert all(words.values()) and ARABIC.search(words["ar"]), (key, code, words)

    names = ref["names"]
    assert names["payment_methods"]["cod"] == {
        "fr": "Paiement à la livraison",
        "ar": "الدفع عند الاستلام",
        "en": "Cash on delivery",
    }
    assert names["content_report_reasons"]["personal_info"]["fr"] == "Informations personnelles"
    assert names["verification_kinds"]["native"]["fr"] == "Vérifiée sur TrustLinkTN"
    assert names["verification_kinds"]["social"]["fr"] == "Vérifiée"
    assert names["store_statuses"]["paused"]["ar"] == "متوقف مؤقتًا"
    assert names["roles"]["moderator"] == {"fr": "Modérateur", "ar": "مشرف", "en": "Moderator"}
    # The English description is the older `description` column.
    assert ref["descriptions"]["roles"]["admin"]["en"] == (
        "Full access, manages moderators and settings"
    )

    # The rows carry their words next to the older English field.
    cod = next(m for m in ref["payment_methods"] if m["code"] == "cod")
    assert cod["label"] == "Cash on delivery" and cod["name"]["ar"] == "الدفع عند الاستلام"
    facebook = next(p for p in ref["platforms"] if p["code"] == "facebook")
    assert facebook["name"] == "Facebook" and facebook["names"]["ar"] == "فيسبوك"


async def test_words_are_facts_never_labels(api):
    """No word of these lists carries a label word (the hard rule on labels)."""
    ref = (await api.get("/api/v1/reference")).json()
    label_words = [w.lower() for w in ref["label_words"]]
    texts = [
        text
        for group in (ref["names"], ref["descriptions"])
        for key, codes in group.items()
        if key in (*NEW_NAMED, *NEW_WORDED)
        for words in codes.values()
        for text in words.values()
    ]
    assert texts
    for text in texts:
        assert not any(w in text.lower() for w in label_words), text


async def test_community_lists_carry_their_words(api):
    ref = (await api.get("/api/v1/community/reference")).json()
    kinds = {k["code"]: k for k in ref["post_kinds"]}
    assert kinds["store_post"]["name"] == {
        "fr": "Publication de boutique",
        "ar": "منشور متجر",
        "en": "Store post",
    }
    assert kinds["store_post"]["label"] == "Store post (verified stores)"  # the older field
    reactions = {r["code"]: r for r in ref["reaction_kinds"]}
    assert reactions["helpful"]["name"]["fr"] == "Utile"
    reasons = {r["code"]: r for r in ref["report_reasons"]}
    assert reasons["spam"]["name"]["ar"] == "إشهار أو رسائل مزعجة"
    assert list(reasons)[-1] == "other"  # "other" stays last
    listed = (await api.get("/api/v1/content-reports/reasons")).json()
    assert {r["code"]: r["name"] for r in listed} == {c: r["name"] for c, r in reasons.items()}


async def test_a_row_not_worded_yet_falls_back_to_its_older_english_field(api, session):
    """A row added without its words (a later migration that forgot them): the English name is
    the older field, the other languages stay null (the pages use their own words)."""
    session.add(PaymentMethod(code="cheque_t", label="Cheque"))
    session.add(Role(code="auditor_t", description="Reads the audit log"))
    await session.commit()
    try:
        ref = (await api.get("/api/v1/reference")).json()
        english_only = {"fr": None, "ar": None, "en": "Cheque"}
        assert ref["names"]["payment_methods"]["cheque_t"] == english_only
        cheque = next(m for m in ref["payment_methods"] if m["code"] == "cheque_t")
        assert cheque["name"] == english_only
        # A worded list without an older name: no English name either, the description stays.
        assert ref["names"]["roles"]["auditor_t"] == {"fr": None, "ar": None, "en": None}
        assert ref["descriptions"]["roles"]["auditor_t"]["en"] == "Reads the audit log"
    finally:  # lookup rows outlive the test (they are not truncated)
        await session.execute(delete(PaymentMethod).where(PaymentMethod.code == "cheque_t"))
        await session.execute(delete(Role).where(Role.code == "auditor_t"))
        await session.commit()
