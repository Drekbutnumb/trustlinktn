// Prints the defence slides (index.html, one 1920 x 1080 page per slide) to trustlinktn-defence.pdf,
// with Playwright's Chromium from the frontend. Run from anywhere: node docs/defence/export-pdf.mjs
// Optional: --png <folder> also saves every slide as a PNG (for a quick look or a thumbnail sheet).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../frontend/package.json"));
const { chromium } = require("@playwright/test");

const pngDir = process.argv.includes("--png") ? process.argv[process.argv.indexOf("--png") + 1] : null;
const url = pathToFileURL(join(here, "index.html")).href;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
  const total = await page.locator(".slide").count();
  if (pngDir) {
    mkdirSync(pngDir, { recursive: true });
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (let i = 1; i <= total; i += 1) {
      await page.evaluate((n) => { location.hash = `#${n}`; }, i);
      await page.waitForTimeout(60);
      await page.screenshot({ path: join(pngDir, `s${String(i).padStart(2, "0")}.png`) });
    }
  }
  await page.emulateMedia({ media: "print" });
  const out = join(here, "trustlinktn-defence.pdf");
  await page.pdf({ path: out, width: "1920px", height: "1080px", printBackground: true });
  console.log(`Wrote ${out} (${total} slides)`);
} finally {
  await browser.close();
}
