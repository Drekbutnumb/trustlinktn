import { createRequire } from "node:module";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../../frontend/package.json"));
const { chromium } = require("@playwright/test");

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const target = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--theme" && args[args.indexOf(a) - 1] !== "--sizes" && args[args.indexOf(a) - 1] !== "--slides" && args[args.indexOf(a) - 1] !== "--out");
if (!target) {
  console.error("usage: node engine/check.mjs <deck folder or index.html> [--theme all|<name>] [--sizes 1920x1080,1366x768,1280x720] [--slides 3,7-9] [--out report.json]");
  process.exit(2);
}
let file = resolve(target);
if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
if (!existsSync(file)) { console.error(`not found: ${file}`); process.exit(2); }
const themeArg = flag("--theme", "all");
const sizes = flag("--sizes", "1920x1080,1366x768,1280x720").split(",").map((s) => s.trim().split("x").map(Number)).filter((p) => p.length === 2 && p.every((n) => n > 0));
const slidesArg = flag("--slides", null);
const outFile = flag("--out", null);
const url = pathToFileURL(file).href;

function wanted(count) {
  if (!slidesArg) return [...Array(count).keys()];
  const set = new Set();
  slidesArg.split(",").forEach((p) => {
    const m = /^(\d+)(?:-(\d+))?$/.exec(p.trim());
    if (!m) return;
    const a = +m[1];
    const b = m[2] ? +m[2] : a;
    for (let k = a; k <= b; k += 1) if (k >= 1 && k <= count) set.add(k - 1);
  });
  return [...set].sort((x, y) => x - y);
}

const found = new Map();
const pageProblems = [];
let checked = 0;

function record(slide, info, p, where) {
  const key = `${slide}|${p.selector}|${p.problem}`;
  if (!found.has(key)) found.set(key, { slide, id: info.id || "", title: info.title || "", selector: p.selector, problem: p.problem, detail: p.detail, where: [] });
  found.get(key).where.push(where);
}

const browser = await chromium.launch();
try {
  for (const [vw, vh] of sizes) {
    const context = await browser.newContext({ viewport: { width: vw, height: vh }, reducedMotion: "reduce", deviceScaleFactor: 1 });
    const page = await context.newPage();
    const sizeTag = `${vw}x${vh}`;
    page.on("pageerror", (e) => pageProblems.push(`${sizeTag}: page error: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") pageProblems.push(`${sizeTag}: console error: ${m.text()}`); });
    page.on("requestfailed", (r) => { if (r.resourceType() === "media") return; pageProblems.push(`${sizeTag}: request failed: ${r.url()} (${r.failure() && r.failure().errorText})`); });
    page.on("response", (r) => { if (r.status() >= 400) pageProblems.push(`${sizeTag}: HTTP ${r.status()}: ${r.url()}`); });
    await page.goto(url);
    await page.waitForFunction(() => window.DeckProbe && window.DeckProbe.count() > 0, null, { timeout: 30000 });
    await page.addScriptTag({ path: join(here, "audit.js") });
    await page.evaluate(() => Promise.race([window.DeckProbe.settled(), new Promise((r) => setTimeout(r, 10000))]));
    const count = await page.evaluate(() => window.DeckProbe.count());
    const declared = await page.evaluate(() => (window.DeckProbe.themes ? window.DeckProbe.themes() : null));
    let themes = declared && declared.length ? declared : [null];
    if (themeArg !== "all") themes = themes.includes(themeArg) ? [themeArg] : [themeArg];
    const list = wanted(count);
    for (const theme of themes) {
      if (theme) await page.evaluate((t) => { if (window.DeckProbe.setTheme) window.DeckProbe.setTheme(t); }, theme);
      for (const i of list) {
        await page.evaluate((n) => window.DeckProbe.go(n), i);
        await page.evaluate(() => Promise.race([window.DeckProbe.settled(), new Promise((r) => setTimeout(r, 10000))]));
        const result = await page.evaluate((n) => {
          const P = window.DeckProbe;
          const root = (P.root && P.root()) || document.querySelector(".slide.current") || document.querySelector('[aria-roledescription="slide"][aria-hidden="false"]');
          const info = P.info ? P.info(n) : { id: root && root.id, title: root && (root.dataset.label || root.getAttribute("aria-label")) };
          if (!root) return { info, problems: [{ selector: "(deck)", problem: "no current slide element found", detail: "" }] };
          return { info, problems: window.DeckAudit(root, { safe: 48 }).map((p) => ({ selector: p.selector, problem: p.problem, detail: p.detail })) };
        }, i);
        checked += 1;
        result.problems.forEach((p) => record(i + 1, result.info, p, `${sizeTag}${theme ? " " + theme : ""}`));
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}

const rows = [...found.values()].sort((a, b) => a.slide - b.slide || a.selector.localeCompare(b.selector));
const lines = [];
let lastSlide = 0;
rows.forEach((r) => {
  if (r.slide !== lastSlide) { lines.push(`\nSlide ${r.slide}${r.id ? ` · ${r.id}` : ""}${r.title ? ` · ${r.title}` : ""}`); lastSlide = r.slide; }
  lines.push(`  ${r.selector}\n    ${r.problem}${r.detail ? ` — ${r.detail}` : ""}\n    [${[...new Set(r.where)].join(", ")}]`);
});
if (pageProblems.length) { lines.push("\nPage problems"); [...new Set(pageProblems)].forEach((p) => lines.push(`  ${p}`)); }
const total = rows.length + new Set(pageProblems).size;
console.log(`${basename(dirname(file))}: ${checked} slide renders checked (${sizes.map((s) => s.join("x")).join(", ")}; themes ${themeArg})`);
if (lines.length) console.log(lines.join("\n"));
console.log(`\n${total === 0 ? "OK — nothing cut off, nothing overlapping, every image loaded." : `${total} problem${total > 1 ? "s" : ""} found.`}`);
if (outFile) writeFileSync(outFile, JSON.stringify({ file, checked, problems: rows, pageProblems: [...new Set(pageProblems)] }, null, 2));
process.exit(total === 0 ? 0 : 1);
