"""What a listing's public page says about its seller (recorded pages, no network)."""

from pathlib import Path

from app.services.listing_seller.extract import seller_on_page

PAGES = Path(__file__).parent / "fixtures" / "listings"
SHOP_ID = "3f2a9c1e-7b4d-4e8a-9c21-5d6e7f8a9b0c"


def page(name: str) -> str:
    return (PAGES / name).read_text(encoding="utf-8")


def test_tayara_shop_listing_names_its_shop():
    found = seller_on_page("tayara", page("tayara_shop.html"), "66f1a2b3c4d5e6f708192a3b")
    assert found.state == "found"
    assert found.seller_url == f"https://www.tayara.tn/shop/{SHOP_ID}/"
    assert found.name == "Maison Yasmine Déco"  # a shop's own name, as the page shows it
    # The page also carries the shop's phone and e-mail: never read, never kept.
    assert "98000111" not in repr(found) and "@" not in repr(found)


def test_tayara_link_in_the_listing_text_is_never_taken():
    # The description points at another shop: only the platform's own seller data counts.
    found = seller_on_page("tayara", page("tayara_shop.html"))
    assert "atelier-voisin" not in (found.seller_url or "")


def test_tayara_private_seller_is_no_shop():
    html = page("tayara_private.html")
    assert seller_on_page("tayara", html, "66f1a2b3c4d5e6f708192b77").state == "no_shop"


def test_tayara_page_of_another_listing_names_nobody():
    found = seller_on_page("tayara", page("tayara_shop.html"), "66f1a2b3c4d5e6f708190000")
    assert found.state == "hidden"


def test_tayara_without_listing_data_reads_the_one_shop_link():
    html = page("tayara_shop.html").split('<script id="__NEXT_DATA__"')[0]
    found = seller_on_page("tayara", html)
    assert (found.state, found.seller_url, found.name) == (
        "found",
        f"https://www.tayara.tn/shop/{SHOP_ID}/",
        None,
    )
    two = html.replace("</main>", '<a href="/shop/another-shop/">Une autre</a></main>')
    assert seller_on_page("tayara", two).state == "hidden"  # two shops: never guessed


def test_facebook_listing_that_shows_its_seller():
    found = seller_on_page("facebook", page("facebook_seller.html"))
    assert found.state == "found"
    assert found.seller_url == "https://www.facebook.com/profile.php?id=100071234567890"
    assert found.name is None  # a person's profile: the name is never kept


def test_facebook_page_seller_keeps_the_page_name():
    html = page("facebook_seller.html").replace('"__typename":"User"', '"__typename":"Page"')
    found = seller_on_page("facebook", html)
    assert (found.state, found.name) == ("found", "Ines Ben Salah")


def test_facebook_listing_that_hides_its_seller():
    found = seller_on_page("facebook", page("facebook_hidden.html"))
    assert (found.state, found.seller_url) == ("hidden", None)


def test_facebook_profile_link_in_the_text_is_never_taken():
    # Without the listing data only the page's own seller link counts, never the description's.
    html = page("facebook_seller.html").split('<script type="application/json"')[0]
    found = seller_on_page("facebook", html)
    assert found.seller_url == "https://www.facebook.com/profile.php?id=100071234567890"
    text_only = html.replace('href="/marketplace/profile/100071234567890/?ref=listing_seller"', "")
    assert seller_on_page("facebook", text_only).state == "hidden"


def test_facebook_two_sellers_on_one_page_names_nobody():
    html = page("facebook_seller.html").replace(
        "</body>",
        '<script type="application/json">{"marketplace_listing_seller":'
        '{"__typename":"User","id":"100099999999999","name":"X"}}</script></body>',
    )
    assert seller_on_page("facebook", html).state == "hidden"


def test_broken_or_foreign_pages_name_nobody():
    assert seller_on_page("tayara", "<html><body>Erreur</body></html>").state == "hidden"
    broken = '<script id="__NEXT_DATA__" type="application/json">{not json</script>'
    assert seller_on_page("tayara", broken).state == "hidden"
    assert seller_on_page("facebook", '"marketplace_listing_seller": {broken').state == "hidden"
    assert seller_on_page("instagram", page("facebook_seller.html")).state == "hidden"
