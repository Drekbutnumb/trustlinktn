"""Pasted store/profile link -> platform + stable key.

Prefer the platform's internal numeric id (handles change); fall back to the handle.
Links we can't resolve offline (share links, short links, marketplace listings) are
kept with needs_resolution=True: a store snapshot follows a share link (services/store_check),
and Vérifier reads a listing's public view for its seller (services/listing_seller).

Every variant of the same page must give the same key, and two different pages must
never share one: reserved paths (/p/, /pages/, /pg/, /stories/...) are parsed or
rejected, never taken as a handle.
"""

import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

from app.services.identity.normalize import _DIGITS, NormalizationError, normalize_phone

_HANDLE = re.compile(r"^[A-Za-z0-9._-]{1,100}$")
_FB_ID = re.compile(r"[0-9]{5,20}")
# "Name-100083012345678": pages/profiles without a username.
_FB_NAME_ID = re.compile(r"(?:^|-)([0-9]{5,20})$")
_FB_MIN_USERNAME = 5  # Facebook usernames: at least 5 characters, dots ignored
# Tayara listing id: 24-hex (current) or numeric (older links).
_TAYARA_ID = re.compile(r"[0-9a-f]{24}|[0-9]{3,20}")

_FB_HOSTS = {
    "facebook.com",
    "m.facebook.com",
    "web.facebook.com",
    "mbasic.facebook.com",
    "fb.com",
    "business.facebook.com",
}
_IG_HOSTS = {"instagram.com", "m.instagram.com"}
_TT_HOSTS = {"tiktok.com", "m.tiktok.com"}
_TT_SHORT = {"vm.tiktok.com", "vt.tiktok.com"}
_TAYARA_HOSTS = {"tayara.tn"}
_WA_HOSTS = {"wa.me", "api.whatsapp.com", "whatsapp.com"}
# Stores born on TrustLinkTN: https://trustlink.tn/stores/<slug> (platform "trustlinktn").
_TRUSTLINK_HOSTS = {"trustlink.tn"}
NATIVE_STORE_URL = "https://trustlink.tn/stores/{slug}"
# Where a public page of a platform may be read (services/listing_seller follows a listing's or
# a share link's redirects only within these hosts; "www." is stripped first).
PLATFORM_HOSTS: dict[str, frozenset[str]] = {
    "facebook": frozenset(_FB_HOSTS | {"fb.me"}),
    "tayara": frozenset(_TAYARA_HOSTS),
}

# First path segments that are not profiles.
_FB_NON_PROFILE = {
    "groups",
    "events",
    "watch",
    "reel",
    "reels",
    "photo",
    "photo.php",
    "story.php",
    "permalink.php",
    "marketplace",
    "hashtag",
    "search",
    "login",
    "help",
    "posts",
    # Facebook's own sections (never a store).
    "p",
    "pg",
    "pages",
    "people",
    "stories",
    "media",
    "messages",
    "friends",
    "gaming",
    "games",
    "business",
    "notifications",
    "sharer",
    "dialog",
    "videos",
    "live",
    "bookmarks",
    "saved",
    "settings",
    "privacy",
    "policies",
    "terms",
    "legal",
    "ads",
    "about",
    "careers",
    "memories",
    "fundraisers",
    "jobs",
    "offers",
    "places",
    "latest",
    "feeds",
    "checkpoint",
    "recover",
    "signup",
    "reg",
    "directory",
    "lite",
    "mobile",
    "apps",
    "developers",
    "security",
    "plugins",
}
_IG_NON_PROFILE = {
    "p",
    "reel",
    "reels",
    "tv",
    "explore",
    "accounts",
    "direct",
    "stories",
    "about",
    "legal",
    "developer",
    "web",
    "challenge",
}
# Platforms whose usernames ignore dots (john.smith55 == johnsmith55).
_DOTLESS_HANDLES = {"facebook"}


@dataclass(frozen=True)
class ParsedProfile:
    platform: str
    url: str
    internal_id: str | None = None
    handle: str | None = None
    needs_resolution: bool = False
    # Marketplace listing (Tayara): keys the listing itself, the seller is found later.
    listing_id: str | None = None

    @property
    def key(self) -> str:
        """Canonical identifier value."""
        if self.internal_id:
            return f"{self.platform}:id:{self.internal_id}"
        if self.listing_id:
            return f"{self.platform}:listing:{self.listing_id}"
        if self.handle:
            handle = self.handle
            if self.platform in _DOTLESS_HANDLES:
                handle = handle.replace(".", "")
            return f"{self.platform}:handle:{handle}"
        return f"{self.platform}:url:{self.url}"

    @property
    def display(self) -> str:
        if self.handle:
            return f"{self.platform}: @{self.handle}"
        if self.listing_id:
            return f"{self.platform}: listing {self.listing_id}"
        return f"{self.platform}: {self.url}"


@dataclass(frozen=True)
class ParsedPhoneLink:
    """WhatsApp links carry a phone number, not a profile."""

    phone: str


def _host(netloc: str) -> str:
    host = netloc.lower().split(":")[0]
    return host[4:] if host.startswith("www.") else host


def _handle(raw: str) -> str:
    if not _HANDLE.fullmatch(raw):
        raise NormalizationError("invalid handle in link")
    return raw.casefold()


def parse_profile_url(raw: str) -> ParsedProfile | ParsedPhoneLink:
    text = raw.strip()
    if not re.match(r"^https?://", text, re.I):
        text = "https://" + text
    try:
        parts = urlsplit(text)
    except ValueError as exc:  # e.g. "[abc": invalid IPv6 host
        raise NormalizationError("not a valid link") from exc
    host = _host(parts.netloc)
    segments = [s for s in parts.path.split("/") if s]
    query = parse_qs(parts.query)

    if host in _WA_HOSTS:
        number = segments[0] if host == "wa.me" and segments else query.get("phone", [""])[0]
        if not number:
            raise NormalizationError("WhatsApp link without a number")
        # wa.me numbers are international without "+".
        return ParsedPhoneLink(normalize_phone("+" + number.lstrip("+")))

    if host in _FB_HOSTS or host == "fb.me":
        return _parse_facebook(host, segments, query)
    if host in _IG_HOSTS:
        if segments and segments[0].lower() in {"_u", "_n"}:  # app deep links
            segments = segments[1:]
        if not segments or segments[0].lower() in _IG_NON_PROFILE:
            raise NormalizationError("not an Instagram profile link")
        handle = _handle(segments[0])
        return ParsedProfile("instagram", f"https://www.instagram.com/{handle}/", handle=handle)
    if host in _TT_HOSTS:
        if len(segments) >= 2 and segments[0].lower() == "t":  # tiktok.com/t/<code>/
            return _short_link("tiktok", f"https://www.tiktok.com/t/{segments[1]}/")
        if not segments or not segments[0].startswith("@"):
            raise NormalizationError("not a TikTok profile link")
        handle = _handle(segments[0][1:])
        return ParsedProfile("tiktok", f"https://www.tiktok.com/@{handle}", handle=handle)
    if host in _TT_SHORT:
        if not segments:
            raise NormalizationError("not a TikTok profile link")
        return _short_link("tiktok", f"https://{host}/{segments[0]}/")
    if host in _TAYARA_HOSTS:
        return _parse_tayara(parts.path, segments)
    if host in _TRUSTLINK_HOSTS:
        if len(segments) < 2 or segments[0].lower() != "stores":
            raise NormalizationError("not a TrustLinkTN store link")
        handle = _handle(segments[1])
        return ParsedProfile("trustlinktn", NATIVE_STORE_URL.format(slug=handle), handle=handle)
    raise NormalizationError("unsupported platform link")


def _short_link(platform: str, url: str) -> ParsedProfile:
    """Share/short links: one canonical form (no trailing-slash or host variants)."""
    return ParsedProfile(platform, url, needs_resolution=True)


def _parse_tayara(path: str, segments: list[str]) -> ParsedProfile:
    first = segments[0].lower() if segments else ""
    if first == "item":
        # /item/<id>/<slug>/ or /item/<category>/<city>/.../<slug>/<id>/: key on the id only.
        for segment in reversed(segments[1:]):
            listing_id = segment.lower()
            if _TAYARA_ID.fullmatch(listing_id):
                return ParsedProfile(
                    "tayara",
                    f"https://www.tayara.tn{path}",
                    listing_id=listing_id,
                    needs_resolution=True,
                )
        raise NormalizationError("Tayara link without a listing id")
    if first == "shop" and len(segments) >= 2:
        handle = _handle(segments[1])
        return ParsedProfile("tayara", f"https://www.tayara.tn/shop/{handle}", handle=handle)
    raise NormalizationError("not a Tayara listing or shop link")


def _ascii_id(raw: str) -> str | None:
    """Numeric account id (Arabic-Indic digits accepted), or None."""
    value = raw.translate(_DIGITS)
    return value if _FB_ID.fullmatch(value) else None


def _parse_facebook(host: str, segments: list[str], query: dict) -> ParsedProfile:
    if host == "fb.me":
        if not segments:
            raise NormalizationError("not a Facebook profile link")
        return _short_link("facebook", f"https://fb.me/{'/'.join(segments)}")
    if segments and segments[0].lower() == "share":
        if len(segments) < 2:
            raise NormalizationError("not a Facebook profile link")
        return _short_link("facebook", f"https://www.facebook.com/{'/'.join(segments)}/")
    if not segments:
        raise NormalizationError("not a Facebook profile link")
    first = segments[0].lower()
    if first == "profile.php":
        fb_id = _ascii_id(query.get("id", [""])[0])
        if fb_id is None:
            raise NormalizationError("Facebook link without a profile id")
        return _fb_id(fb_id)
    # /p/<Name>-<id>/, /people/<Name>/<id>/, /pages/<Name>/<id>,
    # /pages/category/<cat>/<Name>-<id>/: the id is the last "…-<digits>" segment.
    if first in {"p", "people", "pages"}:
        for segment in reversed(segments[1:]):
            match = _FB_NAME_ID.search(segment.translate(_DIGITS))
            if match:
                return _fb_id(match.group(1))
        raise NormalizationError("Facebook link without a profile id")
    if first == "marketplace" and len(segments) >= 3:
        # Marketplace seller: /marketplace/profile/<user id>/ -> the seller's account id.
        if segments[1] == "profile" and (seller := _ascii_id(segments[2])):
            return _fb_id(seller)
        # Listing: /marketplace/item/<id>/ -> seller found later by browser automation.
        if segments[1] == "item" and (item := _ascii_id(segments[2])):
            return _short_link("facebook", f"https://www.facebook.com/marketplace/item/{item}/")
    if first == "pg" and len(segments) >= 2:  # legacy /pg/<username>/posts/
        return _fb_named(segments[1])
    return _fb_named(segments[0])


def _fb_named(segment: str) -> ParsedProfile:
    """One path segment that should name a page or profile: id, Name-<id> or username."""
    lowered = segment.lower()
    if lowered in _FB_NON_PROFILE or lowered.endswith(".php"):
        raise NormalizationError("not a Facebook profile link")
    if fb_id := _ascii_id(segment):
        return _fb_id(fb_id)
    if "-" in segment and (match := _FB_NAME_ID.search(segment.translate(_DIGITS))):
        return _fb_id(match.group(1))  # legacy page URL without username
    handle = _handle(segment)
    if len(handle.replace(".", "")) < _FB_MIN_USERNAME:
        raise NormalizationError("not a Facebook profile link")
    return ParsedProfile("facebook", f"https://www.facebook.com/{handle}", handle=handle)


def _fb_id(fb_id: str) -> ParsedProfile:
    return ParsedProfile(
        "facebook", f"https://www.facebook.com/profile.php?id={fb_id}", internal_id=fb_id
    )
