"""A device is named by browser and system read from its user agent (ACC-6)."""

import pytest

from app.services.account.devices import describe_device

CHROME_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/126.0.0.0 Safari/537.36"
)
EDGE_WINDOWS = CHROME_WINDOWS + " Edg/126.0.2592.81"
OPERA_WINDOWS = CHROME_WINDOWS + " OPR/111.0.0.0"
FIREFOX_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0"
SAFARI_MAC = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) "
    "Version/17.5 Safari/605.1.15"
)
CHROME_ANDROID = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/126.0.0.0 Mobile Safari/537.36"
)
SAMSUNG_ANDROID = (
    "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) "
    "SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36"
)
SAFARI_IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)
CHROME_IPAD = (
    "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
    "CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1"
)
FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0"
CHROME_OS = CHROME_WINDOWS.replace("Windows NT 10.0; Win64; x64", "X11; CrOS x86_64 14541.0.0")


@pytest.mark.parametrize(
    ("agent", "browser", "system"),
    [
        (CHROME_WINDOWS, "Chrome", "Windows"),
        (EDGE_WINDOWS, "Edge", "Windows"),  # Edge also says Chrome and Safari
        (OPERA_WINDOWS, "Opera", "Windows"),
        (FIREFOX_WINDOWS, "Firefox", "Windows"),
        (SAFARI_MAC, "Safari", "macOS"),
        (CHROME_ANDROID, "Chrome", "Android"),  # an Android phone also says Linux
        (SAMSUNG_ANDROID, "Samsung Internet", "Android"),
        (SAFARI_IPHONE, "Safari", "iOS"),
        (CHROME_IPAD, "Chrome", "iOS"),  # an iPad also says Mac OS X
        (FIREFOX_LINUX, "Firefox", "Linux"),
        (CHROME_OS, "Chrome", "ChromeOS"),
        ("TrustLinkTN/1.2 (Android 14)", "TrustLinkTN", "Android"),
    ],
)
def test_browser_and_system_come_from_the_user_agent(agent, browser, system):
    info = describe_device("web", agent)
    assert (info.browser, info.system) == (browser, system)


@pytest.mark.parametrize("agent", [None, "", "curl/8.5.0", "python-httpx/0.27"])
def test_an_unknown_agent_names_nothing_instead_of_guessing(agent):
    info = describe_device("web", agent)
    assert (info.browser, info.system) == (None, None)


def test_the_platform_is_what_the_client_said_and_defaults_to_web():
    assert describe_device("android", CHROME_ANDROID).platform == "android"
    assert describe_device(None, None).platform == "web"


def test_the_payload_holds_the_three_words_and_nothing_else():
    payload = describe_device("web", FIREFOX_WINDOWS).as_payload()
    assert payload == {"platform": "web", "browser": "Firefox", "system": "Windows"}
