import type { Page, Route } from "@playwright/test";

import { ids, pagesFor, PERSONA, VISITORS } from "./crawl-pages";
import { expect, requireBackend, signInAs, test } from "./fixtures";
import fr from "../messages/fr.json";

type Mode = "503" | "abort" | "slow" | "429";

const MODES: Mode[] = ["503", "abort", "slow", "429"];
const ALL_MODES = process.env.CRAWL_FAILURES_ALL === "1";
const ONLY = (process.env.CRAWL_FAILURES_ONLY ?? "").split(",").filter(Boolean);
const PAGES = (process.env.CRAWL_FAILURES_PAGES ?? "").split(",").filter(Boolean);
const NOTHING_TO_LOAD = new Set(["/", "/check", "/sign-in", "/sign-up"]);
const SLOW_MS = 4_000;
const MESSAGE_MS = 15_000;
const SETTLE_MS = 12_000;
const SLOW_SETTLE_MS = 30_000;
const RETRY_AFTER_S = 2;
const RETRY = new RegExp(`^${fr.common.actions.retry}`);
const RAW_KEY = new RegExp(
  `(^|[\\s"'(])(?:${Object.keys(fr)
    .filter((k) => !k.startsWith("_"))
    .join("|")})\\.[a-z][A-Za-z0-9]*(?:\\.[A-Za-z0-9_]+)+`,
);

function envelope(code: string, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ error: { code, message: `crawl: ${code}`, ...extra } });
}

const SESSION = /^\/api\/v1\/(?:auth\/.*|me)$/;

async function fail(route: Route, mode: Mode, keepSession: boolean): Promise<void> {
  if (keepSession && SESSION.test(new URL(route.request().url()).pathname))
    return route.continue().catch(() => undefined);
  if (mode === "abort") return route.abort("failed");
  if (mode === "slow") {
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    return route.continue().catch(() => undefined);
  }
  if (mode === "429")
    return route.fulfill({
      status: 429,
      contentType: "application/json",
      headers: { "Retry-After": String(RETRY_AFTER_S) },
      body: envelope("rate_limited", { retry_after_seconds: RETRY_AFTER_S }),
    });
  return route.fulfill({
    status: 503,
    contentType: "application/json",
    body: envelope("service_unavailable"),
  });
}

function modesFor(index: number): Mode[] {
  if (ONLY.length) return MODES.filter((m) => ONLY.includes(m));
  return ALL_MODES ? MODES : [MODES[index % MODES.length]];
}

async function visible(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluateAll(
    (nodes) =>
      nodes.filter((n) => {
        const box = (n as HTMLElement).getBoundingClientRect();
        const style = getComputedStyle(n as HTMLElement);
        return (
          box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.opacity !== "0"
        );
      }).length,
  );
}

async function problemsOn(
  page: Page,
  mode: Mode,
  path: string,
  keepSession: boolean,
): Promise<string[]> {
  const problems: string[] = [];
  const pageErrors: string[] = [];
  const onPageError = (e: Error) => pageErrors.push(e.message.slice(0, 200));
  page.on("pageerror", onPageError);
  const pattern = "**/api/v1/**";
  const handler = (route: Route) => fail(route, mode, keepSession);
  await page.route(pattern, handler);
  try {
    await page
      .goto(path, { waitUntil: "domcontentloaded" })
      .catch(() => page.goto(path, { waitUntil: "domcontentloaded" }));
    const retry = page.getByRole("button", { name: RETRY });
    if (mode !== "slow") {
      if (!NOTHING_TO_LOAD.has(path))
        await retry
          .first()
          .waitFor({ state: "visible", timeout: MESSAGE_MS })
          .catch(() => undefined);
    } else {
      await page.waitForTimeout(SLOW_MS + 500);
    }
    await page.waitForLoadState("networkidle", { timeout: SETTLE_MS }).catch(() => undefined);
    if (await page.locator("[data-error-boundary]").count()) problems.push("error boundary shown");
    if (await page.getByText(/Application error|Unhandled Runtime Error/).count())
      problems.push("application error");
    const body = (await page.locator("body").innerText()).slice(0, 20_000);
    const raw = body.match(RAW_KEY);
    if (raw) problems.push(`raw key: ${raw[0].trim()}`);
    const loading = '[data-slot="skeleton"], [data-slot="spinner"]';
    let busy = await visible(page, loading);
    const settle = mode === "slow" ? SLOW_SETTLE_MS : SETTLE_MS;
    for (let waited = 0; busy && waited < settle; waited += 1_000) {
      await page.waitForTimeout(1_000);
      busy = await visible(page, loading);
    }
    if (busy) problems.push(`${busy} loading placeholders still shown`);
    if (mode !== "slow" && !NOTHING_TO_LOAD.has(path) && !(await retry.count()))
      problems.push("no Réessayer button");

    await page.unroute(pattern, handler);
    if (mode === "429") await page.waitForTimeout(RETRY_AFTER_S * 1000 + 200);
    for (let i = 0; i < 6 && (await retry.count()); i++) {
      await retry
        .first()
        .click({ timeout: 3_000 })
        .catch(() => undefined);
      await page.waitForLoadState("networkidle", { timeout: SETTLE_MS }).catch(() => undefined);
      await expect
        .poll(() => retry.count(), { timeout: SETTLE_MS })
        .toBe(0)
        .catch(() => undefined);
    }
    if (await retry.count()) problems.push("Réessayer did not bring the page back");
    if (await page.locator("[data-error-boundary]").count())
      problems.push("error boundary after recovery");
  } finally {
    await page.unroute(pattern, handler).catch(() => undefined);
    page.off("pageerror", onPageError);
  }
  return [...problems, ...pageErrors.map((e) => `page error: ${e}`)];
}

for (const visitor of VISITORS) {
  test(`every page survives a dead, slow or rate-limited API for a ${visitor}`, async ({
    page,
    request,
    backend,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "the failure crawl runs once, at desktop size");
    test.setTimeout((ALL_MODES ? 4 : 1) * 15 * 60_000);
    requireBackend(backend);
    if (visitor !== "guest") await signInAs(page, PERSONA[visitor]);
    const found: string[] = [];
    const pages = pagesFor(visitor, await ids(request));
    for (const [index, path] of pages.entries()) {
      if (PAGES.length && !PAGES.some((p) => path.startsWith(p))) continue;
      for (const mode of modesFor(index)) {
        const keepSession = visitor !== "guest" && index > 0;
        const label = keepSession ? `${mode}, session kept` : mode;
        for (const p of await problemsOn(page, mode, path, keepSession))
          found.push(`${path} [${label}] — ${p}`);
      }
    }
    if (found.length) console.log(`\n[failure crawl ${visitor}]\n${found.join("\n")}\n`);
    expect(found, `${found.length} problems as a ${visitor}`).toEqual([]);
  });
}
