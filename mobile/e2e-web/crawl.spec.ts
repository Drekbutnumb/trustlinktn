/**
 * Every screen of the app, as each kind of user, in the browser build: no crash, no console error,
 * no failed API call (5xx). The cheap net for what a demo would show.
 */
import { API, signInAs } from "./helpers";
import { expect, test, type ConsoleMessage, type Page } from "./pw";

type Visitor = "guest" | "buyer" | "store";
const PERSONA = { buyer: "buyer_amira", store: "chic_owner" } as const;
const DASH = [
  "orders",
  "products",
  "stock",
  "releases",
  "inbox",
  "delivery",
  "reputation",
  "analysis",
  "market",
  "settings",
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

async function ids(request: import("./pw").APIRequestContext) {
  const get = async (path: string) => (await request.get(`${API}/api/v1${path}`)).json();
  const disputes = await get("/public/disputes?limit=1");
  const products = await get("/market/products?limit=1");
  const feed = await get("/feed?limit=5");
  return {
    dispute: disputes.items?.[0]?.case_number ?? disputes.items?.[0]?.id ?? null,
    product: products.items?.[0]?.id ?? null,
    post: (feed.items ?? []).find((x: { id?: string }) => x.id)?.id ?? null,
  };
}

function screensFor(v: Visitor, id: Awaited<ReturnType<typeof ids>>): string[] {
  const open = [
    "/home",
    "/check",
    "/communities",
    "/market",
    "/stores/chic-store",
    "/profile/amira",
    "/assistant",
    "/stores",
    "/rules",
    "/privacy",
    "/help",
    ...(id.dispute ? [`/disputes/${id.dispute}`] : []),
    ...(id.product ? [`/products/${id.product}`] : []),
    ...(id.post ? [`/posts/${id.post}`] : []),
  ];
  if (v === "guest") return [...open, "/profile", "/sign-in", "/sign-up"];
  const member = [
    ...open,
    "/profile",
    "/claim",
    "/disputes",
    "/notifications",
    "/orders",
    "/proofs",
    "/messages",
    "/saved",
    "/settings",
    ...SETTINGS.map((s) => `/settings/${s}`),
  ];
  return v === "buyer"
    ? [...member, "/checkout"]
    : [...member, "/setup", "/dashboard", ...DASH.map((t) => `/dashboard/${t}`)];
}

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
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
  }
  return problems;
}

for (const v of ["guest", "buyer", "store"] as Visitor[]) {
  test(`every screen opens cleanly for a ${v}`, async ({ page, request }) => {
    test.setTimeout(20 * 60_000); // the dev server builds each screen on its first visit
    if (v !== "guest") await signInAs(page, PERSONA[v]);
    const found: string[] = [];
    for (const path of screensFor(v, await ids(request))) {
      for (const p of await visit(page, path)) found.push(`${path} — ${p}`);
    }
    if (found.length) console.log(`\n[app crawl ${v}]\n${found.join("\n")}\n`);
    expect(found, `${found.length} problems as a ${v}`).toEqual([]);
  });
}
