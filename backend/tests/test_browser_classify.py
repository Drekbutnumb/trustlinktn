from app.services.browser import classify

LONG = "Boutique vêtements femme, livraison 58 wilayas. " * 10


def test_normal_page_is_ok():
    assert classify(200, "https://www.tayara.tn/shop/x", "Shop", LONG) == "ok"


def test_short_page_with_description_is_ok():
    # Instagram / Facebook often put the bio in og:description only.
    assert classify(200, "https://www.instagram.com/x/", "x", "tiny", "Bio TL-7F3K9Q") == "ok"


def test_empty_app_shell_is_blocked():
    assert classify(200, "https://www.tiktok.com/@x", "TikTok", "Loading…") == "blocked"


def test_login_walls_are_blocked():
    assert (
        classify(200, "https://www.instagram.com/accounts/login/?next=/x/", "Login", LONG)
        == "blocked"
    )
    assert classify(200, "https://www.facebook.com/checkpoint/123", "FB", LONG) == "blocked"
    assert classify(200, "https://x.tn/", "Verify you are human", LONG) == "blocked"


def test_http_errors():
    assert classify(404, "https://x.tn/", None, "") == "not_found"
    assert classify(403, "https://x.tn/", None, LONG) == "blocked"
    assert classify(503, "https://x.tn/", None, LONG) == "error"
