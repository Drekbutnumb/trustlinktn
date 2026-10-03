// Visual comparison: how far is an app page from its approved drawing?
//
// Takes two screenshots at the same size and theme (the drawing from the preview server, the page
// from the running app), then writes them side by side plus a difference picture, so a reviewer
// looks at pictures instead of guessing.
//
//   pnpm visual-compare --drawing signin-desktop --app /sign-in
//   pnpm visual-compare --drawing home-desktop --app /home --persona buyer_amira --theme light --full
//   pnpm visual-compare --drawing home-desktop --app /home --persona chic_owner --props role=store
//   pnpm visual-compare --drawing home-desktop --app /home --persona buyer_amira --clip 0,0,240,900
//
// Needs, all already running: the drawing preview server (docs/design/preview/serve.py, :8765), the
// Next.js dev server (:3000) and, for --persona, the backend with the demo tools on (:8000).
// Run with --help for every flag. Output: frontend/visual-compare/<name>/ (git-ignored).
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const APP_ORIGIN = process.env.APP_ORIGIN ?? "http://127.0.0.1:3000";
const DRAWINGS_ORIGIN = process.env.DRAWINGS_ORIGIN ?? "http://127.0.0.1:8765";
const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";

const FRONTEND_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DESIGN_DIR = resolve(FRONTEND_DIR, "..", "docs", "design");
const PREVIEW_DIR = join(DESIGN_DIR, "preview");
const OUT_DIR = join(FRONTEND_DIR, "visual-compare");

/** Session marker of src/lib/auth/hint.ts (same as e2e/fixtures.ts). */
const SESSION_HINT_KEY = "tl_session_hint";
const GAP = 16;

const USAGE = `Usage: pnpm visual-compare --drawing <name> --app <path|url> [options]

  --drawing <name>      drawing in docs/design, without ".dc.html" (e.g. signin-desktop)
  --app <path|url>      app page: a path on ${APP_ORIGIN} (e.g. /sign-in) or a full URL
  --props k=v,k=v       other drawing props (enum props only), e.g. role=store,screen=sms
  --theme dark|light    sets BOTH sides (drawing prop "mode" + app "tl-theme"); default dark
  --persona <key>       sign in as a demo persona first (GET ${API_ORIGIN}/api/v1/dev/personas)
  --size WxH            viewport of both sides; default 1440x900
  --full                full-page screenshots (side-by-side and diff use the common top-left size)
  --clip x,y,w,h        compare only that rectangle (CSS px, e.g. the left menu)
  --wait <ms>           extra wait after the page settled; default 1500
  --threshold <0-255>   largest per-channel difference still counted as equal; default 8
  --name <folder>       output folder name in frontend/visual-compare/; default <drawing>-<theme>`;

class UserError extends Error {}

const firstLine = (text) => String(text).split("\n")[0];

// ---------------------------------------------------------------------------------------------
// Arguments

function parseCli() {
  let values;
  try {
    ({ values } = parseArgs({
      strict: true,
      allowPositionals: false,
      options: {
        drawing: { type: "string" },
        app: { type: "string" },
        props: { type: "string" },
        theme: { type: "string" },
        persona: { type: "string" },
        size: { type: "string" },
        full: { type: "boolean" },
        clip: { type: "string" },
        wait: { type: "string" },
        threshold: { type: "string" },
        name: { type: "string" },
        help: { type: "boolean" },
      },
    }));
  } catch (err) {
    throw new UserError(`${firstLine(err.message)}\n\n${USAGE}`);
  }
  if (values.help) return { help: true };
  if (!values.drawing || !values.app) {
    throw new UserError(`--drawing and --app are required.\n\n${USAGE}`);
  }
  if (!/^[A-Za-z0-9_-]+$/.test(values.drawing)) {
    throw new UserError(`--drawing "${values.drawing}": use the file name without ".dc.html".`);
  }

  const theme = values.theme ?? "dark";
  if (theme !== "dark" && theme !== "light") {
    throw new UserError(`--theme must be dark or light, got "${theme}".`);
  }

  const sizeMatch = /^(\d{2,5})x(\d{2,5})$/.exec(values.size ?? "1440x900");
  if (!sizeMatch) throw new UserError(`--size must look like 1440x900, got "${values.size}".`);
  const viewport = { width: Number(sizeMatch[1]), height: Number(sizeMatch[2]) };

  let clip = null;
  if (values.clip !== undefined) {
    // Commas or spaces: PowerShell turns an unquoted 1,2,3,4 into a list that pnpm joins with spaces.
    const parts = values.clip
      .trim()
      .split(/[,\s]+/)
      .map(Number);
    if (
      parts.length !== 4 ||
      parts.some((p) => !Number.isFinite(p) || p < 0) ||
      parts[2] <= 0 ||
      parts[3] <= 0
    ) {
      throw new UserError(
        `--clip must be x,y,width,height (positive numbers), got "${values.clip}".`,
      );
    }
    clip = { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
  }

  const wait = Number(values.wait ?? 1500);
  if (!Number.isInteger(wait) || wait < 0) {
    throw new UserError(`--wait must be a number of milliseconds, got "${values.wait}".`);
  }
  const threshold = Number(values.threshold ?? 8);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 255) {
    throw new UserError(`--threshold must be between 0 and 255, got "${values.threshold}".`);
  }

  const props = {};
  for (const pair of (values.props ?? "").split(/[,\s]+/).filter(Boolean)) {
    const eq = pair.indexOf("=");
    const key = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (eq < 1 || !value || !/^[A-Za-z0-9_]+$/.test(key)) {
      throw new UserError(`--props must look like key=value,key=value, got "${values.props}".`);
    }
    if (key === "mode") throw new UserError("Use --theme instead of --props mode=...");
    props[key] = value;
  }

  const name = values.name ?? `${values.drawing}-${theme}`;
  if (!/^[A-Za-z0-9._-]+$/.test(name) || name.startsWith(".")) {
    throw new UserError(`--name "${name}": use letters, digits, "-", "_" and "." only.`);
  }

  const appUrl = /^https?:\/\//i.test(values.app)
    ? values.app
    : `${APP_ORIGIN}${values.app.startsWith("/") ? "" : "/"}${values.app}`;

  return {
    help: false,
    drawing: values.drawing,
    appUrl,
    props,
    theme,
    persona: values.persona ?? null,
    viewport,
    full: Boolean(values.full),
    clip,
    wait,
    threshold,
    name,
  };
}

// ---------------------------------------------------------------------------------------------
// Drawing: source, props, temporary copy next to the preview runtime

function listDrawings() {
  return readdirSync(DESIGN_DIR)
    .filter((f) => f.endsWith(".dc.html"))
    .map((f) => f.slice(0, -".dc.html".length))
    .sort();
}

function readDrawing(name) {
  const file = join(DESIGN_DIR, `${name}.dc.html`);
  if (!existsSync(file)) {
    throw new UserError(
      `drawing "${name}" not found: ${file} does not exist.\nDrawings: ${listDrawings().join(", ")}`,
    );
  }
  return readFileSync(file, "utf8");
}

/** The `data-props` JSON of the drawing's script tag, and a way to rewrite the enum defaults. */
function applyProps(html, name, wanted) {
  const tag = /<script[^>]*\bdata-dc-script\b[^>]*\bdata-props='([^']*)'/.exec(html);
  if (!tag) {
    if (Object.keys(wanted).length > 0) {
      throw new UserError(`drawing "${name}" has no data-props: it has no props to change.`);
    }
    return { html, schema: {} };
  }
  const schema = JSON.parse(tag[1]);
  const enums = Object.keys(schema).filter((k) => schema[k]?.editor === "enum");
  let attr = tag[1];
  for (const [key, value] of Object.entries(wanted)) {
    const def = schema[key];
    if (!def || def.editor !== "enum") {
      const list = enums.map((k) => `${k} (${schema[k].options.join("|")})`).join(", ");
      throw new UserError(`drawing "${name}" has no prop "${key}". Its props: ${list || "none"}`);
    }
    if (!def.options.includes(value)) {
      throw new UserError(
        `prop "${key}" of "${name}" cannot be "${value}". Options: ${def.options.join("|")}`,
      );
    }
    const re = new RegExp(`("${key}":\\{"editor":"enum","default":")[^"]*(")`);
    if (!re.test(attr)) {
      throw new UserError(
        `could not rewrite the default of "${key}" in ${name}.dc.html (unexpected data-props).`,
      );
    }
    attr = attr.replace(re, (_, before, after) => `${before}${value}${after}`);
  }
  return { html: html.replace(tag[0], () => tag[0].replace(tag[1], () => attr)), schema };
}

// ---------------------------------------------------------------------------------------------
// Servers

async function requireServer(url, what, howToStart) {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch (err) {
    // Next's dev server compiles a page on its first request: slow is not down.
    if (err?.name === "TimeoutError") return null;
    const why = err?.cause?.code ?? err?.message ?? String(err);
    throw new UserError(`${what} is down: ${url} is unreachable (${why}). ${howToStart}`);
  }
}

// ---------------------------------------------------------------------------------------------
// Screenshots

function contextOptions(cfg) {
  return {
    viewport: cfg.viewport,
    colorScheme: cfg.theme,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    locale: "fr-FR",
  };
}

/** Walks down the page once so lazy and in-view content exists, then back to the top. */
async function walkDown(page) {
  await page.evaluate(async () => {
    const step = Math.max(200, window.innerHeight / 2);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 100));
    }
    window.scrollTo(0, 0);
  });
}

async function settleAndShoot(page, cfg) {
  if (cfg.full || cfg.clip) await walkDown(page);
  await page.waitForTimeout(cfg.wait);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  try {
    return await page.screenshot({
      type: "png",
      fullPage: cfg.full || Boolean(cfg.clip),
      clip: cfg.clip ?? undefined,
      animations: "disabled",
      caret: "hide",
    });
  } catch (err) {
    throw new UserError(`screenshot failed (${page.url()}): ${firstLine(err.message)}`);
  }
}

async function shootDrawing(browser, cfg, url) {
  const context = await browser.newContext(contextOptions(cfg));
  const page = await context.newPage();
  let response;
  try {
    response = await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
  } catch (err) {
    throw new UserError(`the drawing page ${url} did not load: ${firstLine(err.message)}`);
  }
  if (!response || !response.ok()) {
    throw new UserError(`the drawing page ${url} answered ${response?.status()}.`);
  }
  try {
    // The runtime replaces <x-dc> by the drawing; React comes from cdn.jsdelivr.net.
    await page.waitForFunction(
      () =>
        !document.querySelector("x-dc") &&
        [...document.body.children].some(
          (el) => el.tagName !== "SCRIPT" && el.getBoundingClientRect().height > 0,
        ),
      null,
      { timeout: 20_000 },
    );
  } catch {
    throw new UserError(
      `the drawing did not render in 20 s (${url}). Its runtime loads React from cdn.jsdelivr.net: check the internet connection.`,
    );
  }
  const png = await settleAndShoot(page, cfg);
  await context.close();
  return png;
}

async function signIn(context, persona) {
  let res;
  try {
    res = await context.request.post(`${APP_ORIGIN}/api/v1/dev/login-as`, {
      data: { key: persona },
      headers: { "X-Client-Type": "web" },
      timeout: 20_000,
    });
  } catch (err) {
    throw new UserError(`sign-in as persona "${persona}" failed: ${firstLine(err.message)}`);
  }
  if (res.status() !== 200) {
    const body = (await res.text()).slice(0, 200);
    throw new UserError(
      `sign-in as persona "${persona}" failed: POST ${APP_ORIGIN}/api/v1/dev/login-as answered ` +
        `${res.status()} (${body}). Persona keys: GET ${API_ORIGIN}/api/v1/dev/personas ` +
        "(needs the backend with the demo tools on).",
    );
  }
  // The refresh cookie is in this context; the marker tells the app to restore the session.
  await context.addInitScript((key) => {
    if (window.sessionStorage.getItem("vc-session-marker") === "1") return;
    window.sessionStorage.setItem("vc-session-marker", "1");
    window.localStorage.setItem(key, "1");
  }, SESSION_HINT_KEY);
}

async function shootApp(browser, cfg, notes) {
  const context = await browser.newContext(contextOptions(cfg));
  await context.addInitScript((theme) => {
    try {
      localStorage.setItem("tl-theme", theme);
    } catch {}
  }, cfg.theme);
  if (cfg.persona) await signIn(context, cfg.persona);
  const page = await context.newPage();
  let response;
  try {
    response = await page.goto(cfg.appUrl, { waitUntil: "networkidle", timeout: 45_000 });
  } catch (err) {
    throw new UserError(`the app page ${cfg.appUrl} did not load: ${firstLine(err.message)}`);
  }
  if (response && response.status() >= 400) {
    notes.push(`the app page answered ${response.status()}: the picture shows that error page`);
  }
  // Next's dev-mode indicator is not part of the page.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  const requested = new URL(cfg.appUrl);
  const landed = new URL(page.url());
  if (landed.pathname.replace(/\/$/, "") !== requested.pathname.replace(/\/$/, "")) {
    notes.push(`the app redirected ${requested.pathname} -> ${landed.pathname}${landed.search}`);
  }
  const png = await settleAndShoot(page, cfg);
  const appTheme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  if (appTheme !== cfg.theme) {
    notes.push(`the app shows data-theme=${appTheme}, not ${cfg.theme}`);
  }
  await context.close();
  return png;
}

// ---------------------------------------------------------------------------------------------
// Side by side + difference picture, computed in a page with a canvas (no image package)

/** Runs inside the browser. Both PNGs are cropped to their common top-left area first. */
async function composeInPage({ drawing, app, threshold, gap }) {
  const load = (b64) =>
    new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => fail(new Error("a screenshot could not be decoded"));
      img.src = `data:image/png;base64,${b64}`;
    });
  const [imgD, imgA] = await Promise.all([load(drawing), load(app)]);
  const w = Math.min(imgD.naturalWidth, imgA.naturalWidth);
  const h = Math.min(imgD.naturalHeight, imgA.naturalHeight);
  const canvas = (cw, ch) => {
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    return c;
  };
  const pixels = (img) => {
    const c = canvas(w, h);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const d = pixels(imgD);
  const a = pixels(imgA);

  const total = w * h;
  const mark = new Uint8Array(total);
  const out = new Uint8ClampedArray(total * 4);
  let differ = 0;
  for (let p = 0, i = 0; p < total; p++, i += 4) {
    const delta = Math.max(
      Math.abs(d[i] - a[i]),
      Math.abs(d[i + 1] - a[i + 1]),
      Math.abs(d[i + 2] - a[i + 2]),
    );
    if (delta > threshold) {
      mark[p] = 1;
      differ++;
    }
    // Faded copy of the app shot: 30 % of the colour over white.
    out[i] = 255 - (255 - a[i]) * 0.3;
    out[i + 1] = 255 - (255 - a[i + 1]) * 0.3;
    out[i + 2] = 255 - (255 - a[i + 2]) * 0.3;
    out[i + 3] = 255;
  }
  // A light red halo (1 px) makes thin differences visible, then the differing pixels in red.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mark[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || mark[ny * w + nx]) continue;
          const j = (ny * w + nx) * 4;
          out[j] = out[j] * 0.5 + 255 * 0.5;
          out[j + 1] = out[j + 1] * 0.5 + 90 * 0.5;
          out[j + 2] = out[j + 2] * 0.5 + 90 * 0.5;
        }
      }
    }
  }
  for (let p = 0; p < total; p++) {
    if (!mark[p]) continue;
    out[p * 4] = 255;
    out[p * 4 + 1] = 0;
    out[p * 4 + 2] = 0;
  }
  const diffCanvas = canvas(w, h);
  diffCanvas.getContext("2d").putImageData(new ImageData(out, w, h), 0, 0);

  const sideCanvas = canvas(w * 2 + gap, h);
  const sideCtx = sideCanvas.getContext("2d");
  sideCtx.fillStyle = "#808080";
  sideCtx.fillRect(0, 0, sideCanvas.width, h);
  sideCtx.drawImage(imgD, 0, 0, w, h, 0, 0, w, h);
  sideCtx.drawImage(imgA, 0, 0, w, h, w + gap, 0, w, h);

  const b64 = (c) => c.toDataURL("image/png").split(",")[1];
  return {
    width: w,
    height: h,
    differ,
    drawingSize: [imgD.naturalWidth, imgD.naturalHeight],
    appSize: [imgA.naturalWidth, imgA.naturalHeight],
    side: b64(sideCanvas),
    diff: b64(diffCanvas),
  };
}

// ---------------------------------------------------------------------------------------------

async function main() {
  const cfg = parseCli();
  if (cfg.help) {
    console.log(USAGE);
    return;
  }
  const notes = [];

  const source = readDrawing(cfg.drawing);
  const wanted = { ...cfg.props };
  const probe = applyProps(source, cfg.drawing, {});
  if (probe.schema.mode?.editor === "enum") wanted.mode = cfg.theme;
  else notes.push(`drawing "${cfg.drawing}" has no "mode" prop: the theme applies to the app only`);
  const { html, schema } = applyProps(source, cfg.drawing, wanted);

  const preview = schema.$preview;
  if (preview && preview.width !== cfg.viewport.width) {
    notes.push(
      `the drawing is drawn ${preview.width}x${preview.height} but you compare at ` +
        `${cfg.viewport.width}x${cfg.viewport.height} (use --size ${preview.width}x${cfg.viewport.height})`,
    );
  } else if (preview && !cfg.full && !cfg.clip && preview.height > cfg.viewport.height) {
    notes.push(
      `the drawing is ${preview.height} px tall: only the first ${cfg.viewport.height} px are compared (--full for all)`,
    );
  }

  if (!existsSync(join(PREVIEW_DIR, "support.js"))) {
    throw new UserError(
      `${join(PREVIEW_DIR, "support.js")} not found: the drawings cannot render.`,
    );
  }
  const support = await requireServer(
    `${DRAWINGS_ORIGIN}/support.js`,
    "the drawing preview server",
    "Start it: `uv run --no-project python docs/design/preview/serve.py` (port 8765).",
  );
  if (support && !support.ok) {
    throw new UserError(`the drawing preview server answered ${support.status} for /support.js.`);
  }
  await requireServer(
    cfg.appUrl,
    "the app (Next.js dev server)",
    "Start it: `cd frontend && pnpm dev` (port 3000, use 127.0.0.1).",
  );

  // A copy with the wanted defaults, next to the runtime (any *.html there is git-ignored).
  const copyName = `_visual-compare-${process.pid}.html`;
  const copyPath = join(PREVIEW_DIR, copyName);
  writeFileSync(copyPath, html, "utf8");

  let browser;
  try {
    try {
      browser = await chromium.launch();
    } catch (err) {
      throw new UserError(
        `Playwright Chromium could not start: ${firstLine(err.message)}\nInstall it: pnpm exec playwright install chromium`,
      );
    }
    const [drawingPng, appPng] = await Promise.all([
      shootDrawing(browser, cfg, `${DRAWINGS_ORIGIN}/${copyName}`),
      shootApp(browser, cfg, notes),
    ]);

    const composer = await (await browser.newContext()).newPage();
    let result;
    try {
      result = await composer.evaluate(composeInPage, {
        drawing: drawingPng.toString("base64"),
        app: appPng.toString("base64"),
        threshold: cfg.threshold,
        gap: GAP,
      });
    } catch (err) {
      throw new UserError(`could not build the comparison pictures: ${firstLine(err.message)}`);
    }

    const folder = join(OUT_DIR, cfg.name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "drawing.png"), drawingPng);
    writeFileSync(join(folder, "app.png"), appPng);
    writeFileSync(join(folder, "side-by-side.png"), Buffer.from(result.side, "base64"));
    writeFileSync(join(folder, "diff.png"), Buffer.from(result.diff, "base64"));

    const [dw, dh] = result.drawingSize;
    const [aw, ah] = result.appSize;
    if (dw !== aw || dh !== ah) {
      notes.push(
        `sizes differ: drawing ${dw}x${dh}, app ${aw}x${ah}; side-by-side and diff use the common ` +
          `top-left ${result.width}x${result.height} (drawing.png and app.png are untouched)`,
      );
    }
    const percent = (result.differ / (result.width * result.height)) * 100;
    const shown = result.differ > 0 && percent < 0.01 ? "<0.01" : percent.toFixed(2);
    for (const note of notes) console.error(`note: ${note}`);
    console.log(`${cfg.name}: ${result.differ} px differ (${shown}%) -> ${folder}`);
  } finally {
    await browser?.close();
    rmSync(copyPath, { force: true });
  }
}

try {
  await main();
} catch (err) {
  if (err instanceof UserError) {
    console.error(`visual-compare: ${err.message}`);
  } else {
    console.error(`visual-compare: unexpected error: ${err?.stack ?? err}`);
  }
  process.exitCode = 1;
}
