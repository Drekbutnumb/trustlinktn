"""The claim helper's rules title and sentences ("Mettre en forme" without an AI provider): a
sentence never ends inside a handle, a link, a number or after an abbreviation."""

from datetime import date

import pytest

from app.services.ai.helpers import _rules_title, rules_timeline, sentences

STORY = (
    "Page electro.bizerte.demo na9ab, khallast 35 dt 3al D17 w ma jani chay ba3d 10 ayyem. "
    "Sa7eb el page ma3adech yjaweb."
)


@pytest.mark.parametrize(
    "text,expected",
    [
        (STORY, [STORY.split(". ")[0] + ".", "Sa7eb el page ma3adech yjaweb."]),
        ("Vu sur https://www.facebook.com/x.y.demo. Payé 12.5 DT.", None),
        ("J'ai écrit à M. Ali le 05.10.2026. Rien depuis !", None),
        ("Commande réf. 4471 payée. Rien reçu", ["Commande réf. 4471 payée.", "Rien reçu"]),
        ("ligne un\nligne deux", ["ligne un", "ligne deux"]),
        ("Wesh? Ma jani chay… Ba3d jem3a!", ["Wesh?", "Ma jani chay…", "Ba3d jem3a!"]),
    ],
)
def test_sentences_end_only_at_a_real_end(text, expected):
    got = sentences(text)
    if expected is None:  # two sentences, the dots inside the link / number / name kept
        assert len(got) == 2, got
        assert got[0].endswith(".") and got[1].endswith(("!", "."))
    else:
        assert got == expected


def test_title_is_never_cut_inside_a_handle():
    # The rehearsal: "Page electro." was the title. The first sentence has a label word, so the
    # title is its first clause without one, capitalised.
    title = _rules_title(STORY, None, ["na9ab"])
    assert title == "Khallast 35 dt 3al D17 w ma jani chay ba3d 10 ayyem."
    assert "electro." not in title


def test_title_keeps_a_handle_whole_in_a_clean_sentence():
    story = "J'ai payé 35 DT à la page electro.bizerte.demo le 3 octobre. Rien reçu."
    assert _rules_title(story, None, ["arnaque"]) == (
        "J'ai payé 35 DT à la page electro.bizerte.demo le 3 octobre."
    )


def test_title_skips_short_clauses_with_label_words():
    story = "Arnaque totale, voleurs. Le colis n'est jamais arrivé."
    assert _rules_title(story, None, ["arnaque", "voleur"]) == "Le colis n'est jamais arrivé."


def test_timeline_reads_dotted_dates():
    # The old split cut "05.10.2026" into three "sentences": the date was lost.
    events = rules_timeline(
        "Commande le 05.10.2026 sur la page x.y.demo. Rien reçu.", date(2026, 10, 16)
    )
    assert [e["at"] for e in events] == ["2026-10-05"]
    assert "x.y.demo" in events[0]["event"]
