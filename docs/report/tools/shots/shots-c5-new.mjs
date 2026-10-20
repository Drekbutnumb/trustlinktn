import { API, appPage, chromium, hideDevPanels, outFile, settle, shot, token } from "./lib.mjs";

const APP_DEV = ['[data-testid="demo-personas"]'];
const SESSION = /^\/api\/v1\/(?:auth\/.*|me)$/;

async function apiGet(browser, persona, path, client = "web") {
  const ctx = await browser.newContext();
  try {
    const t = await token(ctx.request, persona, client);
    const res = await ctx.request.get(`${API}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${t}`, "X-Client-Type": client },
    });
    if (!res.ok()) throw new Error(`GET ${path} as ${persona}: ${res.status()} ${await res.text()}`);
    return await res.json();
  } finally {
    await ctx.close();
  }
}

async function amiraChicOrder(browser) {
  const orders = await apiGet(browser, "buyer_amira", "/me/orders");
  const o = orders.find((x) => x.status === "confirmed" && x.store?.name === "Chic Store");
  if (!o) throw new Error("no confirmed order of buyer_amira at Chic Store");
  return o;
}

export async function offlineOrder(browser, theme) {
  const o = await amiraChicOrder(browser);
  const app = await appPage(browser, { theme, persona: "buyer_amira" });
  try {
    const { page } = app;
    await page.goto(`/orders/${o.id}`);
    await page.getByTestId("order-status").filter({ visible: true }).first().waitFor();
    await settle(page, 1500);
    await page.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
    await page.reload();
    await page.getByTestId("offline-band").filter({ visible: true }).first().waitFor();
    await settle(page, 1500);
    await hideDevPanels(page, APP_DEV);
    await page.waitForTimeout(500);
    await shot(page, outFile("c5-app-offline-order", { theme }), { clip: { x: 0, y: 0, width: 375, height: 560 } });
  } finally {
    await app.context.close();
  }
}

export async function offlineFailure(browser, theme) {
  const app = await appPage(browser, { theme, persona: "buyer_amira" });
  try {
    const { page } = app;
    await page.route("**/api/v1/**", (route) => {
      if (SESSION.test(new URL(route.request().url()).pathname)) return route.continue();
      return route.abort("internetdisconnected");
    });
    await page.goto("/messages");
    await page.getByRole("button", { name: /^Réessayer/ }).first().waitFor({ timeout: 20000 });
    await settle(page, 1500);
    await hideDevPanels(page, APP_DEV);
    await page.waitForTimeout(500);
    await shot(page, outFile("c5-app-offline-failure", { theme }), { clip: { x: 0, y: 0, width: 375, height: 560 } });
  } finally {
    await app.context.close();
  }
}

const SHOTS = {
  "c5-app-offline-order": offlineOrder,
  "c5-app-offline-failure": offlineFailure,
};

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("shots-c5-new.mjs")) {
  const wanted = process.argv.slice(2);
  const names = wanted.length ? wanted : Object.keys(SHOTS);
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of names) {
    const fn = SHOTS[name];
    if (!fn) {
      console.error(`unknown shot ${name}`);
      failed++;
      continue;
    }
    for (const theme of ["light", "dark"]) {
      try {
        await fn(browser, theme);
        console.log(`ok   ${name} (${theme})`);
      } catch (e) {
        failed++;
        console.error(`FAIL ${name} (${theme}): ${e.message}`);
      }
    }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
}
