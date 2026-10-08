"""The AI's lines for staff as codes + values (worded by the moderator pages in fr / ar / en):
the fast-track's reasons (services/ai/fasttrack.py Reason) and the notes of AI reports on
community content (services/ai/community_ai.py AiNote). The English line stays next to the code
for older readers."""

import pytest

from app.services.ai import fasttrack
from app.services.ai.community_ai import (
    AI_NOTE_CODES,
    AiNote,
    ai_note_parts,
    photo_note,
    reads_as_note,
)
from app.services.ai.fasttrack import REASON_CODES, Decision, Reason

# ---------- fast-track reasons ----------


class _Check:
    def __init__(self, passed, detail="target not found in the text read", code="target_found"):
        self.passed, self.detail, self.detail_code = passed, detail, code


def test_a_decision_keeps_the_english_line_next_to_its_code():
    d = Decision(
        False,
        [
            Reason("fast_track_off", "fast-track is turned off"),
            fasttrack._images_processing(2),
            fasttrack.MODERATOR_ON_IT,
        ],
    )
    assert d.as_json() == {
        "reasons": [
            "fast-track is turned off",
            "2 image(s) still being processed",
            "a moderator is already reviewing it",
        ],
        "reason_codes": [
            {"code": "fast_track_off", "params": {}},
            {"code": "images_processing", "params": {"count": 2}},
            {"code": "moderator_on_it", "params": {}},
        ],
    }
    assert Decision(True).as_json() == {"reasons": [], "reason_codes": []}


@pytest.mark.parametrize(
    "check,state,text",
    [
        (None, "not_run", "target_in_evidence: not run"),
        (_Check(None, "no text read yet", "no_text_read"), "could_not_run", None),
        (_Check(False, "handle not in the text", "target_not_found"), "not_passed", None),
    ],
)
def test_a_required_check_says_its_state(check, state, text):
    r = fasttrack._required_check("target_in_evidence", check)
    assert r.code == "required_check"
    assert r.params == {
        "check": "target_in_evidence",
        "state": state,
        "detail_code": check.detail_code if check else None,
    }
    assert r.text == (text or f"target_in_evidence: {check.detail}")


def test_the_teachers_reasons_come_back_with_their_codes():
    data = {
        "reasons": ["the external AI reads the claim type as none of the types"],
        "reason_codes": [{"code": "teacher_reads_type", "params": {"type": None}}],
    }
    [r] = fasttrack._reasons_of(data)
    assert (r.code, r.params, r.text) == ("teacher_reads_type", {"type": None}, data["reasons"][0])
    # an answer stored without its codes keeps its text (and a generic code)
    [old] = fasttrack._reasons_of({"reasons": ["something else"]})
    assert (old.code, old.text) == ("teacher_disagreed", "something else")
    assert fasttrack._reasons_of(None) == []


def test_every_reason_code_is_listed_once():
    assert len(set(REASON_CODES)) == len(REASON_CODES)
    built = {
        fasttrack.MORE_EVIDENCE.code,
        fasttrack.MODERATOR_ON_IT.code,
        fasttrack.NOT_PUBLISHED.code,
        fasttrack.TEACHER_DISAGREED.code,
        fasttrack._images_processing(1).code,
        fasttrack._required_check("x", None).code,
    }
    assert built <= set(REASON_CODES)


# ---------- notes of AI reports ----------


@pytest.mark.parametrize(
    "note,line",
    [
        (
            reads_as_note("accusation", 0.934, ["nassab", "rahou", "", "a", "b", "c", "d"]),
            "AI: reads as accusation (0.93); words: nassab, rahou, a, b, c",
        ),
        (reads_as_note("insult", None, ["7mar"]), "AI: reads as insult (external AI); words: 7mar"),
        (reads_as_note("insult", None, []), "AI: reads as insult (external AI)"),
        (
            photo_note(
                [
                    {"fact": "registered_original_of", "platform": "instagram", "handle": "chic"},
                    {"fact": "seen_earlier_on", "platform": "facebook", "handle": "x"},
                ]
            ),
            "AI: 2 photo(s) registered as another store's original (instagram chic)",
        ),
        (
            photo_note([{"fact": "seen_earlier_on_staff"}]),
            "AI: 1 photo(s) seen earlier on another store",
        ),
    ],
)
def test_a_note_is_one_english_line_read_back_as_its_code(note, line):
    assert note.code in AI_NOTE_CODES
    assert note.text == line
    assert ai_note_parts(line) == note


def test_the_seeds_line_and_hand_written_notes():
    seed = "AI: 1 photo(s) registered as another store's original (instagram chic.store.demo)"
    assert ai_note_parts(seed) == AiNote(
        "photo_registered_elsewhere", {"count": 1, "where": "instagram chic.store.demo"}
    )
    for typed in (None, "", "accusation 0.93", "Publicité pour une autre page", "AI: something"):
        assert ai_note_parts(typed) is None
