import pytest

from app.services.identity.normalize import NormalizationError
from app.services.identity.profile_url import ParsedPhoneLink, ParsedProfile, parse_profile_url


def parse(url) -> ParsedProfile:
    result = parse_profile_url(url)
    assert isinstance(result, ParsedProfile)
    return result


@pytest.mark.parametrize(
    "url",
    [
        "https://www.facebook.com/profile.php?id=100012345678",
        "https://m.facebook.com/profile.php?id=100012345678&ref=xyz",
        "facebook.com/people/Some-Shop/100012345678/",
        "https://www.facebook.com/100012345678",
        "https://www.facebook.com/marketplace/profile/100012345678/",
        "https://web.facebook.com/marketplace/profile/100012345678/?ref=share",
        # Pages/profiles without a username: /p/<Name>-<id>/ and legacy forms.
        "https://www.facebook.com/p/Chic-Store-100012345678/",
        "https://www.facebook.com/p/Chic-Store-100012345678/?ref=share",
        "https://www.facebook.com/pages/category/Clothing-Store/Chic-Store-100012345678/",
        "https://www.facebook.com/pages/Chic-Store/100012345678",
        "https://www.facebook.com/Chic-Store-100012345678/",
        "https://www.facebook.com/profile.php?id=١٠٠٠١٢٣٤٥٦٧٨",  # Arabic-Indic digits
    ],
)
def test_facebook_internal_id(url):
    p = parse(url)
    assert (p.platform, p.internal_id, p.handle) == ("facebook", "100012345678", None)
    assert p.key == "facebook:id:100012345678"


def test_facebook_p_links_of_different_stores_never_share_a_key():
    a = parse("https://www.facebook.com/p/Shop-A-100083012345678/")
    b = parse("https://www.facebook.com/p/Shop-B-100099999999999/")
    assert a.key != b.key
    assert "handle" not in a.key and "handle" not in b.key


@pytest.mark.parametrize(
    "url",
    [
        "https://www.facebook.com/MyShop.TN",
        "https://web.facebook.com/myshop.tn/?ref=page",
        "http://m.facebook.com/MYSHOP.TN/",
        "fb.com/myshop.tn",
        # Facebook ignores dots in usernames: same page.
        "https://www.facebook.com/myshoptn",
        "https://www.facebook.com/my.shop.tn",
        "https://www.facebook.com/pg/myshop.tn/posts/",
    ],
)
def test_facebook_handle_case_and_dots_insensitive(url):
    assert parse(url).key == "facebook:handle:myshoptn"


def test_facebook_handle_keeps_dots_for_display():
    p = parse("https://www.facebook.com/MyShop.TN")
    assert p.display == "facebook: @myshop.tn"
    assert p.url == "https://www.facebook.com/myshop.tn"


def test_instagram_keeps_dots_in_key():
    assert parse("instagram.com/my.shop").key != parse("instagram.com/myshop").key


@pytest.mark.parametrize(
    "url",
    [
        "https://www.facebook.com/groups/123456",
        "https://www.facebook.com/marketplace/",
        "https://www.facebook.com/marketplace/category/vehicles",
        "https://www.facebook.com/",
        "https://www.facebook.com/p/No-Id-Here/",
        "https://www.facebook.com/pages/create",
        "https://www.facebook.com/stories/100012345678",
        "https://www.facebook.com/messages/t/123",
        "https://www.facebook.com/home.php",
        "https://www.facebook.com/l.php?u=https%3A%2F%2Fexample.com",
        "https://www.facebook.com/sharer.php?u=x",
        "https://www.facebook.com/me",
        "https://www.facebook.com/friends",
        "https://www.facebook.com/gaming/abc",
        "https://www.facebook.com/notifications",
        "https://www.facebook.com/abc",  # shorter than Facebook's 5-character minimum
        "https://www.facebook.com/share/",
        "https://www.instagram.com/p/Cxyz123/",
        "https://www.instagram.com/reel/abc/",
        "https://www.instagram.com/about/",
        "https://www.instagram.com/_u/",
        "https://www.tiktok.com/foryou",
        "https://vm.tiktok.com/",
        "https://www.tayara.tn/",
        "tayara.tn",
        "https://www.tayara.tn/ads/c/Immobilier",
        "https://www.tayara.tn/item/no-id-here/",
        "https://example.com/shop",
        "[abc",  # urlsplit raises ValueError on this
        "http://[::1",
    ],
)
def test_non_profile_links_rejected(url):
    with pytest.raises(NormalizationError):
        parse_profile_url(url)


def test_instagram_app_deep_link():
    assert parse("https://www.instagram.com/_u/My_Shop.tn").key == "instagram:handle:my_shop.tn"


@pytest.mark.parametrize(
    "url",
    [
        "https://www.tayara.tn/item/123/some-listing/",
        "https://www.tayara.tn/item/123",
        "tayara.tn/item/123/Some-Listing",
    ],
)
def test_tayara_listing_keyed_by_id(url):
    p = parse(url)
    assert p.key == "tayara:listing:123"
    assert p.needs_resolution and p.internal_id is None


def test_tayara_long_listing_url_has_short_display():
    p = parse(
        "https://www.tayara.tn/item/appartements/tunis/la-marsa/"
        "appartement-s2-haut-standing-proche-plage/66A1B2C3D4E5F60718293A4B/"
    )
    assert p.key == "tayara:listing:66a1b2c3d4e5f60718293a4b"
    assert len(p.display) < 64


def test_tayara_shop_is_a_handle():
    p = parse("https://www.tayara.tn/shop/MegaStore")
    assert (p.key, p.needs_resolution) == ("tayara:handle:megastore", False)


@pytest.mark.parametrize(
    "variants",
    [
        ["https://vm.tiktok.com/ZMabc/", "vm.tiktok.com/ZMabc", "https://vm.tiktok.com/ZMabc/?k=1"],
        [
            "https://www.facebook.com/share/1AbCdEf/",
            "https://web.facebook.com/share/1AbCdEf",
            "m.facebook.com/share/1AbCdEf/?mibextid=x",
        ],
    ],
)
def test_short_link_variants_share_one_key(variants):
    assert len({parse(u).key for u in variants}) == 1


def test_tiktok_t_short_link_needs_resolution():
    p = parse("https://www.tiktok.com/t/ZTRabc123/")
    assert p.needs_resolution and p.platform == "tiktok"


def test_instagram_handle():
    p = parse("https://www.instagram.com/My_Shop.tn/?igsh=abc")
    assert (p.platform, p.handle, p.key) == (
        "instagram",
        "my_shop.tn",
        "instagram:handle:my_shop.tn",
    )


def test_tiktok_handle_from_video_link():
    p = parse("https://www.tiktok.com/@shop.tn/video/7300000000000000000")
    assert (p.platform, p.handle) == ("tiktok", "shop.tn")


@pytest.mark.parametrize(
    "url",
    [
        "https://www.facebook.com/share/1AbCdEf/",
        "https://fb.me/abc",
        "https://vm.tiktok.com/ZMabc/",
        "https://www.tayara.tn/item/123/some-listing/",
        "https://www.facebook.com/marketplace/item/987654321/?ref=search",
    ],
)
def test_links_needing_resolution(url):
    p = parse(url)
    assert p.needs_resolution
    assert p.internal_id is None and p.handle is None


@pytest.mark.parametrize(
    "url",
    [
        "https://wa.me/21622123456",
        "wa.me/+21622123456",
        "https://api.whatsapp.com/send?phone=21622123456&text=hi",
    ],
)
def test_whatsapp_links_are_phones(url):
    result = parse_profile_url(url)
    assert result == ParsedPhoneLink("+21622123456")
