import json
import re
from dataclasses import dataclass

_NEXT_DATA = re.compile(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)
_SHOP_ID = re.compile(r"[A-Za-z0-9._-]{1,100}")
_TAYARA_SHOP_HREF = re.compile(
    r'href="(?:https?://(?:www\.)?tayara\.tn)?/shop/([A-Za-z0-9._-]{1,100})/?"'
)
_FB_ID = re.compile(r"[0-9]{5,20}")
_FB_SELLER_KEY = re.compile(r'"marketplace_listing_seller"\s*:\s*')
_FB_SELLER_HREF = re.compile(
    r'href="(?:https?://(?:www\.|m\.|web\.)?facebook\.com)?/marketplace/profile/([0-9]{5,20})/?[^"]*"'
)
_NAME_MAX = 80
_DECODER = json.JSONDecoder()

TAYARA_SHOP_URL = "https://www.tayara.tn/shop/{id}/"
FACEBOOK_ACCOUNT_URL = "https://www.facebook.com/profile.php?id={id}"


@dataclass(frozen=True)
class SellerOnPage:
    state: str
    seller_url: str | None = None
    name: str | None = None


HIDDEN = SellerOnPage("hidden")


def seller_on_page(platform: str, html: str, listing_id: str | None = None) -> SellerOnPage:
    if platform == "tayara":
        return _tayara(html, listing_id)
    if platform == "facebook":
        return _facebook(html)
    return HIDDEN


def _text(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    value = " ".join(value.split())
    return value[:_NAME_MAX] or None


def _dict(value: object) -> dict:
    return value if isinstance(value, dict) else {}


def _tayara(html: str, listing_id: str | None) -> SellerOnPage:
    props: dict = {}
    if match := _NEXT_DATA.search(html):
        try:
            props = _dict(_dict(_dict(json.loads(match.group(1))).get("props")).get("pageProps"))
        except ValueError:
            props = {}
    ad, user = _dict(props.get("adDetails")), _dict(props.get("adUserData"))
    if listing_id and ad.get("id") and str(ad["id"]).lower() != listing_id.lower():
        return HIDDEN
    if user.get("isShop") is False:
        return SellerOnPage("no_shop")
    if user.get("isShop") is True:
        shop_id = _text(user.get("kcid")) or _text(_dict(ad.get("publisher")).get("id"))
        if shop_id and _SHOP_ID.fullmatch(shop_id):
            return SellerOnPage(
                "found", TAYARA_SHOP_URL.format(id=shop_id), _text(user.get("fullname"))
            )
    shops = set(_TAYARA_SHOP_HREF.findall(html))
    if len(shops) == 1:
        return SellerOnPage("found", TAYARA_SHOP_URL.format(id=shops.pop()))
    return HIDDEN


def _facebook(html: str) -> SellerOnPage:
    sellers: dict[str, dict] = {}
    for match in _FB_SELLER_KEY.finditer(html):
        try:
            seller, _ = _DECODER.raw_decode(html, match.end())
        except ValueError:
            continue
        seller_id = str(_dict(seller).get("id") or "")
        if _FB_ID.fullmatch(seller_id):
            sellers.setdefault(seller_id, _dict(seller))
    if len(sellers) > 1:
        return HIDDEN
    if sellers:
        seller_id, seller = next(iter(sellers.items()))
        name = _text(seller.get("name")) if seller.get("__typename") == "Page" else None
        return SellerOnPage("found", FACEBOOK_ACCOUNT_URL.format(id=seller_id), name)
    links = set(_FB_SELLER_HREF.findall(html))
    if len(links) == 1:
        return SellerOnPage("found", FACEBOOK_ACCOUNT_URL.format(id=links.pop()))
    return HIDDEN
