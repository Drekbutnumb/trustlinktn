"""Pasted store/profile link -> platform + stable key.

Prefer the platform's internal numeric id (handles change); fall back to the handle.
Links we can't resolve offline (share links, short links, Tayara) are kept with
needs_resolution=True for browser automation (build step 8).
"""

import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

from app.services.identity.normalize import NormalizationError, normalize_phone

_HANDLE = re.compile(r"^[A-Za-z0-9._-]{1,100}$")

_FB_HOSTS = {
    "facebook.com",
    "m.facebook.com",
    "web.facebook.com",
    "mbasic.facebook.com",
    "fb.com",
    "business.facebook.com",
}
_IG_HOSTS = {"instagram.com"}
_TT_HOSTS = {"tiktok.com", "m.tiktok.com"}
_TT_SHORT = {"vm.tiktok.com", "vt.tiktok.com"}
_TAYARA_HOSTS = {"tayara.tn"}
_WA_HOSTS = {"wa.me", "api.whatsapp.com", "whatsapp.com"}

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
}
_IG_NON_PROFILE = {"p", "reel", "reels", "tv", "explore", "accounts", "direct", "stories"}


@dataclass(frozen=True)
class ParsedProfile:
    platform: str
    url: str
    internal_id: str | None = None
    handle: str | None = None
    needs_resolution: bool = False

    @property
    def key(self) -> str:
        """Canonical identifier value."""
        if self.internal_id:
            return f"{self.platform}:id:{self.internal_id}"
        if self.handle:
            return f"{self.platform}:handle:{self.handle}"
        return f"{self.platform}:url:{self.url}"

    @property
    def display(self) -> str:
        return f"{self.platform}: {'@' + self.handle if self.handle else self.url}"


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
    parts = urlsplit(text)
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
        if not segments or segments[0].lower() in _IG_NON_PROFILE:
            raise NormalizationError("not an Instagram profile link")
        handle = _handle(segments[0])
        return ParsedProfile("instagram", f"https://www.instagram.com/{handle}/", handle=handle)
    if host in _TT_HOSTS:
        if not segments or not segments[0].startswith("@"):
            raise NormalizationError("not a TikTok profile link")
        handle = _handle(segments[0][1:])
        return ParsedProfile("tiktok", f"https://www.tiktok.com/@{handle}", handle=handle)
    if host in _TT_SHORT:
        return ParsedProfile("tiktok", f"https://{host}{parts.path}", needs_resolution=True)
    if host in _TAYARA_HOSTS:
        return ParsedProfile("tayara", f"https://www.tayara.tn{parts.path}", needs_resolution=True)
    raise NormalizationError("unsupported platform link")


def _parse_facebook(host: str, segments: list[str], query: dict) -> ParsedProfile:
    if host == "fb.me" or (segments and segments[0].lower() == "share"):
        path = "/".join(segments)
        return ParsedProfile("facebook", f"https://{host}/{path}", needs_resolution=True)
    if not segments:
        raise NormalizationError("not a Facebook profile link")
    first = segments[0].lower()
    if first == "profile.php":
        fb_id = query.get("id", [""])[0]
        if not fb_id.isdigit():
            raise NormalizationError("Facebook link without a profile id")
        return _fb_id(fb_id)
    # /people/<Name>/<id>/ and legacy /pages/<Name>/<id>
    if first in {"people", "pages"} and len(segments) >= 3 and segments[2].isdigit():
        return _fb_id(segments[2])
    if first == "marketplace" and len(segments) >= 3:
        # Marketplace seller: /marketplace/profile/<user id>/ -> the seller's account id.
        if segments[1] == "profile" and segments[2].isdigit():
            return _fb_id(segments[2])
        # Listing: /marketplace/item/<id>/ -> seller found later by browser automation.
        if segments[1] == "item" and segments[2].isdigit():
            return ParsedProfile(
                "facebook",
                f"https://www.facebook.com/marketplace/item/{segments[2]}/",
                needs_resolution=True,
            )
    if first in _FB_NON_PROFILE:
        raise NormalizationError("not a Facebook profile link")
    if first.isdigit():
        return _fb_id(first)
    handle = _handle(segments[0])
    return ParsedProfile("facebook", f"https://www.facebook.com/{handle}", handle=handle)


def _fb_id(fb_id: str) -> ParsedProfile:
    return ParsedProfile(
        "facebook", f"https://www.facebook.com/profile.php?id={fb_id}", internal_id=fb_id
    )
