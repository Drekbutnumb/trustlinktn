import { pathToFileURL } from "node:url";

import { API, chromium, hideDevPanels, outFile, settle, webPage } from "./lib.mjs";

const DEMO_BOX = ['[data-testid="demo-personas"]'];

async function loginToken(persona) {
  const res = await fetch(`${API}/api/v1/dev/login-as`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Client-Type": "web" },
    body: JSON.stringify({ key: persona }),
  });
  if (!res.ok) throw new Error(`login-as ${persona}: ${res.status}`);
  return (await res.json()).access_token;
}

async function bestDealsGroup() {
  const bearer = await loginToken("moderator");
  const res = await fetch(`${API}/api/v1/moderation/identity/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    body: JSON.stringify({ query: "https://www.tiktok.com/@bestdeals.tn.demo" }),
  });
  if (!res.ok) throw new Error(`identity search: ${res.status}`);
  const hit = (await res.json()).items[0];
  if (!hit) throw new Error("no BestDeals group in this seed");
  return hit.identifier.cluster_id;
}

async function blurAll(page) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.mouse.move(2, 2);
}

export async function c3ModIdentityGraph(browser, theme) {
  const cluster = await bestDealsGroup();
  const { context, page } = await webPage(browser, { theme, persona: "moderator", height: 1700 });
  await page.goto(`/moderation/identity?part=groups&cluster=${cluster}`);
  await page.getByTestId("graph-part").waitFor();
  await settle(page, 1800);
  await hideDevPanels(page, DEMO_BOX);
  const edge = page.locator('[data-testid="graph-edge"] [role="button"][aria-label*="Chic Store"]');
  const target = (await edge.count())
    ? edge.first()
    : page.locator('[data-testid="graph-edge"][data-status="suggested"] [role="button"]').first();
  await target.click();
  await page.getByTestId("graph-selection").waitFor();
  await settle(page, 900);
  await blurAll(page);
  const card = await page.getByTestId("cluster-view").boundingBox();
  const selection = await page.getByTestId("graph-selection").boundingBox();
  const pad = 22;
  const side = 12;
  const clip = {
    x: card.x - side,
    y: card.y - pad,
    width: card.width + 2 * side,
    height: selection.y + selection.height - card.y + 2 * pad,
  };
  const file = outFile("c3-mod-identity-graph", { theme });
  await page.screenshot({ path: file, clip, animations: "disabled" });
  console.log(`  ${file.split(/[\\/]/).pop()}  ${Math.round(clip.width)} x ${Math.round(clip.height)} css px`);
  await context.close();
  return [file];
}

export const SHOTS = {
  "c3-mod-identity-graph": c3ModIdentityGraph,
};

async function main() {
  const wanted = process.argv.slice(2);
  const names = wanted.length ? wanted : Object.keys(SHOTS);
  const browser = await chromium.launch({ args: ["--lang=fr-FR"] });
  const failed = [];
  for (const name of names) {
    const fn = SHOTS[name];
    if (!fn) {
      console.error(`unknown shot ${name}; known: ${Object.keys(SHOTS).join(", ")}`);
      failed.push(name);
      continue;
    }
    for (const theme of ["light", "dark"]) {
      try {
        const files = await fn(browser, theme);
        console.log(`${name} [${theme}]: ${files.join(", ")}`);
      } catch (error) {
        failed.push(`${name} [${theme}]`);
        console.error(`${name} [${theme}] FAILED: ${error?.stack ?? error}`);
      }
    }
  }
  await browser.close();
  if (failed.length) {
    console.error(`failed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
