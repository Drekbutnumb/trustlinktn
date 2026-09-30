// Screenshots of the running landing page (http://127.0.0.1:3000) with Playwright's Chromium.
// Usage (dev server on 3000 + backend on 8000 running): node scripts/screenshots.mjs ../docs/design/screenshots
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const base = "http://127.0.0.1:3000";
const out = process.argv[2];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();

async function shot(
  name,
  {
    viewport,
    theme = "dark",
    path = "/",
    scheme = "dark",
    before,
    fullPage = true,
    mobile = false,
  },
) {
  const context = await browser.newContext({
    viewport,
    colorScheme: scheme,
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: "fr-FR",
  });
  await context.addInitScript((t) => {
    try {
      localStorage.setItem("tl-theme", t);
    } catch {}
  }, theme);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(base + path, { waitUntil: "networkidle" });
  // Next's dev-mode indicator is not part of the page.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  // Walk down the page so the in-view reveals (journey cards, role cards) have played.
  await page.evaluate(async () => {
    const step = Math.max(200, window.innerHeight / 2);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1500);
  if (before) await before(page);
  const file = join(out, `${name}.png`);
  await page.screenshot({ path: file, fullPage });
  const html = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  console.log(`${name}: ${file} (data-theme=${html}) errors=${JSON.stringify(errors)}`);
  await context.close();
}

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

async function scanFor(page, text, wait = 4500) {
  const input = page.getByLabel("Lien de boutique ou numéro");
  await input.fill(text);
  await input.press("Enter");
  await page.waitForTimeout(wait);
  await page.mouse.move(5, 5);
}

await shot("landing-desktop-dark", { viewport: desktop });
await shot("landing-desktop-dark-report", {
  viewport: desktop,
  fullPage: false,
  before: (page) => scanFor(page, "tiktok.com/@bestdeals.tn.demo"),
});
await shot("landing-desktop-dark-empty", {
  viewport: desktop,
  fullPage: false,
  before: (page) => scanFor(page, "instagram.com/nouvelle.boutique.demo"),
});
await shot("landing-desktop-light", { viewport: desktop, theme: "light", scheme: "light" });
await shot("landing-desktop-light-report", {
  viewport: desktop,
  theme: "light",
  scheme: "light",
  fullPage: false,
  before: (page) => scanFor(page, "tiktok.com/@bestdeals.tn.demo"),
});
await shot("landing-phone-dark", { viewport: phone, mobile: true });
await shot("landing-phone-dark-report", {
  viewport: phone,
  mobile: true,
  fullPage: false,
  before: async (page) => {
    await scanFor(page, "tiktok.com/@bestdeals.tn.demo");
    await page.getByRole("complementary").scrollIntoViewIfNeeded();
  },
});
await shot("landing-desktop-ar", { viewport: desktop, path: "/ar" });
await shot("landing-desktop-en", { viewport: desktop, path: "/en", fullPage: false });

await browser.close();
