"""Browser automation: open a public page like a normal visitor and read it.

Used for: ownership bio-code checks, store snapshots, resolving share links.
Rules: public pages only, no login, no bypassing blocks or CAPTCHAs. When a
platform shows a login wall or a challenge, we report "blocked" and the user falls
back to a screenshot reviewed by a moderator.
"""

import asyncio
import contextlib
import hashlib
import json
import logging
import re
import sys
from dataclasses import dataclass, field
from urllib.parse import urlsplit

from playwright.async_api import Error as PlaywrightError
from playwright.async_api import async_playwright

log = logging.getLogger(__name__)

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)
MAX_TEXT = 20_000
_LOGIN_PATH = re.compile(r"/(login|accounts/login|checkpoint|challenge|signin)", re.I)
_BLOCK_WORDS = re.compile(
    r"captcha|verify you are human|unusual traffic|log in to continue|"
    r"connectez-vous pour continuer|se connecter pour voir",
    re.I,
)


@dataclass
class PageFetch:
    result: str  # ok | blocked | not_found | error
    url: str
    final_url: str | None = None
    status: int | None = None
    title: str | None = None
    description: str | None = None  # og:description / meta description (often the bio)
    image_url: str | None = None  # og:image (often the profile picture)
    # Photos on the page worth indexing (product photos, profile picture).
    image_urls: list[str] = field(default_factory=list)
    text: str = ""
    html: bytes | None = None
    screenshot: bytes | None = None
    # Structured public profile data the page ships in its source (TikTok):
    # internal_id, handle, name, bio, avatar_url.
    profile: dict | None = None

    @property
    def searchable_text(self) -> str:
        """Everything a code could appear in."""
        bio = self.profile.get("bio") if self.profile else None
        return "\n".join(filter(None, [bio, self.title, self.description, self.text]))

    @property
    def content_hash(self) -> str | None:
        return hashlib.sha256(self.html).hexdigest() if self.html else None


MIN_USEFUL_TEXT = 200
_TIKTOK_DATA = re.compile(
    r'<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)</script>', re.S
)
# TikTok user-detail status codes meaning "no such account".
_TIKTOK_MISSING = {10202, 10221, 10222}


def extract_profile_data(html: str) -> tuple[str | None, dict | None]:
    """Public profile data embedded in the page (TikTok). Returns (result, profile).

    result: "ok" when a profile was found, "not_found" when the page says the
    account doesn't exist, None when the page carries no such data.
    """
    match = _TIKTOK_DATA.search(html)
    if not match:
        return None, None
    try:
        detail = json.loads(match.group(1))["__DEFAULT_SCOPE__"]["webapp.user-detail"]
    except (ValueError, KeyError, TypeError):
        return None, None
    if detail.get("statusCode") in _TIKTOK_MISSING:
        return "not_found", None
    user = (detail.get("userInfo") or {}).get("user") or {}
    if not user.get("id"):
        return None, None
    return "ok", {
        "internal_id": str(user["id"]),
        "handle": (user.get("uniqueId") or "").casefold() or None,
        "name": user.get("nickname"),
        "bio": user.get("signature") or "",
        "avatar_url": user.get("avatarLarger") or user.get("avatarMedium"),
    }


def _photo_urls(meta: dict, profile: dict | None, limit: int = 30) -> list[str]:
    urls = [meta.get("image"), (profile or {}).get("avatar_url"), *(meta.get("photos") or [])]
    seen, out = set(), []
    for url in urls:
        if url and url.startswith("http") and url not in seen:
            seen.add(url)
            out.append(url)
    return out[:limit]


def classify(
    status: int | None,
    final_url: str,
    title: str | None,
    text: str,
    description: str | None = None,
) -> str:
    if status == 404:
        return "not_found"
    if _LOGIN_PATH.search(urlsplit(final_url).path) or _BLOCK_WORDS.search(
        f"{title or ''}\n{text[:3000]}"
    ):
        return "blocked"
    if status is not None and status >= 400:
        return "error" if status >= 500 else "blocked"
    # App shell that didn't render for a logged-out visitor (seen on TikTok).
    if len(text.strip()) < MIN_USEFUL_TEXT and not description:
        return "blocked"
    return "ok"


async def fetch_page(url: str, timeout_ms: int = 20_000) -> PageFetch:
    """Open the page; never raises (any failure is reported as result "error").

    Chromium is started as a subprocess. On Windows, `fastapi dev` (reload) runs
    the API on a SelectorEventLoop, which can't start subprocesses: the fetch then
    runs on its own Proactor loop in a worker thread.
    """
    try:
        if sys.platform == "win32" and not isinstance(
            asyncio.get_running_loop(),
            asyncio.ProactorEventLoop,  # type: ignore[attr-defined]
        ):
            return await asyncio.to_thread(
                asyncio.run,
                _fetch_page(url, timeout_ms),
                loop_factory=asyncio.ProactorEventLoop,  # type: ignore[attr-defined]
            )
        return await _fetch_page(url, timeout_ms)
    except Exception:  # browser missing, page navigated mid-read, timeouts...
        log.exception("page fetch failed: %s", url)
        return PageFetch("error", url)


async def _fetch_page(url: str, timeout_ms: int) -> PageFetch:
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        try:
            context = await browser.new_context(
                user_agent=USER_AGENT, locale="fr-TN", viewport={"width": 1280, "height": 900}
            )
            page = await context.new_page()
            try:
                response = await page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
                # Busy pages never go idle; what's loaded after 5 s is enough.
                with contextlib.suppress(PlaywrightError):
                    await page.wait_for_load_state("networkidle", timeout=5_000)
            except PlaywrightError:
                return PageFetch("error", url)

            meta = await page.evaluate(
                """() => {
                  const m = (sel) => document.querySelector(sel)?.getAttribute('content') || null;
                  return {
                    description: m('meta[property="og:description"]')
                      || m('meta[name="description"]'),
                    image: m('meta[property="og:image"]'),
                    ogTitle: m('meta[property="og:title"]'),
                    // Big enough to be a product photo, not an icon; largest first.
                    photos: [...document.images]
                      .filter(i => i.naturalWidth >= 200 && i.naturalHeight >= 200
                                   && /^https?:/.test(i.currentSrc || i.src))
                      .sort((a, b) => b.naturalWidth * b.naturalHeight
                                      - a.naturalWidth * a.naturalHeight)
                      .map(i => i.currentSrc || i.src),
                  };
                }"""
            )
            title = meta["ogTitle"] or await page.title()
            text = (
                (await page.inner_text("body"))[:MAX_TEXT]
                if await page.query_selector("body")
                else ""
            )
            status = response.status if response else None
            html = await page.content()
            data_result, profile = extract_profile_data(html)
            result = classify(status, page.url, title, text, meta["description"])
            if data_result and status != 404:
                # The page's own profile data is authoritative, even when the
                # visible page didn't render for a logged-out visitor.
                result = data_result
            fetch = PageFetch(
                result=result,
                url=url,
                final_url=page.url,
                status=status,
                title=title,
                description=meta["description"],
                image_url=meta["image"],
                text=text,
                html=html.encode(),
                screenshot=await page.screenshot(full_page=False, type="png"),
                profile=profile,
                image_urls=_photo_urls(meta, profile),
            )
            return fetch
        finally:
            await browser.close()
