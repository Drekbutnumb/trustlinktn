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
    result: str
    url: str
    final_url: str | None = None
    status: int | None = None
    title: str | None = None
    description: str | None = None
    image_url: str | None = None
    image_urls: list[str] = field(default_factory=list)
    text: str = ""
    html: bytes | None = None
    screenshot: bytes | None = None
    bio_shot: bytes | None = None
    profile: dict | None = None

    @property
    def owner_text(self) -> str:
        bio = self.profile.get("bio") if self.profile else None
        return "\n".join(filter(None, [bio, self.title, self.description]))

    @property
    def content_hash(self) -> str | None:
        return hashlib.sha256(self.html).hexdigest() if self.html else None


MIN_USEFUL_TEXT = 200
_TIKTOK_DATA = re.compile(
    r'<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)</script>', re.S
)
_TIKTOK_MISSING = {10202, 10221, 10222}


def extract_profile_data(html: str) -> tuple[str | None, dict | None]:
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
    if len(text.strip()) < MIN_USEFUL_TEXT and not description:
        return "blocked"
    return "ok"


async def fetch_page(url: str, timeout_ms: int = 20_000) -> PageFetch:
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
    except Exception:
        log.exception("page fetch failed: %s", url)
        return PageFetch("error", url)


OVERLAYS_CSS = (
    '[id*="captcha" i], [class*="captcha" i], [role="dialog"], [aria-modal="true"], '
    '[class*="TUXModal"], [class*="modal-mask" i], [class*="LoginModal"] '
    "{ display: none !important; }"
)
BIO_PARTS = (
    '[data-e2e="user-avatar"]',
    '[data-e2e="user-title"]',
    '[data-e2e="user-subtitle"]',
    '[data-e2e="user-page"] h1',
    '[data-e2e="user-page"] h2',
    '[data-e2e="following-count"]',
    '[data-e2e="followers-count"]',
    '[data-e2e="user-bio"]',
    '[data-e2e="user-link"]',
    "main header",
)
FACEBOOK_PARTS = ('[role="main"] svg image', '[role="main"] h1')
BIO_PAD = 20
BIO_MIN_AREA = 120 * 80


async def _pictures(page) -> tuple[bytes, bytes | None]:
    with contextlib.suppress(PlaywrightError):
        await page.add_style_tag(content=OVERLAYS_CSS)
        await page.evaluate(
            """() => {
              const area = innerWidth * innerHeight;
              const keep = 'main, [role="main"], header, [data-e2e="user-page"]';
              for (const el of document.querySelectorAll("body *")) {
                const st = getComputedStyle(el);
                if (st.position !== "fixed" && st.position !== "sticky") continue;
                if (el.querySelector(keep) || el.closest(keep)) continue;
                const r = el.getBoundingClientRect();
                if (r.width * r.height < area * 0.5) continue;
                el.style.setProperty("display", "none", "important");
              }
            }"""
        )
    shot = await page.screenshot(full_page=False, type="png")
    try:
        box = await page.evaluate(
            """([parts, facebook, pad]) => {
              const host = location.hostname;
              let found;
              if (/(^|\\.)facebook\\.com$/.test(host)) {
                found = facebook.map((sel) => document.querySelector(sel)).filter(Boolean);
              } else if (/(^|\\.)instagram\\.com$/.test(host)) {
                const blocks = [...document.querySelectorAll("main header section")]
                  .filter((b) => b.querySelectorAll("img").length < 2);
                found = [document.querySelector("main header img"), ...blocks].filter(Boolean);
              } else {
                found = parts.flatMap((sel) => [...document.querySelectorAll(sel)]);
              }
              let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
              for (const el of found) {
                const r = el.getBoundingClientRect();
                if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
                x1 = Math.min(x1, r.left); y1 = Math.min(y1, r.top);
                x2 = Math.max(x2, r.right); y2 = Math.max(y2, r.bottom);
              }
              if (!isFinite(x1)) return null;
              const x = Math.max(0, x1 - pad), y = Math.max(0, y1 - pad);
              return { x, y, width: Math.min(innerWidth, x2 + pad) - x,
                       height: Math.min(innerHeight, y2 + pad) - y };
            }""",
            [list(BIO_PARTS), list(FACEBOOK_PARTS), BIO_PAD],
        )
        if not box or box["width"] * box["height"] < BIO_MIN_AREA:
            return shot, None
        return shot, await page.screenshot(clip=box, type="png")
    except PlaywrightError:
        return shot, None


async def _fetch_page(url: str, timeout_ms: int) -> PageFetch:
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        try:
            context = await browser.new_context(
                user_agent=USER_AGENT,
                locale="fr-TN",
                viewport={"width": 1280, "height": 900},
                device_scale_factor=2,
            )
            page = await context.new_page()
            try:
                response = await page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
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
                result = data_result
            shot, bio_shot = await _pictures(page)
            fetch = PageFetch(
                result=result,
                url=url,
                final_url=page.url,
                status=status,
                title=title,
                description=meta["description"],
                image_url=meta["image"] or (profile or {}).get("avatar_url"),
                text=text,
                html=html.encode(),
                screenshot=shot,
                bio_shot=bio_shot,
                profile=profile,
                image_urls=_photo_urls(meta, profile),
            )
            return fetch
        finally:
            await browser.close()
