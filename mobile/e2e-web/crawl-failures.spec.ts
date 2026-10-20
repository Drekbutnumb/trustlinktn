import { ids, PERSONA, screensFor, VISITORS } from "./crawl-screens";
import { signInAs } from "./helpers";
import { expect, test, type Page, type Route } from "./pw";

type Mode = "503" | "abort" | "slow" | "429";

const MODES: Mode[] = ["503", "abort", "slow", "429"];
const ALL_MODES = process.env.CRAWL_FAILURES_ALL === "1";
const ONLY = (process.env.CRAWL_FAILURES_ONLY ?? "").split(",").filter(Boolean);
const PAGES = (process.env.CRAWL_FAILURES_PAGES ?? "").split(",").filter(Boolean);
const NOTHING_TO_LOAD = new Set([
  "/check",
  "/sign-in",
  "/sign-up",
  "/rules",
  "/privacy",
  "/help",
  "/profile",
]);
const SESSION = /^\/api\/v1\/(?:auth\/.*|me)$/;
const SLOW_MS = 4_000;
const MESSAGE_MS = 6_000;
const SETTLE_MS = 12_000;
const RETRY_AFTER_S = 2;
const RETRY = /^Réessayer/;
const BROKEN = /Uncaught Error|Something went wrong|Application error/;

function envelope(code: string, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ error: { code, message: `crawl: ${code}`, ...extra } });
}

function cors(route: Route): Record<string, string> {
  const origin = route.request().headers()["origin"] ?? "*";
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-expose-headers": "Retry-After",
  };
}

async function pass(route: Route): Promise<void> {
  if (route.request().method() === "OPTIONS")
    return route.fulfill({ status: 204, headers: cors(route) });
  try {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...cors(route) } });
  } catch {
    await route.abort("failed").catch(() => undefined);
  }
}

async function fail(route: Route, mode: Mode, keepSession: boolean): Promise<void> {
  if (route.request().method() === "OPTIONS")
    return route.fulfill({ status: 204, headers: cors(route) });
  if (keepSession && SESSION.test(new URL(route.request().url()).pathname)) return pass(route);
  if (mode === "abort") return route.abort("failed");
  if (mode === "slow") {
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    return pass(route);
  }
  if (mode === "429")
    return route.fulfill({
      status: 429,
      contentType: "application/json",
      headers: { ...cors(route), "Retry-After": String(RETRY_AFTER_S) },
      body: envelope("rate_limited", { retry_after_seconds: RETRY_AFTER_S }),
    });
  return route.fulfill({
    status: 503,
    contentType: "application/json",
    headers: cors(route),
    body: envelope("service_unavailable"),
  });
}

function modesFor(index: number): Mode[] {
  if (ONLY.length) return MODES.filter((m) => ONLY.includes(m));
  return ALL_MODES ? MODES : [MODES[index % MODES.length]];
}

async function busy(page: Page): Promise<number> {
  return page.locator('[role="progressbar"]:has(svg)').evaluateAll(
    (nodes) =>
      nodes.filter((n) => {
        const box = (n as HTMLElement).getBoundingClientRect();
        return box.width > 0 && box.height > 0;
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
  const pattern = "**/api/v1/**";
  let failing = true;
  const handler = (route: Route) => (failing ? fail(route, mode, keepSession) : pass(route));
  await page.route(pattern, handler);
  try {
    await page
      .goto(path, { waitUntil: "domcontentloaded" })
      .catch(() => page.goto(path, { waitUntil: "domcontentloaded" }));
    const retry = page.getByRole("button", { name: RETRY });
    if (mode !== "slow") {
      await retry
        .first()
        .waitFor({ state: "visible", timeout: MESSAGE_MS })
        .catch(() => undefined);
    } else {
      await page.waitForTimeout(SLOW_MS + 500);
    }
    await page.waitForLoadState("networkidle", { timeout: SETTLE_MS }).catch(() => undefined);
    if (await page.getByText(BROKEN).count()) problems.push("error screen shown");
    const spinning = await busy(page);
    if (spinning) problems.push(`${spinning} spinners still shown`);
    if (mode !== "slow" && !NOTHING_TO_LOAD.has(path) && !(await retry.count()))
      problems.push("no Réessayer button");

    failing = false;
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
    if (await retry.count()) problems.push("Réessayer did not bring the screen back");
  } finally {
    await page.unroute(pattern, handler).catch(() => undefined);
  }
  return problems;
}

for (const v of VISITORS) {
  test(`every screen survives a dead, slow or rate-limited API for a ${v}`, async ({
    page,
    request,
  }) => {
    test.setTimeout((ALL_MODES ? 4 : 1) * 20 * 60_000);
    if (v !== "guest") await signInAs(page, PERSONA[v]);
    const found: string[] = [];
    for (const [index, path] of screensFor(v, await ids(request)).entries()) {
      if (PAGES.length && !PAGES.some((p) => path.startsWith(p))) continue;
      for (const mode of modesFor(index)) {
        const keepSession = v !== "guest" && index > 0;
        const label = keepSession ? `${mode}, session kept` : mode;
        for (const p of await problemsOn(page, mode, path, keepSession))
          found.push(`${path} [${label}] — ${p}`);
      }
    }
    if (found.length) console.log(`\n[app failure crawl ${v}]\n${found.join("\n")}\n`);
    expect(found, `${found.length} problems as a ${v}`).toEqual([]);
  });
}
