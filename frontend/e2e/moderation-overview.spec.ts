/**
 * Moderation › Vue d'ensemble (src/features/mod-overview), against the real backend and the demo
 * seed: every queue tile with its count and its way to the section, the oldest item that opens
 * (and its link that opens it again), the band's total, "Mon travail" in the address, the keys,
 * the platform's numbers (reserved for administrators; the moderator keeps the last 24 hours),
 * the chart by day read from the API's own answer, a queue that fails alone. The page decides
 * nothing: nothing is changed here, so the tests can run again and beside other specs. Words are
 * the app's French messages.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { APIRequestContext, Page } from "@playwright/test";

import {
  API_ORIGIN,
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(
    testInfo.project.name === "phone",
    "moderator pages: desktop first, phone version later",
  );
  requireBackend(backend);
});

/** Every tile and where "Ouvrir la file" leads (written here, not read from the page's data). */
const TILES = {
  claims_submitted: "/moderation/claims?part=submitted",
  claims_final_review: "/moderation/claims?part=final_review",
  claims_disputed: "/moderation/claims?part=disputed",
  claims_evidence_requested: "/moderation/claims?part=evidence_requested",
  evidence: "/moderation/evidence",
  appeals: "/moderation/appeals",
  tickets: "/moderation/tickets",
  community: "/moderation/community",
  market_reports: "/moderation/market?part=reports",
  market_products: "/moderation/market?part=products",
  review_photos: "/moderation/reviews?part=photos",
  ratings: "/moderation/reviews?part=ratings",
  ownership: "/moderation/stores?part=ownership",
  scores: "/moderation/stores?part=tiers",
  watcher: "/moderation/ai?part=watcher",
} as const;
type TileId = keyof typeof TILES;

/** The tiles whose items wait on staff (the band's "À décider" adds these up). */
const STAFF_TILES = (Object.keys(TILES) as TileId[]).filter(
  (id) => id !== "claims_evidence_requested",
);

/** The administrator of the demo seed (`--admin-phone`): no persona, signed in by SMS code. */
const ADMIN_PHONE = "+21620000999";

async function newestCode(request: APIRequestContext, phone: string): Promise<string | null> {
  const res = await request.get(`${API_ORIGIN}/api/v1/dev/inbox?limit=50`);
  const items = (await res.json()) as { to: string; text: string; channel: string }[];
  const sms = items.find((m) => m.channel === "sms" && m.to === phone);
  return sms?.text.match(/\b(\d{6})\b/)?.[1] ?? null;
}

/**
 * The administrator's web session of the last run (its cookies, in the machine's temp folder):
 * SMS codes are few per number (3 per 10 minutes, shared with other specs), so a run reuses the
 * session of the one before while it is still valid.
 */
const ADMIN_SESSION = join(tmpdir(), "trustlinktn-e2e-admin-session.json");

function roleOf(accessToken: string): string | null {
  try {
    const payload = accessToken.split(".")[1] ?? "";
    return (
      (JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { role?: string }).role ??
      null
    );
  } catch {
    return null;
  }
}

async function reuseAdminSession(page: Page): Promise<boolean> {
  let cookies: Parameters<ReturnType<Page["context"]>["addCookies"]>[0];
  try {
    cookies = JSON.parse(readFileSync(ADMIN_SESSION, "utf8")) as typeof cookies;
  } catch {
    return false;
  }
  await page.context().addCookies(cookies);
  const res = await page.context().request.post("/api/v1/auth/refresh", {
    headers: { "X-Client-Type": "web" },
  });
  const token = res.ok() ? ((await res.json()) as { access_token: string }).access_token : "";
  if (roleOf(token) === "admin") return true;
  await page.context().clearCookies();
  return false;
}

/** Keeps the administrator's session for the next run (the page rotated its refresh cookie). */
async function keepAdminSession(page: Page): Promise<void> {
  writeFileSync(ADMIN_SESSION, JSON.stringify(await page.context().cookies()));
}

/**
 * Signs the page in as the seed's administrator: the last run's session when it is still valid,
 * else a real SMS code read from the dev inbox. Other specs may ask a code for the same number at
 * the same time: only the newest code is valid, so a refused code is read again. Skips when the
 * number is rate-limited or has no account.
 */
async function signInAsAdmin(page: Page, request: APIRequestContext): Promise<void> {
  const hint = () =>
    page.addInitScript(() => {
      if (window.sessionStorage.getItem("e2e-session-marker") === "1") return;
      window.sessionStorage.setItem("e2e-session-marker", "1");
      window.localStorage.setItem("tl_session_hint", "1");
    });
  if (await reuseAdminSession(page)) {
    await hint();
    return;
  }
  const sent = await request.post(`${API_ORIGIN}/api/v1/auth/otp/request`, {
    data: { phone: ADMIN_PHONE },
  });
  test.skip(sent.status() === 429, "the admin number's SMS codes are rate-limited right now");
  expect(sent.status(), await sent.text()).toBe(202);
  let status = 0;
  for (let i = 0; i < 3 && status !== 200; i += 1) {
    const code = await newestCode(request, ADMIN_PHONE);
    expect(code, "an SMS code for the admin number").toBeTruthy();
    const res = await page.context().request.post("/api/v1/auth/otp/verify", {
      data: { phone: ADMIN_PHONE, code },
      headers: { "X-Client-Type": "web" },
    });
    status = res.status();
    test.skip(status === 404, "the seed has no administrator (seed with --admin-phone)");
  }
  expect(status, "signed in as the administrator").toBe(200);
  await hint();
}

/** The number a tile shows ("12", or "200+" for a full page). */
async function tileCount(page: Page, id: TileId): Promise<number> {
  const text = await page.getByTestId(`queue-count-${id}`).innerText();
  expect(text).toMatch(/^\d+\+?$/);
  return Number.parseInt(text, 10);
}

async function openOverview(page: Page): Promise<void> {
  await page.goto("/moderation");
  await expect(page.getByTestId("mod-tab-overview")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("mod-overview")).toHaveAttribute("data-part", "today");
  for (const id of Object.keys(TILES) as TileId[]) {
    await expect(page.getByTestId(`queue-count-${id}`)).toBeVisible({ timeout: 20_000 });
  }
}

test("every queue has its count, its oldest item and its way to the section", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await openOverview(page);

  // the four colour groups of the frame, the band's numbers
  for (const g of ["red", "amber", "blue", "mint"]) {
    await expect(page.getByTestId(`queue-group-${g}`)).toBeVisible();
  }
  const band = page.getByTestId("overview-band");
  for (const label of ["À décider", "Le plus ancien", "Mon travail", "Alertes ouvertes"]) {
    await expect(band).toContainText(label);
  }

  let staffTotal = 0;
  let more = false;
  for (const id of STAFF_TILES) {
    staffTotal += await tileCount(page, id);
    more ||= (await page.getByTestId(`queue-count-${id}`).innerText()).endsWith("+");
  }
  // the seed fills every queue: the demo has something to decide in each one
  expect(staffTotal).toBeGreaterThan(0);
  await expect(page.getByTestId("band-waiting")).toHaveText(
    more ? `${staffTotal}+` : String(staffTotal),
  );

  for (const [id, href] of Object.entries(TILES) as [TileId, string][]) {
    await expect(page.getByTestId(`queue-open-${id}`)).toHaveAttribute("href", href);
    const n = await tileCount(page, id);
    const tile = page.getByTestId(`queue-${id}`);
    if (n > 0) await expect(tile.getByTestId(`queue-oldest-${id}`)).toBeVisible();
    else await expect(tile).toContainText("Rien n'attend.");
  }

  // a tile opens its section on the right part
  await page.getByTestId("queue-open-claims_submitted").click();
  await expect(page).toHaveURL(/\/moderation\/claims\?part=submitted$/);
  await expect(page.getByTestId("mod-tab-claims")).toHaveAttribute("aria-current", "page");

  await page.goto("/moderation");
  await expect(page.getByTestId("queue-count-ratings")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("queue-open-ratings").click();
  await expect(page).toHaveURL(/\/moderation\/reviews\?part=ratings$/);
  await expect(page.getByTestId("mod-tab-reviews")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("mod-sub-ratings")).toHaveAttribute("aria-pressed", "true");

  await page.goto("/moderation");
  await expect(page.getByTestId("queue-count-scores")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("queue-open-scores").click();
  await expect(page).toHaveURL(/\/moderation\/stores\?part=tiers$/);
  await expect(page.getByTestId("mod-sub-tiers")).toHaveAttribute("aria-pressed", "true");
});

test("the oldest item of a queue opens, and its link opens it again", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await openOverview(page);

  // the claims to review: whichever is oldest now (other specs may decide one meanwhile)
  const queue = (await tileCount(page, "claims_submitted"))
    ? "claims_submitted"
    : "claims_disputed";
  const oldest = page.getByTestId(`queue-oldest-${queue}`);
  test.skip(!(await oldest.count()), "no claim waits in the demo queues right now");
  const title = (await oldest.innerText()).trim();
  const href = await oldest.getAttribute("href");
  expect(href).toMatch(/^\/moderation\/claims\/[0-9a-f-]{36}$/);
  await oldest.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.getByTestId("mod-claim-case")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();

  // the same link, opened again from the address
  await page.goto(href!);
  await expect(page.getByTestId("mod-claim-case")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible();

  // a ticket opens on its own address
  await page.goto("/moderation");
  await expect(page.getByTestId("queue-count-tickets")).toBeVisible({ timeout: 20_000 });
  const ticket = page.getByTestId("queue-oldest-tickets");
  if (await ticket.count()) {
    await ticket.click();
    await expect(page).toHaveURL(/\/moderation\/tickets\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("ticket-number")).toBeVisible({ timeout: 20_000 });
  }

  // a reported community post opens beside its queue
  await page.goto("/moderation");
  await expect(page.getByTestId("queue-count-community")).toBeVisible({ timeout: 20_000 });
  const post = page.getByTestId("queue-oldest-community");
  if (await post.count()) {
    const postHref = await post.getAttribute("href");
    expect(postHref).toMatch(/^\/moderation\/community\?id=(post|comment)%3A[0-9a-f-]{36}$/);
    await post.click();
    await expect(page).toHaveURL(/\/moderation\/community\?id=(post|comment)/);
    await expect(page.getByTestId("mod-tab-community")).toHaveAttribute("aria-current", "page");
  }
});

test("Mon travail: in the address, with its keys, and its rows open their item", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await openOverview(page);
  await expect(page.getByTestId("mine-card")).toContainText("Mon travail");
  await expect(page.getByTestId("overview-shortcuts")).toContainText("Clavier");

  await page.getByTestId("mod-sub-mine").click();
  await expect(page).toHaveURL(/\/moderation\?part=mine$/);
  await expect(page.getByTestId("mod-sub-mine")).toHaveAttribute("aria-pressed", "true");
  const part = page.getByTestId("mine-part");
  await expect(part).toBeVisible();
  await expect(page.getByTestId("mine-next")).toContainText("Les plus anciennes à relire");

  // what I hold (the seed gives the moderator two claims and a ticket; other specs may change it)
  const rows = part.getByTestId("work-row");
  await expect(rows.first().or(part.getByTestId("mine-empty"))).toBeVisible();
  const held = await rows.count();
  if (held) {
    await expect(page.getByTestId("mod-sub-mine")).toContainText(String(held));
    const first = rows.first().getByRole("link").first();
    const href = await first.getAttribute("href");
    expect(href).toMatch(/^\/moderation\/(claims|tickets)\/[0-9a-f-]{36}$/);
  } else {
    await expect(part.getByTestId("mine-empty")).toContainText("Rien à votre nom");
  }

  // the part survives a reload; 1 / 3 switch parts from the keyboard
  await page.reload();
  await expect(page.getByTestId("mod-overview")).toHaveAttribute("data-part", "mine");
  await page.locator("body").press("3");
  await expect(page).toHaveURL(/\?part=numbers$/);
  await expect(page.getByTestId("numbers-part")).toBeVisible();
  await page.locator("body").press("1");
  await expect(page).toHaveURL(/\/moderation$/);
  await expect(page.getByTestId("queue-board")).toBeVisible();

  // J picks the first tile, O opens its oldest item
  await expect(page.getByTestId("queue-count-claims_submitted")).toBeVisible({ timeout: 20_000 });
  await page.locator("body").press("j");
  await expect(page.getByTestId("queue-claims_submitted")).toHaveAttribute("data-active", "true");
  const oldest = page.getByTestId("queue-oldest-claims_submitted");
  if (await oldest.count()) {
    const href = await oldest.getAttribute("href");
    await page.locator("body").press("o");
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  }
});

test("Chiffres for a moderator: the last 24 hours, the platform's numbers reserved", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation?part=numbers");
  await expect(page.getByTestId("mod-sub-numbers")).toHaveAttribute("aria-pressed", "true");
  const part = page.getByTestId("numbers-part");
  await expect(part).toContainText("Dernières 24 h", { timeout: 20_000 });
  await expect(page.getByTestId("numbers-restricted")).toContainText(
    "Réservé aux administrateurs.",
  );
  await expect(page.getByTestId("numbers-days")).toHaveCount(0);
  await expect(page.getByTestId("day-chart")).toHaveCount(0);
  await expectNoLabels(page);
});

test("Chiffres for an administrator: the platform's numbers and the chart by day", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAsAdmin(page, request);
  const statsAnswer = page.waitForResponse(
    (r) => r.url().includes("/api/v1/admin/stats") && !r.url().includes("timeseries"),
  );
  const daysAnswer = page.waitForResponse((r) => r.url().includes("timeseries?days=30"));
  await page.goto("/moderation?part=numbers");
  const stats = (await (await statsAnswer).json()) as {
    users: { total: number; new_7d: number; suspended: number };
    active_sanctions: number;
  };
  await expect(page.getByTestId("numbers-platform")).toContainText("La plateforme");
  await expect(page.getByTestId("stat-users")).toHaveText(String(stats.users.total));
  await expect(page.getByTestId("stat-newUsers")).toHaveText(String(stats.users.new_7d));
  await expect(page.getByTestId("stat-sanctions")).toHaveText(String(stats.active_sanctions));
  await expect(page.getByTestId("stat-suspended")).toHaveText(String(stats.users.suspended));

  type Day = { date: string; claims_filed: number; claims_approved: number };
  const month = (await (await daysAnswer).json()) as { series: Day[] };
  const filed = (s: Day[]) => s.reduce((n, d) => n + d.claims_filed, 0);
  const chart = page.getByTestId("day-chart-svg");
  await expect(chart).toHaveAttribute(
    "aria-label",
    new RegExp(`^Réclamations par jour sur ${month.series.length} jours : ${filed(month.series)} `),
  );
  await expect(page.getByTestId("day-chart")).toContainText(`Sur ${month.series.length} jours`);

  // 7 days: a new call, the chart reads its answer
  const weekAnswer = page.waitForResponse((r) => r.url().includes("timeseries?days=7"));
  await page.getByTestId("numbers-days").getByRole("radio", { name: "7 j" }).click();
  const week = (await (await weekAnswer).json()) as { series: Day[] };
  expect(week.series).toHaveLength(7);
  await expect(chart).toHaveAttribute(
    "aria-label",
    new RegExp(`^Réclamations par jour sur 7 jours : ${filed(week.series)} déposées`),
  );

  // the arrows read one day: the first day's filed claims
  await chart.focus();
  await chart.press("ArrowRight");
  const day = week.series[0]!;
  const caption = page.getByTestId("day-chart").locator("figcaption");
  await expect(caption).not.toContainText("Sur 7 jours");
  await expect(caption).toContainText(`déposées${day.claims_filed}`);
  // the names the page writes for the API's codes (no raw code, no English word)
  const totals = page.getByTestId("numbers-totals");
  await expect(totals).not.toContainText("Unknown");
  await expect(totals).not.toContainText("_");
  await expectNoLabels(page);
  await keepAdminSession(page);
});

test("a queue that fails says so alone; the others still load", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  // only this page's call to the ratings queue fails (the API itself is untouched)
  await page.route("**/api/v1/moderation/ratings*", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "internal_error", message: "boom" } }),
    }),
  );
  await page.goto("/moderation");
  const tile = page.getByTestId("queue-ratings");
  await expect(tile.getByTestId("load-error")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("queue-count-ratings")).toHaveCount(0);
  await expect(page.getByTestId("queue-count-claims_submitted")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("queue-count-tickets")).toBeVisible();
});
