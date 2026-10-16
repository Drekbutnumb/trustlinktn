/**
 * Every page, as each kind of visitor: no page crash, no console error, no failed API call (5xx).
 * The cheap net for the bugs a demo would show (no reading of code: the browser says what breaks).
 * Pages that need ids take real ones from the seeded API at the start.
 */
import type { APIRequestContext, ConsoleMessage, Page } from "@playwright/test";

import { API_ORIGIN, demo, expect, requireBackend, signInAs, test } from "./fixtures";

const PHONE_SKIP = "the crawl runs once, at desktop size";

type Visitor = "guest" | "buyer" | "store" | "moderator";
const PERSONA: Record<Exclude<Visitor, "guest">, string> = {
  buyer: demo.personas.buyer,
  store: demo.personas.verifiedStoreOwner,
  moderator: demo.personas.moderator,
};

const DASH_TABS = [
  "today",
  "orders",
  "products",
  "inbox",
  "analysis",
  "market",
  "delivery",
  "reputation",
  "settings",
  "stock",
  "releases",
];
const SETTINGS = [
  "account",
  "privacy",
  "notifications",
  "delivery",
  "security",
  "tickets",
  "help",
  "shop",
  "selling",
];
const MOD = [
  "claims",
  "evidence",
  "appeals",
  "tickets",
  "users",
  "community",
  "market",
  "reviews",
  "stores",
  "ai",
  "system",
];

async function ids(request: APIRequestContext) {
  const get = async (path: string) => (await request.get(`${API_ORIGIN}/api/v1${path}`)).json();
  const disputes = await get("/public/disputes?limit=1");
  const products = await get("/market/products?limit=1");
  const feed = await get("/feed?limit=5");
  const firstPost = (feed.items ?? []).find((x: { id?: string }) => x.id)?.id ?? null;
  return {
    dispute: disputes.items?.[0]?.case_number ?? disputes.items?.[0]?.id ?? null,
    product: products.items?.[0]?.id ?? null,
    post: firstPost as string | null,
  };
}

function pagesFor(visitor: Visitor, id: Awaited<ReturnType<typeof ids>>): string[] {
  const open = [
    "/",
    "/home",
    "/check",
    "/market",
    "/stores/chic-store",
    "/profile/amira",
    ...(id.dispute ? [`/disputes/${id.dispute}`] : []),
    ...(id.product ? [`/products/${id.product}`] : []),
    ...(id.post ? [`/posts/${id.post}`] : []),
  ];
  if (visitor === "guest") return [...open, "/sign-in", "/sign-up"];
  const member = [
    ...open,
    "/disputes",
    "/disputes/new",
    "/orders",
    "/messages",
    "/saved",
    "/settings",
    ...SETTINGS.map((s) => `/settings/${s}`),
  ];
  if (visitor === "buyer") return [...member, "/checkout"];
  if (visitor === "store")
    return [...member, "/setup", "/dashboard", ...DASH_TABS.map((t) => `/dashboard/${t}`)];
  return [...member, "/moderation", ...MOD.map((s) => `/moderation/${s}`)];
}

/** Console lines that are not bugs: a guarded call answering 401/403/404 by design. */
const EXPECTED = [/status of 40[134]/, /Download the React DevTools/];

async function visit(page: Page, path: string): Promise<string[]> {
  const problems: string[] = [];
  const onConsole = (m: ConsoleMessage) => {
    if (m.type() === "error" && !EXPECTED.some((re) => re.test(m.text())))
      problems.push(`console: ${m.text().slice(0, 300)}`);
  };
  const onPageError = (e: Error) => problems.push(`page error: ${e.message.slice(0, 300)}`);
  const onResponse = (r: { status(): number; url(): string; request(): { method(): string } }) => {
    if (r.status() >= 500)
      problems.push(
        `API ${r.status()}: ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, "")}`,
      );
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);
  try {
    const res = await page.goto(path, { waitUntil: "domcontentloaded" });
    if (res && res.status() >= 500) problems.push(`page ${res.status()}`);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    if (await page.getByText(/Application error|Unhandled Runtime Error/).count())
      problems.push("error screen shown");
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
  }
  return problems;
}

for (const visitor of ["guest", "buyer", "store", "moderator"] as Visitor[]) {
  test(`every page opens cleanly for a ${visitor}`, async ({
    page,
    request,
    backend,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", PHONE_SKIP);
    test.setTimeout(8 * 60_000);
    requireBackend(backend);
    if (visitor !== "guest") await signInAs(page, PERSONA[visitor]);
    const found: string[] = [];
    for (const path of pagesFor(visitor, await ids(request))) {
      for (const p of await visit(page, path)) found.push(`${path} — ${p}`);
    }
    if (found.length) console.log(`\n[crawl ${visitor}]\n${found.join("\n")}\n`);
    expect(found, `${found.length} problems as a ${visitor}`).toEqual([]);
  });
}
