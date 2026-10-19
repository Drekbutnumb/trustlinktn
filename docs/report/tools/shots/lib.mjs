import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../../../frontend/package.json"));
export const { chromium } = require("@playwright/test");

export const WEB = process.env.WEB_ORIGIN ?? "http://127.0.0.1:3100";
export const APP = process.env.APP_ORIGIN ?? "http://localhost:8081";
export const API = process.env.API_ORIGIN ?? "http://127.0.0.1:8001";
export const OUT = join(here, "../../figures/screens");
mkdirSync(OUT, { recursive: true });

export function outFile(name, { theme = "light", device = "web" } = {}) {
  const parts = [name];
  if (device === "app") parts.push("app");
  if (theme === "dark") parts.push("dark");
  return join(OUT, `${parts.join("-")}.png`);
}

async function loginAs(request, key, client) {
  const res = await request.post(`${API}/api/v1/dev/login-as`, {
    data: { key },
    headers: { "X-Client-Type": client },
  });
  if (res.status() !== 200) throw new Error(`login-as ${key}: ${res.status()} ${await res.text()}`);
  return res.json();
}

export async function webPage(browser, { theme = "light", persona = null, width = 1440, height = 900 } = {}) {
  const context = await browser.newContext({
    baseURL: WEB,
    viewport: { width, height },
    deviceScaleFactor: 2,
    locale: "fr-FR",
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  await context.addInitScript((t) => {
    try {
      window.localStorage.setItem("tl-theme", t);
    } catch {}
  }, theme);
  await context.route("**/*", (route) => {
    const h = route.request().headers();
    if (h["next-router-prefetch"] === "1") return route.abort();
    return route.continue();
  });
  if (persona) {
    const session = await loginAs(context.request, persona, "web");
    await context.request.put(`${API}/api/v1/me/guide`, {
      data: { action: "dismiss" },
      headers: { Authorization: `Bearer ${session.access_token}`, "X-Client-Type": "web" },
    });
    await context.addInitScript(() => {
      if (window.sessionStorage.getItem("shots-session") === "1") return;
      window.sessionStorage.setItem("shots-session", "1");
      window.localStorage.setItem("tl_session_hint", "1");
    });
  }
  const page = await context.newPage();
  return { context, page };
}

export async function appPage(browser, { theme = "light", persona = null, locale = "fr" } = {}) {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: locale === "ar" ? "ar-TN" : "fr-FR",
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  await context.addInitScript(
    ([t, l]) => {
      try {
        window.localStorage.setItem("tl_theme", t);
        window.localStorage.setItem("tl_locale", l);
      } catch {}
    },
    [theme, locale],
  );
  if (persona) {
    const session = await loginAs(context.request, persona, "app");
    await context.request.put(`${API}/api/v1/me/guide`, {
      data: { action: "dismiss" },
      headers: { Authorization: `Bearer ${session.access_token}`, "X-Client-Type": "app" },
    });
    await context.addInitScript((token) => {
      if (window.sessionStorage.getItem("shots-session") === "1") return;
      window.sessionStorage.setItem("shots-session", "1");
      window.localStorage.setItem("tl_refresh_token", token);
    }, session.refresh_token);
  }
  const page = await context.newPage();
  return { context, page };
}

export async function token(request, persona, client = "web") {
  return (await loginAs(request, persona, client)).access_token;
}

export async function settle(page, ms = 700) {
  await page.waitForLoadState("domcontentloaded");
  try {
    await page.waitForLoadState("networkidle", { timeout: 8000 });
  } catch {}
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 8000 })
    .catch(() => {});
  await page.waitForTimeout(ms);
}

export async function hideDevPanels(page, selectors = []) {
  const css = selectors.map((s) => `${s}{display:none!important}`).join("\n");
  if (css) await page.addStyleTag({ content: css });
}

export async function shot(page, file, { clip = null, locator = null } = {}) {
  if (locator) await locator.screenshot({ path: file, animations: "disabled" });
  else await page.screenshot({ path: file, clip: clip ?? undefined, animations: "disabled" });
  return file;
}

export async function bothThemes(fn) {
  const done = [];
  for (const theme of ["light", "dark"]) done.push(await fn(theme));
  return done;
}
