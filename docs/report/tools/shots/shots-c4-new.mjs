import { API, chromium, outFile, settle, webPage } from "./lib.mjs";

const SCORE_CLAIM = "01a15722-a2ae-7969-8f87-a9662def36de";

async function loginToken(persona) {
  const res = await fetch(`${API}/api/v1/dev/login-as`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Client-Type": "web" },
    body: JSON.stringify({ key: persona }),
  });
  if (!res.ok) throw new Error(`login-as ${persona}: ${res.status}`);
  return (await res.json()).access_token;
}

async function claimOf(id) {
  const bearer = await loginToken("moderator");
  const res = await fetch(`${API}/api/v1/moderation/claims/${id}`, {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) throw new Error(`claim ${id}: ${res.status}`);
  return res.json();
}

async function box(locator) {
  const b = await locator.first().boundingBox();
  if (!b) throw new Error("element has no box");
  return b;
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

export async function c4ScoreGroups(browser, theme) {
  const found = await claimOf(SCORE_CLAIM);
  if (!/goldphones/i.test(JSON.stringify(found.target ?? {}))) {
    throw new Error("the score claim does not target Gold Phones Ariana in this seed");
  }
  const { context, page } = await webPage(browser, { theme, persona: "moderator" });
  await page.goto(`/moderation/claims/${SCORE_CLAIM}`);
  await page.getByTestId("mod-claim-case").waitFor({ timeout: 30000 });
  const score = page.getByTestId("mod-claim-score");
  await score.waitFor({ timeout: 30000 });
  await page.getByTestId("score-held").waitFor();
  await page.getByTestId("score-reason").first().waitFor();
  await settle(page, 900);
  const panel = await box(score);
  await page.setViewportSize({ width: 1440, height: Math.ceil(panel.height + 200) });
  await page.waitForTimeout(500);
  const groups = page.getByTestId("score-groups");
  const rect = await stable(page, async () => {
    await score.first().evaluate((el) => {
      const r = el.getBoundingClientRect();
      window.scrollBy(0, r.top - 12);
    });
    await page.waitForTimeout(150);
    const s = await box(score);
    const g = await box(groups);
    return { x: s.x, y: s.y - 4, width: s.width, height: g.y + g.height + 18 - (s.y - 4) };
  });
  await clipShot(page, outFile("c4-score-groups", { theme }), rect);
  await context.close();
}

export const SHOTS = {
  "c4-score-groups": c4ScoreGroups,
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

if (process.argv[1] && /shots-c4-new\.mjs$/.test(process.argv[1])) await main();
