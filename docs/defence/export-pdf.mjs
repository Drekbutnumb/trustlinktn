import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../frontend/package.json"));
const { chromium } = require("@playwright/test");

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const theme = opt("--theme", "light");
const pngDir = opt("--png", null);
const out = join(here, theme === "light" ? "trustlinktn-defence.pdf" : `trustlinktn-defence-${theme}.pdf`);
const url = pathToFileURL(join(here, "index.html")).href;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await context.addInitScript((t) => { try { localStorage.setItem("tl-deck-theme", t); } catch { return; } }, theme);
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.deck && document.documentElement.classList.contains("ready"));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((img) => img.complete));
  const total = await page.evaluate(() => window.deck.state.total);
  if (pngDir) {
    mkdirSync(pngDir, { recursive: true });
    for (let i = 0; i < total; i += 1) {
      await page.evaluate((n) => window.deck.show(n, window.deck.maxes[n], "instant"), i);
      await page.waitForTimeout(1400);
      await page.screenshot({ path: join(pngDir, `s${String(i + 1).padStart(2, "0")}.png`) });
    }
  }
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => window.deck.printPrep());
  await page.waitForTimeout(400);
  await page.pdf({ path: out, width: "1920px", height: "1080px", printBackground: true, preferCSSPageSize: true });
  await page.evaluate(() => window.deck.printDone());
  const pages = (readFileSync(out, "latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  console.log(`Wrote ${out}: ${pages} pages for ${total} slides (${theme} theme)`);
  if (pages !== total) { console.error("Page count does not match the slide count."); process.exitCode = 1; }
  if (problems.length) { console.error(problems.join("\n")); process.exitCode = 1; }
} finally {
  await browser.close();
}
