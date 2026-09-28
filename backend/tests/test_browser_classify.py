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


def _tiktok_page(detail: dict) -> str:
    import json

    data = {"__DEFAULT_SCOPE__": {"webapp.user-detail": detail}}
    return (
        '<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
        f"{json.dumps(data)}</script><body>Loading…</body></html>"
    )


def test_tiktok_profile_data_read_from_page():
    from app.services.browser import extract_profile_data

    html = _tiktok_page(
        {
            "statusCode": 0,
            "userInfo": {
                "user": {
                    "id": "7301",
                    "uniqueId": "Chic.Store",
                    "nickname": "Chic",
                    "signature": "Livraison 58 wilayas | TL-7F3K9Q",
                }
            },
        }
    )
    result, profile = extract_profile_data(html)
    assert result == "ok"
    assert profile["internal_id"] == "7301" and profile["handle"] == "chic.store"
    assert "TL-7F3K9Q" in profile["bio"]


def test_tiktok_missing_account_and_other_pages():
    from app.services.browser import extract_profile_data

    assert extract_profile_data(_tiktok_page({"statusCode": 10221})) == ("not_found", None)
    assert extract_profile_data("<html><body>plain page</body></html>") == (None, None)
    broken = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{not json</script>'
    assert extract_profile_data(broken) == (None, None)
