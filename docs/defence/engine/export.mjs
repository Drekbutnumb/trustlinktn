import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../../frontend/package.json"));
const { chromium } = require("@playwright/test");

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const target = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--theme" && args[args.indexOf(a) - 1] !== "--png" && args[args.indexOf(a) - 1] !== "--out");
if (!target) {
  console.error("usage: node engine/export.mjs <deck folder> [--theme <name>] [--png <dir>] [--out <file.pdf>]");
  process.exit(2);
}
let folder = resolve(target);
let file = folder;
if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
else folder = dirname(file);
if (!existsSync(file)) { console.error(`not found: ${file}`); process.exit(2); }
const theme = flag("--theme", null);
const pngDir = flag("--png", null);
const name = basename(folder);
const out = flag("--out", join(folder, theme ? `${name}-${theme}.pdf` : `${name}.pdf`));
const url = `${pathToFileURL(file).href}?export${theme ? `&theme=${encodeURIComponent(theme)}` : ""}`;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce", deviceScaleFactor: 1 });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") problems.push(`console error: ${m.text()}`); });
  page.on("requestfailed", (r) => { if (r.resourceType() === "media") return; problems.push(`request failed: ${r.url()}`); });
  await page.goto(url);
  await page.waitForFunction(() => window.DeckProbe && window.DeckProbe.count() > 0, null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((img) => img.complete), null, { timeout: 60000 });
  await page.evaluate(() => Promise.all([...document.images].map((img) => (img.decode ? img.decode().catch(() => null) : null))));
  await page.evaluate(() => Promise.race([window.DeckProbe.settled(), new Promise((r) => setTimeout(r, 10000))]));
  const total = await page.evaluate(() => window.DeckProbe.count());
  const usedTheme = await page.evaluate(() => document.documentElement.dataset.theme || "");
  if (pngDir) {
    mkdirSync(pngDir, { recursive: true });
    for (let i = 0; i < total; i += 1) {
      await page.evaluate((n) => window.DeckProbe.go(n), i);
      await page.evaluate(() => Promise.race([window.DeckProbe.settled(), new Promise((r) => setTimeout(r, 10000))]));
      const off = await page.evaluate((n) => Math.round(document.querySelectorAll('[aria-roledescription="slide"]')[n].getBoundingClientRect().top), i);
      await page.screenshot({ path: join(pngDir, `${String(i + 1).padStart(2, "0")}.png`), clip: { x: 0, y: Math.max(0, off), width: 1920, height: 1080 } });
    }
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path: out, width: "1920px", height: "1080px", printBackground: true, preferCSSPageSize: true });
  const pages = (readFileSync(out, "latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  console.log(`Wrote ${out}: ${pages} pages for ${total} slides${usedTheme ? ` (theme ${usedTheme})` : ""}${pngDir ? `, PNGs in ${pngDir}` : ""}`);
  if (pages !== total) { console.error("Page count does not match the slide count."); process.exitCode = 1; }
  if (problems.length) { console.error([...new Set(problems)].join("\n")); process.exitCode = 1; }
} finally {
  await browser.close();
}
