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
    ],
)
def test_facebook_internal_id(url):
    p = parse(url)
    assert (p.platform, p.internal_id, p.handle) == ("facebook", "100012345678", None)
    assert p.key == "facebook:id:100012345678"


@pytest.mark.parametrize(
    "url",
    [
        "https://www.facebook.com/MyShop.TN",
        "https://web.facebook.com/myshop.tn/?ref=page",
        "http://m.facebook.com/MYSHOP.TN/",
        "fb.com/myshop.tn",
    ],
)
def test_facebook_handle_case_insensitive(url):
    assert parse(url).key == "facebook:handle:myshop.tn"


@pytest.mark.parametrize(
    "url",
    [
        "https://www.facebook.com/groups/123456",
        "https://www.facebook.com/marketplace/",
        "https://www.facebook.com/marketplace/category/vehicles",
        "https://www.facebook.com/",
        "https://www.instagram.com/p/Cxyz123/",
        "https://www.instagram.com/reel/abc/",
        "https://www.tiktok.com/foryou",
        "https://example.com/shop",
    ],
)
def test_non_profile_links_rejected(url):
    with pytest.raises(NormalizationError):
        parse_profile_url(url)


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
