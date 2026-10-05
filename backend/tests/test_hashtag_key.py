"""One key per hashtag, whatever the spelling (CAT-4)."""

from app.services.catalogue.hashtags import hashtag_key


def test_spellings_meet():
    assert hashtag_key("#Lin") == hashtag_key("kattan") == hashtag_key("كتان") == "lin"
    assert hashtag_key("#Robe") == hashtag_key("rouba") == hashtag_key("فستان")
    assert hashtag_key("3otr") == hashtag_key("parfum")


def test_accents_and_marks():
    assert hashtag_key("#Écouteurs") == hashtag_key("ecouteurs")
    assert hashtag_key("  #CANAPÉ ") == "canape"


def test_unknown_word_kept_and_whole():
    assert hashtag_key("#lina") == "lina"
    assert hashtag_key("lin") != hashtag_key("lina")
    assert hashtag_key("###") == ""
