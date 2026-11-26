import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const FRONTEND_DIR = process.env.FRONTEND_DIR || "/home/who/code/trustlinktn/frontend";
const BAD_TEXTS = [
  "Application error",
  "Unhandled Runtime Error",
  "Internal Server Error",
  "This page could not be found",
  "Erreur inattendue",
  "Une erreur est survenue",
];

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

const cut = (text) => String(text).slice(0, 300);

let input;
try {
  input = JSON.parse(readFileSync(process.argv[2], "utf8"));
} catch (error) {
  fail(`cannot read input file: ${error.message}`);
}
if (!input || !Array.isArray(input.steps) || typeof input.screenshotDir !== "string") {
  fail("invalid input: need steps array and screenshotDir");
}
const timeoutMs = Number(input.timeoutMs) > 0 ? Number(input.timeoutMs) : 30000;
const idleMs = Number(input.idleMs) > 0 ? Number(input.idleMs) : 10000;

let chromium;
try {
  const require = createRequire(path.join(FRONTEND_DIR, "package.json"));
  ({ chromium } = require("@playwright/test"));
} catch (error) {
  fail(`cannot load playwright: ${error.message}`);
}

try {
  mkdirSync(input.screenshotDir, { recursive: true });
} catch (error) {
  fail(`cannot create screenshot dir: ${error.message}`);
}

let browser;
try {
  browser = await chromium.launch({ headless: true });
} catch (error) {
  fail(`cannot launch browser: ${error.message.split("\n")[0]}`);
}

const started = new Date();
const results = [];

try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    locale: "fr-FR",
  });
  for (const step of input.steps) {
    const t0 = Date.now();
    const safeId = String(step.id).replace(/[^a-zA-Z0-9_-]/g, "_");
    const screenshot = path.join(input.screenshotDir, `${safeId}.png`);
    const consoleErrors = [];
    const pageErrors = [];
    let status = null;
    let finalUrl = null;
    let reason = null;
    let page;
    try {
      page = await context.newPage();
      page.on("console", (msg) => {
        if (msg.type() === "error" && consoleErrors.length < 10) consoleErrors.push(cut(msg.text()));
      });
      page.on("pageerror", (err) => {
        if (pageErrors.length < 10) pageErrors.push(cut(err && err.message ? err.message : err));
      });
      let response = null;
      try {
        response = await page.goto(step.url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      } catch (error) {
        reason = /timeout/i.test(error.message) ? "timeout" : `navigation failed: ${cut(error.message.split("\n")[0])}`;
      }
      if (!reason) {
        try {
          await page.waitForLoadState("networkidle", { timeout: idleMs });
        } catch {
          void 0;
        }
        status = response ? response.status() : null;
        finalUrl = page.url();
        let body = "";
        try {
          body = await page.locator("body").innerText({ timeout: 10000 });
        } catch {
          body = "";
        }
        const bad = BAD_TEXTS.find((text) => body.includes(text));
        if (status !== null && status >= 400) reason = `HTTP ${status}`;
        else if (bad) reason = `error text on page: ${bad}`;
        else if (typeof step.expect === "string" && step.expect !== "" && !body.includes(step.expect))
          reason = `text missing: ${step.expect}`;
        else if (pageErrors.length) reason = `page error: ${pageErrors[0]}`;
      } else {
        finalUrl = page.url();
      }
      try {
        await page.screenshot({ path: screenshot, fullPage: true });
      } catch {
        void 0;
      }
    } catch (error) {
      reason = reason || `step error: ${cut(error.message.split("\n")[0])}`;
    } finally {
      if (page) await page.close().catch(() => {});
    }
    results.push({
      id: step.id,
      label: step.label,
      ok: reason === null,
      status,
      finalUrl,
      reason,
      consoleErrors,
      pageErrors,
      ms: Date.now() - t0,
      screenshot,
    });
  }
} finally {
  await browser.close().catch(() => {});
}

const output = {
  ok: results.every((result) => result.ok),
  started: started.toISOString(),
  seconds: Math.round((Date.now() - started.getTime()) / 100) / 10,
  results,
};
process.stdout.write(`${JSON.stringify(output)}\n`);
