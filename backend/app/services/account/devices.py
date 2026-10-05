"""The browser and the system of a device, read from its user agent (ACC-6).

The sessions list names a device by browser and system, never by address: "Chrome sur Windows".
Both lists are data (first match wins, so the order matters: Edge and Opera also say "Chrome",
every browser says "Safari", an Android phone also says "Linux", an iPad says "Mac OS X"). An
agent nobody recognises gives `None`: the app words it ("appareil inconnu").
"""

import re
from dataclasses import dataclass

BROWSERS: tuple[tuple[str, str], ...] = (
    ("TrustLinkTN", r"TrustLinkTN/"),
    ("Edge", r"Edg(?:e|A|iOS)?/"),
    ("Opera", r"OPR/|Opera"),
    ("Samsung Internet", r"SamsungBrowser/"),
    ("Firefox", r"Firefox/|FxiOS/"),
    ("Chrome", r"Chrome/|CriOS/|Chromium/"),
    ("Safari", r"Safari/"),
)
SYSTEMS: tuple[tuple[str, str], ...] = (
    ("Android", r"Android"),
    ("iOS", r"iPhone|iPad|iPod"),
    ("Windows", r"Windows"),
    ("macOS", r"Macintosh|Mac OS X"),
    ("ChromeOS", r"CrOS"),
    ("Linux", r"Linux|X11"),
)
_BROWSERS = tuple((name, re.compile(rx)) for name, rx in BROWSERS)
_SYSTEMS = tuple((name, re.compile(rx)) for name, rx in SYSTEMS)


@dataclass(frozen=True)
class DeviceInfo:
    platform: str  # web | android | ios | other (what the client said it is)
    browser: str | None
    system: str | None

    def as_payload(self) -> dict[str, str | None]:
        return {"platform": self.platform, "browser": self.browser, "system": self.system}


def _first(rules: tuple[tuple[str, re.Pattern[str]], ...], text: str) -> str | None:
    return next((name for name, rx in rules if rx.search(text)), None)


def describe_device(platform: str | None, user_agent: str | None) -> DeviceInfo:
    """The device as the sessions list and the new-sign-in alert show it."""
    text = user_agent or ""
    return DeviceInfo(platform or "web", _first(_BROWSERS, text), _first(_SYSTEMS, text))
