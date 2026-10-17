// Shared helpers of the backup video (see README.md in this folder).
//
// A scene file exports `scene` ({ num, slug, title, line, persona?, mode?, run(stage) }) and can be run alone
// (`node 01-store-check.mjs`); `record-all.mjs` runs them all. `recordScene()` below opens a browser, signs the
// persona in, draws the cursor, records the page, then cuts and encodes "title card + the recording" into
// `data/demo-video/NN-slug.mp4` with ffmpeg.
import { chromium, request as playwrightRequest } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, "../../..");
export const OUT = process.env.DEMO_VIDEO_OUT ?? join(REPO, "data", "demo-video");
export const WORK = join(OUT, "_work");
/** The website (production build, e2e copy). */
export const BASE = process.env.DEMO_BASE_URL ?? "http://127.0.0.1:3100";
/** The phone app (Expo web). */
export const APP_BASE = process.env.DEMO_APP_URL ?? "http://localhost:8081";
/** The e2e backend the phone app talks to. */
export const APP_API = process.env.DEMO_APP_API ?? "http://127.0.0.1:8001";
export const DEMO_LIVE = join(REPO, "data", "demo-live");
export const CARD_SECONDS = 2.5;
export const SESSION_HINT_KEY = "tl_session_hint";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------------------------
// ffmpeg
// ---------------------------------------------------------------------------------------------------------------

function findFfmpeg() {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH))
    return process.env.FFMPEG_PATH;
  const probe = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  if (probe.status === 0) return "ffmpeg";
  const guess = join(homedir(), "tools", "ffmpeg", "bin", "ffmpeg.exe");
  if (existsSync(guess)) return guess;
  throw new Error("ffmpeg not found: put it on the PATH or set FFMPEG_PATH");
}
export const FFMPEG = findFfmpeg();
export const FFPROBE =
  FFMPEG === "ffmpeg" ? "ffprobe" : FFMPEG.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");

export function ffmpeg(args) {
  const res = spawnSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    encoding: "utf8",
  });
  if (res.status !== 0)
    throw new Error(`ffmpeg failed (${res.status}): ${res.stderr}\nargs: ${args.join(" ")}`);
}

export function durationOf(file) {
  const res = spawnSync(
    FFPROBE,
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
    { encoding: "utf8" },
  );
  return Number.parseFloat(res.stdout.trim());
}

// ---------------------------------------------------------------------------------------------------------------
// Title cards
// ---------------------------------------------------------------------------------------------------------------

export function cardUrl(params) {
  const url = pathToFileURL(join(HERE, "card.html"));
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  return url.href;
}

/** Renders a card to a PNG with the browser. */
async function renderCard(browser, params, file) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(cardUrl(params));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: file });
  await context.close();
}

/** A card as a ready MP4 (white fade in and out). */
export async function makeCardClip(browser, params, file, seconds = CARD_SECONDS) {
  mkdirSync(dirname(file), { recursive: true });
  const png = file.replace(/\.mp4$/, ".png");
  await renderCard(browser, params, png);
  ffmpeg([
    "-loop",
    "1",
    "-framerate",
    "30",
    "-t",
    String(seconds),
    "-i",
    png,
    "-vf",
    `fps=30,fade=t=in:st=0:d=0.4:color=white,fade=t=out:st=${seconds - 0.4}:d=0.4:color=white,format=yuv420p,setsar=1`,
    "-c:v",
    "libx264",
    "-crf",
    "18",
    "-preset",
    "medium",
    "-r",
    "30",
    "-an",
    "-movflags",
    "+faststart",
    file,
  ]);
  return file;
}

export function todayLabel() {
  return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

// ---------------------------------------------------------------------------------------------------------------
// The visible cursor (injected before every page script; survives navigations through sessionStorage)
// ---------------------------------------------------------------------------------------------------------------

/** @param {{touch?: boolean}} opts */
function installCursor(opts) {
  if (window.__demoCursor) return;
  window.__demoCursor = true;
  const KEY = "__demo_cursor_pos";
  let pos = { x: opts.touch ? 187 : 720, y: opts.touch ? 600 : 520 };
  try {
    const stored = sessionStorage.getItem(KEY);
    if (stored) pos = JSON.parse(stored);
  } catch {}
  const arrow =
    '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="34" viewBox="0 0 26 34" style="display:block;overflow:visible;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))">' +
    '<path d="M2 2 L2 25 L8 19.5 L12.6 30 L17 28 L12.4 17.8 L21 17.8 Z" fill="#14171c" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/></svg>';
  const finger =
    '<div style="width:34px;height:34px;border-radius:50%;background:rgba(20,23,28,.38);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 6px rgba(0,0,0,.3);transform:translate(-17px,-17px)"></div>';
  let box = null;
  let ringHost = null;
  let lastTop = -1;
  const mount = () => {
    if (box || !document.documentElement) return;
    box = document.createElement("div");
    box.id = "demo-cursor";
    box.setAttribute("popover", "manual");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText =
      "position:fixed;inset:auto;left:0;top:0;margin:0;padding:0;border:0;background:transparent;overflow:visible;" +
      "width:0;height:0;pointer-events:none;color:inherit;transition:transform 45ms linear;will-change:transform;" +
      "view-transition-name:demo-cursor;";
    box.innerHTML = opts.touch ? finger : arrow;
    ringHost = document.createElement("div");
    ringHost.id = "demo-cursor-rings";
    ringHost.setAttribute("popover", "manual");
    ringHost.style.cssText =
      "position:fixed;inset:0;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;width:0;height:0;";
    const style = document.createElement("style");
    style.textContent =
      "::view-transition-old(demo-cursor){display:none}::view-transition-new(demo-cursor){animation:none}" +
      "::view-transition-group(demo-cursor){animation:none}" +
      "@keyframes demo-ring{from{transform:translate(-50%,-50%) scale(.35);opacity:.55}to{transform:translate(-50%,-50%) scale(1.5);opacity:0}}";
    document.documentElement.append(style, ringHost, box);
    try {
      ringHost.showPopover();
      box.showPopover();
    } catch {}
    place();
    setInterval(() => {
      // Keep the cursor above a dialog or popover opened after it (the top layer keeps the order of opening).
      const top = document.querySelectorAll("dialog:modal, [popover]:popover-open").length;
      if (top !== lastTop) {
        lastTop = top;
        try {
          box.hidePopover();
          box.showPopover();
        } catch {}
      }
    }, 250);
  };
  const place = () => {
    if (box) box.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  };
  const save = () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(pos));
    } catch {}
  };
  window.addEventListener(
    "mousemove",
    (e) => {
      pos = { x: e.clientX, y: e.clientY };
      mount();
      place();
      save();
    },
    true,
  );
  window.addEventListener(
    "mousedown",
    (e) => {
      mount();
      if (!ringHost) return;
      const ring = document.createElement("div");
      ring.style.cssText =
        `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:46px;height:46px;border-radius:50%;` +
        "border:3px solid rgba(231,0,19,.75);background:rgba(231,0,19,.12);pointer-events:none;" +
        "animation:demo-ring 520ms ease-out forwards;";
      ringHost.append(ring);
      setTimeout(() => ring.remove(), 600);
    },
    true,
  );
  const wait = () => {
    if (document.documentElement) mount();
    else requestAnimationFrame(wait);
  };
  wait();
  document.addEventListener("DOMContentLoaded", mount);
}

/**
 * Init script of every page: turns the bridge cookies into the browser-side session (the website's hint, the
 * app's refresh token) once per sign-in and tab. A cleared cookie signs the tab out the same way.
 */
function sessionBridge() {
  const get = (name) => {
    const hit = document.cookie.split("; ").find((c) => c.startsWith(name + "="));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null;
  };
  try {
    const mark = get("demo_mark") ?? "out";
    if (sessionStorage.getItem("demo_mark") === mark) return;
    sessionStorage.setItem("demo_mark", mark);
    if (mark !== "out") {
      localStorage.setItem("tl_session_hint", "1");
      const rt = get("demo_rt");
      if (rt) localStorage.setItem("tl_refresh_token", rt);
    } else {
      localStorage.removeItem("tl_session_hint");
      localStorage.removeItem("tl_refresh_token");
    }
  } catch {}
}

// ---------------------------------------------------------------------------------------------------------------
// Sign-in (the website's fixtures.ts signInAs(): POST /dev/login-as, then the session hint)
// ---------------------------------------------------------------------------------------------------------------

async function loginRequest(context, persona, base, client) {
  const res = await context.request.post(`${base}/api/v1/dev/login-as`, {
    data: { key: persona },
    headers: { "X-Client-Type": client },
  });
  if (res.status() !== 200)
    throw new Error(`login-as ${persona}: ${res.status()} ${await res.text()}`);
  return await res.json();
}

/** A separate API session (own cookie jar) for reading ids at run time. */
export async function apiAs(persona, base = BASE) {
  const ctx = await playwrightRequest.newContext({
    baseURL: base,
    extraHTTPHeaders: { "X-Client-Type": "web" },
  });
  const res = await ctx.post("/api/v1/dev/login-as", { data: { key: persona } });
  if (res.status() !== 200)
    throw new Error(`login-as ${persona}: ${res.status()} ${await res.text()}`);
  const token = (await res.json()).access_token;
  const headers = { Authorization: `Bearer ${token}`, "X-Client-Type": "web" };
  const call = async (method, path, data) => {
    const r = await ctx.fetch(`/api/v1${path}`, { method, headers, data });
    const text = await r.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!r.ok())
      throw new Error(`${method} ${path} as ${persona}: ${r.status()} ${text.slice(0, 300)}`);
    return body;
  };
  return {
    get: (p) => call("GET", p),
    post: (p, d) => call("POST", p, d ?? {}),
    put: (p, d) => call("PUT", p, d ?? {}),
    patch: (p, d) => call("PATCH", p, d ?? {}),
    token,
    dispose: () => ctx.dispose(),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The Stage: what a scene drives
// ---------------------------------------------------------------------------------------------------------------

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class Stage {
  constructor({ context, browser, mode }) {
    this.context = context;
    this.browser = browser;
    this.mode = mode;
    this.page = null;
    this.pos = mode === "phone" ? { x: 187, y: 600 } : { x: 720, y: 520 };
    this.segments = [];
    this.cur = null;
    this.errors = [];
    this.created = new Map();
    this.apis = [];
    this.base = mode === "phone" ? APP_BASE : BASE;
  }

  get vw() {
    return this.mode === "phone" ? 375 : 1440;
  }
  get vh() {
    return this.mode === "phone" ? 812 : 900;
  }

  /** Makes `page` the one on screen: closes the current video segment and opens a new one. */
  adopt(page, createdAt = Date.now()) {
    if (this.cur) this.cur.to = Date.now();
    this.page = page;
    if (!this.created.has(page)) this.created.set(page, createdAt);
    this.cur = { page, created: this.created.get(page), from: null, to: null };
    this.segments.push(this.cur);
    if (!page.__demoWatched) {
      page.__demoWatched = true;
      page.on("console", (m) => {
        if (m.type() === "error")
          this.errors.push(`console: ${m.text().slice(0, 200)} @ ${page.url()}`);
      });
      page.on("pageerror", (e) =>
        this.errors.push(`pageerror: ${e.message.slice(0, 200)} @ ${page.url()}`),
      );
    }
  }

  /** Starts the part of the video that is kept (called once the first page is loaded and settled). */
  mark() {
    if (this.cur && this.cur.from === null) this.cur.from = Date.now();
  }

  finish() {
    if (this.cur && this.cur.to === null) this.cur.to = Date.now();
  }

  async api(persona) {
    const a = await apiAs(persona, this.mode === "phone" ? APP_API : BASE);
    this.apis.push(a);
    return a;
  }

  // -- loading -----------------------------------------------------------------------------------------------

  /** Opens a path (or a full URL) and waits for fonts, the network and a short settle. */
  async goto(path, { settle = 700, wait = "domcontentloaded", ready } = {}) {
    const url = /^https?:|^file:/.test(path) ? path : this.base + path;
    await this.page.goto(url, { waitUntil: wait });
    if (ready) await this.locator(ready).first().waitFor({ state: "visible", timeout: 60000 });
    await this.settled(settle);
    this.mark();
  }

  async settled(extra = 600) {
    const page = this.page;
    try {
      await page.evaluate(() => document.fonts.ready);
    } catch {}
    try {
      await page.waitForLoadState("networkidle", { timeout: 2500 });
    } catch {}
    await sleep(extra);
  }

  async hold(ms = 2000) {
    await sleep(ms);
  }

  /** A mid-scene card (for example "Now: the store's owner"), shown in the recording itself. */
  async card(title, line, ms = 2200) {
    const back = this.page.url();
    await this.page.goto(cardUrl({ kind: "scene", title, line }));
    await this.page.evaluate(() => document.fonts.ready);
    await sleep(ms);
    return back;
  }

  /** Signs the context out (the refresh cookie and the bridge cookie); the next page load removes the browser-side hint. */
  async signOut() {
    await this.context.clearCookies();
  }

  /**
   * Signs a persona in without any sign-in screen: POST /dev/login-as (the refresh cookie, or the token for the app),
   * then a bridge cookie that the init script of every page turns into the browser-side session hint.
   */
  async switchTo(persona) {
    const phone = this.mode === "phone";
    const body = await loginRequest(
      this.context,
      persona,
      phone ? APP_API : BASE,
      phone ? "app" : "web",
    );
    if (phone && !body.refresh_token) throw new Error("login-as answered without a refresh token");
    this.logins = (this.logins ?? 0) + 1;
    const cookies = [{ name: "demo_mark", value: `${persona}-${this.logins}`, url: this.base }];
    if (phone) cookies.push({ name: "demo_rt", value: body.refresh_token, url: this.base });
    await this.context.addCookies(cookies);
  }

  // -- the mouse ---------------------------------------------------------------------------------------------

  locator(target) {
    return typeof target === "string" ? this.page.locator(target) : target;
  }

  async boxOf(target, { timeout = 15000 } = {}) {
    if (
      target &&
      typeof target === "object" &&
      "x" in target &&
      "y" in target &&
      !("waitFor" in target)
    ) {
      return { x: target.x, y: target.y, width: 0, height: 0 };
    }
    const loc = this.locator(target).first();
    await loc.waitFor({ state: "visible", timeout });
    const box = await loc.boundingBox();
    if (!box) throw new Error("no box for " + String(target));
    return box;
  }

  /** The real mouse glides to (x, y): about 15-40 steps, eased, a small arc, one move every ~16 ms. */
  async glide(x, y, { ms } = {}) {
    const from = { ...this.pos };
    const dx = x - from.x;
    const dy = y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) return;
    const steps = Math.max(15, Math.min(40, Math.round(dist / 22)));
    const total = ms ?? Math.max(350, Math.min(900, dist * 1.1));
    const arc = Math.min(40, dist * 0.06) * (dx >= 0 ? 1 : -1);
    const nx = -dy / dist;
    const ny = dx / dist;
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps);
      const bend = Math.sin(Math.PI * t) * arc;
      const px = from.x + dx * t + nx * bend;
      const py = from.y + dy * t + ny * bend;
      await this.page.mouse.move(i === steps ? x : px, i === steps ? y : py);
      await sleep(total / steps);
    }
    this.pos = { x, y };
  }

  /** Scrolls with the wheel in small steps until the target is comfortably inside the window. */
  async reveal(target, { top = 130, bottom = 70 } = {}) {
    const loc = this.locator(target).first();
    await loc.waitFor({ state: "visible", timeout: 15000 });
    for (let i = 0; i < 40; i++) {
      const box = await loc.boundingBox();
      if (!box) return;
      const inside = box.y >= top && box.y + Math.min(box.height, 60) <= this.vh - bottom;
      if (inside) return;
      const delta =
        box.y < top
          ? -Math.min(360, top - box.y + 80)
          : Math.min(360, box.y + Math.min(box.height, 60) - (this.vh - bottom) + 120);
      await this.scroll(delta, { perStep: 45, every: 22 });
      await sleep(180);
      const after = await loc.boundingBox();
      if (after && Math.abs(after.y - box.y) < 4) {
        // The wheel did nothing (a window whose scroll area does not take wheel input): glide its own scroll area.
        await this.scrollAreaBy(loc, delta, 650);
        const again = await loc.boundingBox();
        if (again && Math.abs(again.y - box.y) < 4) return; // nothing scrolls: the target stays where it is
      }
    }
  }

  /** Smoothly scrolls the nearest scrollable ancestor of a target by dy pixels (eased, in the page). */
  async scrollAreaBy(target, dy, ms = 700) {
    const loc = this.locator(target).first();
    await loc.evaluate(
      (el, [delta, duration]) =>
        new Promise((resolve) => {
          let node = el.parentElement;
          while (node) {
            const cs = getComputedStyle(node);
            if (
              (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
              node.scrollHeight > node.clientHeight + 4
            )
              break;
            node = node.parentElement;
          }
          if (!node) return resolve(false);
          const from = node.scrollTop;
          const start = performance.now();
          const tick = (now) => {
            const t = Math.min(1, (now - start) / duration);
            const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
            node.scrollTop = from + delta * e;
            if (t < 1) requestAnimationFrame(tick);
            else resolve(true);
          };
          requestAnimationFrame(tick);
        }),
      [dy, ms],
    );
    await sleep(120);
  }

  /** Scrolls down in small steps until the target exists and is visible; returns whether it was found. */
  async scrollUntil(target, { steps = 16, step = 420 } = {}) {
    const loc = this.locator(target).first();
    for (let i = 0; i < steps; i++) {
      if (await loc.isVisible().catch(() => false)) return true;
      await this.scroll(step, { perStep: 50, every: 20 });
      await sleep(350);
    }
    return await loc.isVisible().catch(() => false);
  }

  /** Smooth wheel scroll of `dy` pixels (negative = up). */
  async scroll(dy, { perStep = 40, every = 24, at } = {}) {
    if (at) await this.glide(at.x, at.y);
    const n = Math.max(1, Math.round(Math.abs(dy) / perStep));
    const step = dy / n;
    for (let i = 0; i < n; i++) {
      await this.page.mouse.wheel(0, step);
      await sleep(every);
    }
  }

  async moveTo(target, opts = {}) {
    if (!(target && typeof target === "object" && "x" in target && !("waitFor" in target)))
      await this.reveal(target);
    const box = await this.boxOf(target);
    const x = box.x + box.width * (opts.fx ?? 0.5);
    const y = box.y + box.height * (opts.fy ?? 0.5);
    await this.glide(x, y);
    return { x, y, box };
  }

  async hover(target, opts = {}) {
    await this.moveTo(target, opts);
    await sleep(opts.hold ?? 500);
  }

  /** Glide to the target, a short pause, then a real mouse click. */
  async click(target, opts = {}) {
    let { x, y } = await this.moveTo(target, opts);
    await sleep(opts.pause ?? 220);
    const isPoint = target && typeof target === "object" && "x" in target && !("waitFor" in target);
    for (let i = 0; i < 3 && !isPoint; i++) {
      // The page may have moved while the pointer glided (an animation, a preview that grew): follow the target.
      const b = await this.boxOf(target).catch(() => null);
      if (!b) break;
      const nx = b.x + b.width * (opts.fx ?? 0.5);
      const ny = b.y + b.height * (opts.fy ?? 0.5);
      if (Math.hypot(nx - x, ny - y) <= 3) break;
      await this.glide(nx, ny, { ms: 220 });
      x = nx;
      y = ny;
      await sleep(150);
    }
    await this.page.mouse.click(x, y, { delay: 70 });
    await sleep(opts.after ?? 450);
  }

  /** Click a field, then type like a person (35-60 ms a key). */
  async type(target, text, { delay = 48, clear = false, click = true } = {}) {
    if (click) await this.click(target, { after: 250 });
    if (clear) {
      await this.page.keyboard.press("Control+A");
      await this.page.keyboard.press("Backspace");
    }
    await this.page.keyboard.type(text, { delay });
    await sleep(350);
  }

  /** Long text is pasted in one go. */
  async paste(target, text) {
    await this.click(target, { after: 200 });
    await this.locator(target).first().fill(text);
    await sleep(500);
  }

  async press(key, { after = 400 } = {}) {
    await this.page.keyboard.press(key);
    await sleep(after);
  }

  /** Waits for text to show; throws a clear error. */
  async waitText(text, { timeout = 20000 } = {}) {
    await this.page
      .getByText(text, { exact: false })
      .first()
      .waitFor({ state: "visible", timeout });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Recording one scene
// ---------------------------------------------------------------------------------------------------------------

function encodeScene({ card, segments, mode, out }) {
  const inputs = [];
  const filters = [];
  inputs.push("-loop", "1", "-framerate", "30", "-t", String(CARD_SECONDS), "-i", card);
  filters.push(
    `[0:v]fps=30,fade=t=in:st=0:d=0.4:color=white,fade=t=out:st=${CARD_SECONDS - 0.4}:d=0.4:color=white,format=yuv420p,setsar=1[c0]`,
  );
  const labels = ["[c0]"];
  segments.forEach((seg, i) => {
    inputs.push("-ss", seg.start.toFixed(3), "-t", seg.length.toFixed(3), "-i", seg.file);
    const idx = i + 1;
    let chain = `[${idx}:v]fps=30,`;
    if (mode === "phone") {
      chain += "scale=397:860:flags=lanczos,pad=1440:900:(ow-iw)/2:(oh-ih)/2:color=0xE4E6EA,";
    }
    chain += "format=yuv420p,setsar=1";
    if (i === 0) chain += ",fade=t=in:st=0:d=0.35:color=white";
    filters.push(`${chain}[s${i}]`);
    labels.push(`[s${i}]`);
  });
  filters.push(`${labels.join("")}concat=n=${labels.length}:v=1:a=0[v]`);
  ffmpeg([
    ...inputs,
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[v]",
    "-c:v",
    "libx264",
    "-crf",
    "20",
    "-preset",
    "medium",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-an",
    "-movflags",
    "+faststart",
    out,
  ]);
}

/**
 * Records one scene and writes data/demo-video/NN-slug.mp4 (card + recording).
 * @returns {Promise<{file: string, seconds: number, errors: string[]}>}
 */
export async function recordScene(scene, { browser: sharedBrowser } = {}) {
  const mode = scene.mode ?? "web";
  const name = `${String(scene.num).padStart(2, "0")}-${scene.slug}`;
  const work = join(WORK, name);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  mkdirSync(join(WORK, "meta"), { recursive: true });
  const browser = sharedBrowser ?? (await launchBrowser());
  console.log(`\n=== ${name}: ${scene.title}`);
  const card = join(work, "card.png");
  {
    const c = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const p = await c.newPage();
    await p.goto(
      cardUrl({
        kind: "scene",
        num: `Scene ${String(scene.num).padStart(2, "0")}`,
        title: scene.title,
        line: scene.line,
      }),
    );
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(250);
    await p.screenshot({ path: card });
    await c.close();
  }

  const phone = mode === "phone";
  const context = await browser.newContext({
    viewport: phone ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
    locale: scene.locale ?? "fr-FR",
    timezoneId: "Africa/Tunis",
    colorScheme: "light",
    // Playwright's recorder takes the screencast frames at the viewport's CSS size (375x812 for the phone, whatever
    // the device scale factor), and pads a larger video size with grey: the phone is recorded at 375x812 (the page
    // itself renders at scale 2) and scaled to 397x860 on the canvas by encodeScene().
    recordVideo: {
      dir: work,
      size: phone ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    },
  });
  // Light theme forced before load (the website stores the choice in localStorage "tl-theme").
  await context.addInitScript(() => {
    try {
      localStorage.setItem("tl-theme", "light"); // the website
      localStorage.setItem("tl_theme", "light"); // the phone app (src/lib/storage.ts KEYS.theme)
    } catch {}
  });
  if (phone) {
    // The app's dev-only persona switch ("Comptes de démo", Profil) is a demo tool, never part of the film.
    await context.addInitScript(() => {
      const add = () => {
        if (!document.documentElement || document.getElementById("demo-hide-dev")) return;
        const st = document.createElement("style");
        st.id = "demo-hide-dev";
        st.textContent = '[data-testid="demo-personas"]{display:none!important}';
        document.documentElement.append(st);
      };
      add();
      document.addEventListener("DOMContentLoaded", add);
    });
  }
  await context.addInitScript(installCursor, { touch: phone });
  await context.addInitScript(sessionBridge);
  const stage = new Stage({ context, browser, mode });
  try {
    if (scene.persona) await stage.switchTo(scene.persona);
    context.on("page", (p) => {
      // Any page opened later (a link in its own tab) is adopted by the scene through stage.adopt().
      stage.created.set(p, Date.now());
    });
    const createdAt = Date.now();
    const page = await context.newPage();
    stage.adopt(page, createdAt);
    await scene.run(stage);
    await sleep(900);
  } catch (error) {
    stage.errors.push(`SCENE FAILED: ${error.stack ?? error}`);
    await stage.page?.screenshot({ path: join(work, "failure.png") }).catch(() => {});
    console.error(error);
  } finally {
    stage.finish();
    const pages = [...new Set(stage.segments.map((s) => s.page))];
    await context.close();
    for (const a of stage.apis) await a.dispose().catch(() => {});
    const segs = [];
    for (const seg of stage.segments) {
      if (seg.from === null) continue;
      const file = await seg.page.video()?.path();
      if (!file) continue;
      const start = Math.max(
        0,
        (seg.from - seg.created) / 1000 - (stage.segments[0] === seg ? 0.05 : 0.0),
      );
      const length = Math.max(0.5, (seg.to - seg.from) / 1000);
      segs.push({ file, start, length });
    }
    if (!sharedBrowser) await browser.close();
    if (!segs.length) throw new Error(`${name}: nothing was recorded`);
    const out = join(OUT, `${name}.mp4`);
    encodeScene({ card, segments: segs, mode, out });
    const seconds = durationOf(out);
    writeFileSync(
      join(WORK, "meta", `${name}.json`),
      JSON.stringify(
        {
          num: scene.num,
          slug: scene.slug,
          title: scene.title,
          line: scene.line,
          seconds,
          errors: stage.errors,
        },
        null,
        2,
      ),
    );
    console.log(`${name}.mp4: ${seconds.toFixed(1)} s, ${stage.errors.length} page error(s)`);
    for (const e of stage.errors) console.log("   ! " + e.split("\n")[0]);
    void pages;
    return { file: out, seconds, errors: stage.errors };
  }
}

/** Lets a scene file run on its own: `node 01-store-check.mjs`. */
export async function runIfMain(importMetaUrl, scene) {
  if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === importMetaUrl) {
    await recordScene(scene);
  }
}

export function launchBrowser() {
  // --lang makes the native date field read dd/mm/yyyy, as a French user sees it.
  return chromium.launch({ args: ["--lang=fr-FR"] });
}

export function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}
