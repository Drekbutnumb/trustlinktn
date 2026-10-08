"""STO-8 "Remplir depuis ma page": the cleaning rules of the proposal (pure functions, no DB).
The page's own words only, then the one line without links, @names, hashtag runs, phone numbers
or label words, cut to the field; hashtags by the shop rules; categories by the setting's words."""

from app.services.settings import DEFAULTS
from app.services.store_prefill import (
    TAGLINE_MAX,
    PageNoise,
    clean_tagline,
    match_categories,
    page_hashtags,
    page_words,
    proposed_hashtags,
)

NOISE = PageNoise.of(DEFAULTS["store_prefill_page_noise"])
LABELS = list(DEFAULTS["label_words"])
WORDS = DEFAULTS["store_prefill_category_words"]
TOP = {"fashion", "beauty", "home", "electronics", "food_craft", "other"}
RSQ = "\N{RIGHT SINGLE QUOTATION MARK}"  # how Facebook writes "J'aime"


def line(raw: str, names: list[str] | None = None):
    text, _ = page_words(raw, NOISE, names or [])
    return clean_tagline(text, label_words=LABELS, noise=NOISE)


def test_the_field_limit_comes_from_the_details_form():
    assert TAGLINE_MAX == 160


def test_instagram_counters_and_its_own_sentence_are_not_the_bio():
    raw = (
        "1,234 Followers, 56 Following, 78 Posts - See Instagram photos and videos from "
        "Lin & Fil (@linetfil)"
    )
    assert page_words(raw, NOISE, []) == ("", True)


def test_the_quoted_bio_after_the_colon_is_taken():
    raw = (
        "1,234 Followers, 56 Following, 78 Posts - Lin & Fil (@linetfil) on Instagram: "
        '"Vêtements en lin, coupés et cousus à Tunis. Petites séries. #lin #faitmain"'
    )
    text, trimmed = page_words(raw, NOISE, [])
    assert trimmed
    assert text == "Vêtements en lin, coupés et cousus à Tunis. Petites séries. #lin #faitmain"
    out = clean_tagline(text, label_words=LABELS, noise=NOISE)
    assert out.text == "Vêtements en lin, coupés et cousus à Tunis. Petites séries."
    assert out.removed == ["hashtag"]


def test_facebook_counters_name_and_phone_number_go():
    raw = (
        f"Jasmin Déco. 2 345 mentions J{RSQ}aime · 12 en parlent. Coussins, nappes et rideaux "
        "brodés à la main à Sousse. Commandes en message ☎ 20 000 000 #faitmain #broderie #sousse"
    )
    out = line(raw, names=["Jasmin Déco"])
    assert out.text == (
        "Coussins, nappes et rideaux brodés à la main à Sousse. Commandes en message"
    )
    assert out.removed == ["hashtag", "phone_number"]
    assert "20" not in out.text


def test_the_word_announcing_a_number_goes_with_it():
    out = line("Robes en lin. Tél : 98 765 432. WhatsApp 22 123 456")
    assert out.text == "Robes en lin."
    assert out.removed == ["phone_number"]


def test_links_emails_and_names_go_a_sentence_with_a_label_word_goes_whole():
    out = line("Parfums faits à #Nabeul. Pas une arnaque ! www.dar.tn contact@dar.tn @dar.jasmin")
    assert out.text == "Parfums faits à Nabeul."
    assert out.removed == ["link", "email", "mention", "hashtag", "label_word"]


def test_the_ownership_code_left_in_the_bio_goes():
    out = line("Robes en lin cousues à Tunis. TL-7F3K9Q")
    assert out.text == "Robes en lin cousues à Tunis."
    assert out.removed == ["verification_code"]


def test_arabic_bio():
    out = line("ملابس نسائية من تونس للطلب واتساب 98123456 #موضة")
    assert out.text == "ملابس نسائية من تونس للطلب"
    assert out.removed == ["hashtag", "phone_number"]


def test_a_long_bio_is_cut_at_a_word_with_an_ellipsis():
    out = line("Smartphones, accessoires et PC portables à Sfax, garantie un an. " * 4)
    assert out.shortened
    assert len(out.text) <= TAGLINE_MAX
    assert out.text.endswith("…") and not out.text.endswith(" …")


def test_hashtags_follow_the_shop_rules():
    raw = page_hashtags("#Lin #lin #FaitMain #arnaque #a #boutique22123456 #robe #tunis #été #x2")
    tags, left_out = proposed_hashtags(raw, label_words=LABELS, max_tags=5)
    # duplicates merged; a label word, a single letter, a phone number refused; over 5 left out
    assert tags == ["lin", "faitmain", "robe", "tunis", "été"]
    assert left_out == 4


def test_categories_from_the_settings_words_in_the_order_the_page_names_them():
    codes, words = match_categories(
        "Parfums et coussins brodés, rideaux. Vêtements aussi", WORDS, TOP
    )
    assert codes == ["beauty", "home", "fashion"]
    assert words == ["parfum", "coussin", "vêtement"]


def test_categories_ignore_a_code_that_is_not_offered_and_unknown_words():
    assert match_categories("Coussins brodés", WORDS, {"fashion"}) == ([], [])
    assert match_categories("Nous réparons des vélos", WORDS, TOP) == ([], [])
    # a plural, an article joined in Arabic; not a longer word that starts the same
    assert match_categories("الملابس التونسية", WORDS, TOP)[0] == ["fashion"]
    assert match_categories("Nos modèles", WORDS, TOP) == ([], [])
