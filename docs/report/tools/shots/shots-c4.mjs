import {
  API,
  APP,
  appPage,
  chromium,
  hideDevPanels,
  outFile,
  settle,
  webPage,
} from "./lib.mjs";

const DEMO_BOX = ['[data-testid="demo-personas"]'];


async function api(path, bearer) {
  const res = await fetch(`${API}/api/v1${path}`, bearer ? { headers: { Authorization: `Bearer ${bearer}` } } : {});
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  return res.json();
}

async function loginToken(persona, client = "web") {
  const res = await fetch(`${API}/api/v1/dev/login-as`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Client-Type": client },
    body: JSON.stringify({ key: persona }),
  });
  if (!res.ok) throw new Error(`login-as ${persona}: ${res.status}`);
  return (await res.json()).access_token;
}

async function publicDisputes() {
  const out = [];
  let cursor = null;
  for (let i = 0; i < 6; i += 1) {
    const page = await api(`/public/disputes?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.items);
    cursor = page.next_cursor;
    if (!cursor) break;
  }
  return out;
}

async function modeSfaxCase() {
  const items = await publicDisputes();
  const hit = items.find(
    (d) => d.respondent?.name === "Mode Sfax" && d.outcome?.set_by === "moderator" && d.public_state === "verified",
  );
  if (!hit) throw new Error("no Mode Sfax dispute with a moderator outcome in this seed");
  return hit.case_number;
}

async function montresClaimId() {
  const items = await publicDisputes();
  const montres = items.find((d) => /montres\.sousse/i.test(d.respondent?.name ?? "") || /montres/i.test(d.respondent?.handle ?? ""));
  if (!montres) throw new Error("no Montres Sousse dispute in this seed");
  const bearer = await loginToken("moderator");
  const queue = await api("/moderation/claims?stage=final_review&limit=50", bearer);
  const row = queue.find((q) => q.claim.case_number === montres.case_number);
  if (!row) throw new Error(`${montres.case_number} is not in the final review queue`);
  return row.claim.id;
}

async function scrollTo(page, locator, y = 16, wait = 350) {
  await locator.first().evaluate((el, top) => {
    const r = el.getBoundingClientRect();
    window.scrollBy(0, r.top - top);
  }, y);
  if (wait) await page.waitForTimeout(wait);
}

async function stable(page, compute) {
  let prev = await compute();
  for (let i = 0; i < 12; i += 1) {
    await page.waitForTimeout(250);
    const cur = await compute();
    if (["x", "y", "width", "height"].every((k) => Math.abs(cur[k] - prev[k]) < 0.5)) return cur;
    prev = cur;
  }
  return prev;
}

async function anchored(page, locator, y, build) {
  return stable(page, async () => {
    await scrollTo(page, locator, y, 150);
    return build();
  });
}

async function box(locator) {
  const b = await locator.first().boundingBox();
  if (!b) throw new Error("element has no box");
  return b;
}

function union(boxes, pad = 0) {
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.width));
  const y1 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x0 - pad, y: y0 - pad, width: x1 - x0 + 2 * pad, height: y1 - y0 + 2 * pad };
}

async function clipShot(page, file, rect) {
  const vp = page.viewportSize();
  const x = Math.max(0, Math.round(rect.x));
  const y = Math.max(0, Math.round(rect.y));
  const width = Math.min(Math.round(rect.width), vp.width - x);
  const height = Math.min(Math.round(rect.height), vp.height - y);
  await page.screenshot({ path: file, clip: { x, y, width, height }, animations: "disabled" });
  console.log(`  ${file.split(/[\\/]/).pop()}  ${width} x ${height} css px`);
  return file;
}

async function phoneShot(page, file) {
  await page.screenshot({ path: file, animations: "disabled" });
  console.log(`  ${file.split(/[\\/]/).pop()}  375 x 812 css px`);
  return file;
}

async function appScrollTo(page, locator, y = 90) {
  await locator.first().evaluate((el, top) => {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const s = getComputedStyle(node);
      if (/(auto|scroll)/.test(s.overflowY) && node.scrollHeight > node.clientHeight + 4) break;
      node = node.parentElement;
    }
    const container = node && node !== document.body ? node : document.scrollingElement;
    const delta = el.getBoundingClientRect().top - (container === document.scrollingElement ? 0 : container.getBoundingClientRect().top) - top;
    container.scrollBy(0, delta);
  }, y);
  await page.waitForTimeout(450);
}

async function appScrollToEnd(page, locator) {
  const handle = await locator.first().evaluateHandle((el) => {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const st = getComputedStyle(node);
      if (/(auto|scroll)/.test(st.overflowY) && node.scrollHeight > node.clientHeight + 4) return node;
      node = node.parentElement;
    }
    return document.scrollingElement;
  });
  for (let i = 0; i < 8; i += 1) {
    const done = await handle.evaluate((c) => {
      c.scrollTop = c.scrollHeight;
      return c.scrollTop >= c.scrollHeight - c.clientHeight - 2;
    });
    await page.waitForTimeout(350);
    const still = await handle.evaluate((c) => c.scrollTop >= c.scrollHeight - c.clientHeight - 2);
    if (done && still) break;
  }
}

async function openWeb(browser, theme, path, { persona = null, width = 1440, height = 900 } = {}) {
  const { context, page } = await webPage(browser, { theme, persona, width, height });
  await page.goto(path);
  await settle(page, 900);
  return { context, page };
}

async function openApp(browser, theme, path, { persona = null } = {}) {
  const { context, page } = await appPage(browser, { theme, persona });
  await page.goto(path);
  await settle(page, 1200);
  await hideDevPanels(page, DEMO_BOX);
  return { context, page };
}


export async function c4PublicDispute(browser, theme) {
  const number = await modeSfaxCase();
  {
    const { context, page } = await openWeb(browser, theme, `/disputes/${number}`, { height: 1100 });
    const band = page.getByTestId("dispute-band");
    const reply = page.getByText("contenait bien la taille L").first();
    await band.waitFor();
    await reply.waitFor();
    const rect = await stable(page, async () => {
      const pageBox = await box(page.getByTestId("dispute-page"));
      const b = await box(band);
      const r = await box(reply);
      const top = Math.max(0, b.y - 10);
      return { x: pageBox.x, y: top, width: pageBox.width, height: r.y + r.height + 26 - top };
    });
    await clipShot(page, outFile("c4-public-dispute", { theme }), rect);
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, `/disputes/${number}`);
    await page.getByTestId("dispute-band").waitFor();
    const claim = page.getByText("Commandit robe taille L").first();
    await claim.waitFor();
    await appScrollTo(page, claim, 400);
    await phoneShot(page, outFile("c4-public-dispute", { theme, device: "app" }));
    await context.close();
  }
}

export async function c4CheckStore(browser, theme) {
  const q = "tiktok.com/@bestdeals.tn.demo";
  {
    const { context, page } = await openWeb(browser, theme, `/check?q=${encodeURIComponent(q)}`);
    const report = page.getByTestId("store-report");
    await report.waitFor();
    await report.getByRole("button", { name: "Pourquoi ce niveau" }).click();
    await report.getByText("RÈGLE", { exact: true }).waitFor();
    await page.waitForTimeout(500);
    const tier = page.getByTestId("report-tier");
    const tags = report.getByText(/^1 × Produit différent$/).first();
    const rect = await anchored(page, tier, 14, async () => {
      const reportBox = await box(report);
      const t = await box(tier);
      const g = await box(tags);
      return { x: reportBox.x, y: t.y - 12, width: reportBox.width, height: g.y + g.height + 14 - (t.y - 12) };
    });
    await clipShot(page, outFile("c4-check-store", { theme }), rect);
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, `/check?q=${encodeURIComponent(q)}`);
    const why = page.getByText("Pourquoi ce niveau").first();
    await why.waitFor();
    await why.click();
    await page.getByText("RÈGLE", { exact: true }).first().waitFor();
    await appScrollTo(page, page.getByText("Vous décidez.").first(), 165);
    await phoneShot(page, outFile("c4-check-store", { theme, device: "app" }));
    await context.close();
  }
}

export async function c4StoreFacts(browser, theme) {
  {
    const { context, page } = await openWeb(browser, theme, "/stores/chic-store", { width: 930, height: 900 });
    const facts = page.getByTestId("store-facts");
    await facts.waitFor();
    const rect = await anchored(page, facts, 20, () => box(facts));
    await clipShot(page, outFile("c4-store-facts", { theme }), rect);
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, "/stores/chic-store");
    const facts = page.getByTestId("store-facts");
    await facts.waitFor();
    await appScrollTo(page, facts, 80);
    await phoneShot(page, outFile("c4-store-facts", { theme, device: "app" }));
    await context.close();
  }
}

const lookupAnswers = {};
function answerFor(key) {
  if (!lookupAnswers[key]) {
    let resolve;
    const promise = new Promise((r) => (resolve = r));
    lookupAnswers[key] = { promise, resolve };
  }
  return lookupAnswers[key];
}

async function lookupOnce(context, page, key, theme, trigger) {
  const holder = answerFor(key);
  if (theme === "light") {
    const waiting = page.waitForResponse(
      (r) => r.url().includes("/api/v1/lookup/phone") && r.request().method() === "POST",
      { timeout: 60000 },
    );
    await trigger();
    const res = await waiting;
    const headers = { ...res.headers() };
    for (const h of ["content-encoding", "content-length", "transfer-encoding"]) delete headers[h];
    holder.resolve({ status: res.status(), headers, body: await res.text() });
    return;
  }
  let timer;
  const kept = await Promise.race([
    holder.promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("the light run gave no lookup answer")), 120000);
    }),
  ]).finally(() => clearTimeout(timer));
  await context.route("**/api/v1/lookup/phone", (route) =>
    route.request().method() === "POST" ? route.fulfill(kept) : route.fallback(),
  );
  await trigger();
}

export async function c4BuyerReport(browser, theme) {
  const NUMBER = "29 510 107";
  {
    const { context, page } = await openWeb(browser, theme, "/check", { persona: "chic_owner", width: 930, height: 900 });
    const input = page.getByRole("combobox", { name: "Lien de boutique ou numéro" });
    await input.fill(NUMBER);
    await lookupOnce(context, page, "web", theme, () =>
      page.getByRole("button", { name: "Vérifier", exact: true }).click(),
    );
    const buyer = page.getByTestId("buyer-report");
    await buyer.waitFor();
    await page.getByTestId("watermark").waitFor({ state: "attached" });
    await settle(page, 900);
    const phone = page.getByTestId("phone-report");
    const foot = page.getByText(/^Rapport privé : /).last();
    await foot.waitFor();
    const rect = await anchored(page, phone, 16, async () => {
      const p = await box(phone);
      const f = await box(foot);
      return { x: p.x, y: p.y - 4, width: p.width, height: f.y + f.height + 18 - (p.y - 4) };
    });
    await clipShot(page, outFile("c4-buyer-report", { theme }), rect);
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, "/check", { persona: "chic_owner" });
    const input = page.getByTestId("verify-input");
    await input.waitFor();
    await input.fill(NUMBER);
    await lookupOnce(context, page, "app", theme, () => input.press("Enter"));
    const buyer = page.getByTestId("buyer-report");
    await buyer.waitFor();
    await settle(page, 900);
    await appScrollTo(page, page.getByText("RAPPORT ACHETEUR", { exact: true }).first(), 24);
    await phoneShot(page, outFile("c4-buyer-report", { theme, device: "app" }));
    await context.close();
  }
}

export async function c4CaseChecks(browser, theme) {
  const id = await montresClaimId();
  const { context, page } = await openWeb(browser, theme, `/moderation/claims?part=final_review`, { persona: "moderator" });
  await page.getByTestId("mod-claims-row").first().waitFor();
  await page.goto(`/moderation/claims/${id}`);
  await page.getByTestId("mod-claim-case").waitFor({ timeout: 30000 });
  await page.getByTestId("mod-claim-ai-checks").waitFor();
  await settle(page, 900);
  const panel = page.getByTestId("mod-claim-ai");
  const section = page.getByTestId("case-part-ai");
  const panelBox = await box(panel);
  await page.setViewportSize({ width: 1440, height: Math.ceil(panelBox.height + 150) });
  await page.waitForTimeout(500);
  const bar = page.getByTestId("mod-claim-decisions");
  const rect = await anchored(page, section, 12, async () => {
    const s = await box(section);
    const bb = await box(bar);
    return { x: s.x, y: s.y - 4, width: s.width, height: bb.y + bb.height + 4 - (s.y - 4) };
  });
  await clipShot(page, outFile("c4-case-checks", { theme }), rect);
  await context.close();
}

export async function c4AiModels(browser, theme) {
  const { context, page } = await openWeb(browser, theme, "/moderation/ai?part=models", { persona: "admin" });
  await page.getByTestId("ai-models-list").waitFor();
  await page.getByText("Type de réclamation").first().click();
  await page.getByTestId("ai-model").waitFor();
  await page.getByTestId("ai-model-tab-versions").click();
  await page.getByTestId("ai-versions").waitFor();
  await settle(page, 900);
  const versions = page.getByTestId("ai-versions");
  const v2 = page.getByTestId("ai-version").first();
  const HEIGHT = 492;
  await page.setViewportSize({ width: 1440, height: HEIGHT });
  await page.waitForTimeout(500);
  const v = await anchored(page, v2, 8, async () => {
    const col = await box(versions);
    const card = await box(v2);
    return { x: col.x - 4, y: card.y - 4, width: col.width + 8, height: card.height };
  });
  console.log("  versions:", await page.getByTestId("ai-version").count(), "retrain bar:", await page.getByTestId("ai-retrain").isVisible());
  await clipShot(page, outFile("c4-ai-models", { theme }), { x: v.x, y: 4, width: v.width, height: HEIGHT - 4 });
  await context.close();
}

export async function c4AiWatcher(browser, theme) {
  const { context, page } = await openWeb(browser, theme, "/moderation/ai?part=watcher", { persona: "admin" });
  const spike = page.getByTestId("ai-alert-row").filter({ hasText: "electro.bizerte.demo" }).first();
  await spike.waitFor();
  await spike.click();
  await page.getByText("electro.bizerte.demo").first().waitFor();
  await page.getByTestId("ai-alert").waitFor();
  await settle(page, 900);
  const split = page.getByTestId("ai-watcher-split");
  const rect = await anchored(page, split, 10, () => box(split));
  await clipShot(page, outFile("c4-ai-watcher", { theme }), rect);
  await context.close();
}

export async function c4Assistant(browser, theme) {
  const QUESTION = "kifech na3mel réclamation?";
  {
    const { context, page } = await openWeb(browser, theme, "/home");
    await page.getByRole("button", { name: "Assistant", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Assistant" });
    await panel.waitFor();
    const input = panel.getByRole("textbox", { name: /posez votre question/i });
    await input.fill(QUESTION);
    await input.press("Enter");
    await panel.locator("[data-role='assistant']").last().waitFor({ timeout: 30000 });
    await panel.locator("[data-slot='assistant-engine']").last().waitFor({ timeout: 30000 });
    await settle(page, 1200);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.waitForTimeout(400);
    await panel.screenshot({ path: outFile("c4-assistant", { theme }), animations: "disabled" });
    console.log(`  ${outFile("c4-assistant", { theme }).split(/[\\/]/).pop()}  panel`);
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, "/assistant");
    const input = page.getByPlaceholder(/posez votre question/i).first();
    await input.waitFor();
    await input.fill(QUESTION);
    await input.press("Enter");
    await page.getByText("Cette réponse vous a aidé ?").first().waitFor({ timeout: 30000 });
    await settle(page, 1200);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await appScrollToEnd(page, page.getByText("Cette réponse vous a aidé ?"));
    await phoneShot(page, outFile("c4-assistant", { theme, device: "app" }));
    await context.close();
  }
}


export const SHOTS = {
  "c4-public-dispute": c4PublicDispute,
  "c4-check-store": c4CheckStore,
  "c4-store-facts": c4StoreFacts,
  "c4-buyer-report": c4BuyerReport,
  "c4-case-checks": c4CaseChecks,
  "c4-ai-models": c4AiModels,
  "c4-ai-watcher": c4AiWatcher,
  "c4-assistant": c4Assistant,
};

async function main() {
  const wanted = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const names = wanted.length ? wanted : Object.keys(SHOTS);
  for (const n of names) if (!SHOTS[n]) throw new Error(`unknown shot ${n}; known: ${Object.keys(SHOTS).join(", ")}`);
  const browser = await chromium.launch();
  const failed = [];
  try {
    for (const name of names) {
      console.log(name);
      const results = await Promise.allSettled(["light", "dark"].map((theme) => SHOTS[name](browser, theme)));
      results.forEach((r, i) => {
        if (r.status === "rejected") {
          failed.push(`${name} (${i ? "dark" : "light"}): ${r.reason?.message ?? r.reason}`);
          console.error(`  FAILED ${i ? "dark" : "light"}: ${r.reason?.stack ?? r.reason}`);
        }
      });
    }
  } finally {
    await browser.close();
  }
  if (failed.length) {
    console.error(`\n${failed.length} failed:\n- ${failed.join("\n- ")}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && /shots-c4.mjs$/.test(process.argv[1])) await main();
