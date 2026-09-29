"""Derja normalization and the text-model core (no database, no storage)."""

import json

import pytest

from app.services.ai import derja
from app.services.ai.textmodel import (
    LoadedModel,
    Sample,
    TrainingError,
    dump_artifact,
    load_artifact,
    train,
)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Ma3andich FLOUSS!!!", "maaandich flous"),  # Arabizi, glossary variant, punctuation
        ("barchaaaa", "barcha"),  # elongation
        ("7aja", "haja"),
        ("5dmt", "khdmt"),
        ("150dt w 42 w d17 w 1000", "150dt w 42 w d17 w 1000"),  # numbers stay numbers
        ("+216 22 123 456", "+ 216 22 123 456"),
        ("أنا خلّصت الفلوس ـــ", "انا khallast flous"),  # diacritics, tatweel, hamza, Arabic->canon
        ("والكولي بالفلوس", "colis flous"),  # Arabic clitics
        ("l'avance w lflous", "avance w flous"),  # French elision, Latin clitic
        ("Livré, reçu, déçu", "livre recu decu"),  # accents
        ("ma wsolch el colis", "mawsolch el colis"),  # glossary phrase
        ("ما وصلش", "mawsolch"),
        ("٤٢", "42"),  # Arabic-Indic digits
        ("", ""),
    ],
)
def test_normalize(text, expected):
    assert derja.normalize_derja(text) == expected


def test_glossary_file_is_consistent():
    """No written variant maps to two different canonical words."""
    seen: dict[tuple[str, ...], str] = {}
    for entry in derja.seed_entries():
        assert entry["canonical"] and entry["category"] and entry["variants"]
        for variant in [entry["canonical"], *entry["variants"]]:
            key = tuple(derja.tokens(variant))
            assert seen.setdefault(key, entry["canonical"]) == entry["canonical"], variant
    assert len(derja.seed_entries()) >= 60
    rows = derja.seed_rows()
    assert all(len(r["term"]) <= 64 for r in rows) and len({r["term"] for r in rows}) == len(rows)


def test_glossary_from_pairs_and_version():
    g = derja.Glossary.from_pairs([("sda9", "sadaq"), ("ma famech", "mafamech")])
    assert derja.normalize_derja("sda9 ma famech", g) == "sadaq mafamech"
    assert g.version != derja.Glossary.from_pairs([("sda9", "other")]).version
    assert derja.Glossary.from_pairs(g.pairs()).phrases == g.phrases


@pytest.fixture(scope="module")
def accusation_model() -> LoadedModel:
    data = json.loads((derja.DATA_DIR / "accusation.json").read_text(encoding="utf-8"))
    g = derja.seed_glossary()
    samples = []
    for label, v in data["labels"].items():
        for t in v["examples"]:
            s = Sample(text=t, label=label, source="seed")
            s.norm = derja.normalize_derja(t, g)
            samples.append(s)
    pipeline, metrics = train(samples, holdout_fraction=0.2, min_per_class=6)
    assert metrics["classes"] == 3 and metrics["macro_f1"] > 0.75
    assert metrics["holdout"] > 30 and 0 < metrics["mean_confidence"] <= 1
    assert {c["label"] for c in metrics["per_class"]} == {"accusation", "insult", "neutral"}
    blob = dump_artifact(pipeline, name="accusation", version=1, glossary=g, trained_at="t")
    return LoadedModel.from_artifact("row", load_artifact(blob))  # round trip


def test_predict_explain_and_surface_forms(accusation_model):
    label, conf, scores, why = accusation_model.predict("rod belek, hetha NASSAB w sarrak!")
    assert label == "accusation" and conf == scores["accusation"] and 0 < conf <= 1
    assert list(scores) == sorted(scores, key=lambda k: -scores[k])
    assert "NASSAB" in why  # shown as the user wrote it
    assert not {"w", "el", "hetha"} & set(why)  # no stopwords as reasons
    assert accusation_model.tag == "accusation@v1"


def test_chunked_long_text(accusation_model):
    text = (
        "Bonjour, j'ai commandé une robe. La livraison a pris quatre jours. "
        "Le livreur était poli. Mais ce vendeur est un escroc et un voleur."
    )
    whole = accusation_model.predict(text)
    chunked = accusation_model.predict(text, chunked=True)
    assert chunked[0] == "accusation"
    assert chunked[2]["accusation"] >= whole[2]["accusation"]


def test_allowed_labels_and_empty(accusation_model):
    _, _, scores, _ = accusation_model.predict("hetha nassab", allowed={"neutral", "insult"})
    assert set(scores) == {"neutral", "insult"} and abs(sum(scores.values()) - 1) < 1e-6
    assert accusation_model.predict("hetha nassab", allowed={"nope"}) is None
    assert accusation_model.predict("!!! ...") is None


def test_not_enough_classes():
    samples = [Sample(text=f"t{i}", label="a", source="seed", norm=f"t{i}") for i in range(10)]
    with pytest.raises(TrainingError):
        train(samples, holdout_fraction=0.2, min_per_class=6)


def test_load_artifact_rejects_unknown_format():
    import io

    import joblib

    buf = io.BytesIO()
    joblib.dump({"format": 99}, buf)
    with pytest.raises(ValueError):
        load_artifact(buf.getvalue())
