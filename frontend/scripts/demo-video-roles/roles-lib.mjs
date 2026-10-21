import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  APP_API,
  APP_BASE,
  BASE,
  DEMO_LIVE,
  FFMPEG,
  FFPROBE,
  REPO,
  Stage,
  durationOf,
  ffmpeg,
  launchBrowser,
  sleep,
} from "../demo-video/lib.mjs";
import { forceLightTheme, hideDevPersonas, installCursor, sessionBridge } from "./inject.mjs";

export {
  APP_API,
  APP_BASE,
  BASE,
  DEMO_LIVE,
  FFMPEG,
  FFPROBE,
  REPO,
  durationOf,
  ffmpeg,
  launchBrowser,
  sleep,
};

export const HERE = dirname(fileURLToPath(import.meta.url));
export const FRONTEND = resolve(HERE, "../..");
export const OUT = process.env.ROLES_VIDEO_OUT ?? join(REPO, "data", "demo-video", "roles");
export const WORK = join(OUT, "_work");
export const CLIPS = join(OUT, "clips");
export const STATE_FILE = join(WORK, "state.json");
export const FILM = join(OUT, "trustlinktn-roles.mp4");
export const PHOTOS = join(REPO, "backend", "app", "demo", "photos");

export const FPS = 30;
export const WIDTH = 1440;
export const HEIGHT = 900;
export const PHONE_WIDTH = 375;
export const PHONE_HEIGHT = 812;
export const TAIL_MS = 600;
export const MAX_GLIDE_MS = 450;
export const MIN_LABEL_SECONDS = 3;
export const LABEL_LIMITS = { titleWords: 6, textWords: 16 };
export const FORBIDDEN_WORDS =
  /\b(scammers?|scams?|fraud\w*|arnaque\w*|escroc\w*|guilty|coupable\w*)\b/i;

export const PARTS = [
  {
    key: "buyer",
    prefix: "B",
    role: "BUYER",
    card: {
      title: "You are the *BUYER*",
      line: "You check a store before paying, keep your proof, and get a right of reply.",
    },
  },
  {
    key: "store",
    prefix: "S",
    role: "STORE",
    card: {
      title: "You are the *STORE*",
      line: "You prove the page is yours, sell with payment at delivery, and answer with proof.",
    },
  },
  {
    key: "moderator",
    prefix: "M",
    role: "MODERATOR",
    card: {
      title: "You are the *MODERATOR*",
      line: "The AI proposes, you decide; the reported target must appear in the evidence.",
    },
  },
];

export const EXAMPLE_PREFIX = "X";

export const EXPECTED_IDS = [
  "B1",
  "B2",
  "B3",
  "B4",
  "B5",
  "B6",
  "B7",
  "S1",
  "S2",
  "S3",
  "S4",
  "S5",
  "S6",
  "M1",
  "M2",
];

export const OPENING_CARD = {
  kind: "open",
  title: "Trust*Link*TN",
  line: "Evidence-backed reporting for Tunisian online commerce: buyers report stores, stores report buyers, each claim a dispute thread with a right of reply.",
  line2: "Facts only, never labels: an AI proposes, a moderator decides.",
};

export const CLOSING_CARD = {
  kind: "close",
  title: "Facts, evidence, a *right of reply*.",
  line: "Buyers check and report. Stores prove and answer. Moderators decide.",
  foot: "Demo data: invented stores and people (ColisExpress is fictional).",
};

export function partOfId(id) {
  const m = /^([A-Z])(\d+)$/.exec(id);
  if (!m) throw new Error(`scene id "${id}" must be a letter and a number, such as B3`);
  if (m[1] === EXAMPLE_PREFIX) return { part: PARTS[0], number: Number(m[2]), example: true };
  const part = PARTS.find((p) => p.prefix === m[1]);
  if (!part) throw new Error(`scene id "${id}": prefix must be B, S, M or ${EXAMPLE_PREFIX}`);
  return { part, number: Number(m[2]), example: false };
}

export function sceneRank(id) {
  const { part, number, example } = partOfId(id);
  return (example ? 100 : PARTS.indexOf(part)) * 1000 + number;
}

export function defineScene(spec) {
  const { part, number, example } = partOfId(spec.id);
  if (!spec.slug || !spec.title || typeof spec.run !== "function")
    throw new Error(`scene ${spec.id}: slug, title and run(s) are required`);
  return {
    mode: "web",
    persona: null,
    account: null,
    changesData: false,
    after: [],
    locale: "fr-FR",
    target: null,
    ...spec,
    part: part.key,
    role: part.role,
    number,
    example,
  };
}

export function cardUrl(params) {
  const url = pathToFileURL(join(HERE, "cards.html"));
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  return url.href;
}

export const ENCODE = (crf = 20, preset = "medium") => [
  "-c:v",
  "libx264",
  "-preset",
  preset,
  "-crf",
  String(crf),
  "-profile:v",
  "high",
  "-level",
  "4.0",
  "-pix_fmt",
  "yuv420p",
  "-r",
  String(FPS),
  "-g",
  "60",
  "-an",
  "-movflags",
  "+faststart",
];

export async function makeCardClip(browser, params, file, seconds) {
  mkdirSync(dirname(file), { recursive: true });
  const png = file.replace(/\.mp4$/, ".png");
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(cardUrl(params));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: png });
  await context.close();
  const fade = 0.35;
  ffmpeg([
    "-loop",
    "1",
    "-framerate",
    String(FPS),
    "-t",
    String(seconds),
    "-i",
    png,
    "-vf",
    `fps=${FPS},fade=t=in:st=0:d=${fade}:color=white,fade=t=out:st=${seconds - fade}:d=${fade}:color=white,format=yuv420p,setsar=1`,
    ...ENCODE(18),
    file,
  ]);
  return file;
}

export function loadState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}

export function saveState(state) {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const round3 = (n) => Math.round(n * 1000) / 1000;
const isPoint = (t) => t && typeof t === "object" && "x" in t && "y" in t && !("waitFor" in t);

async function inboxItems() {
  try {
    const res = await fetch(`${APP_API}/api/v1/dev/inbox?limit=50`);
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

export class RoleStage extends Stage {
  constructor({ context, browser, mode, scene }) {
    super({ context, browser, mode });
    this.scene = scene;
    this.labels = [];
    this.roles = [];
    this.cards = [];
    this.lapses = [];
    this.warnings = [];
  }

  clipTime() {
    let t = 0;
    for (const seg of this.segments) {
      if (seg.from === null) continue;
      t += segmentLength(seg);
    }
    return t;
  }

  label(title, text, { at = "bottom" } = {}) {
    if (words(title) > LABEL_LIMITS.titleWords)
      this.warnings.push(`label title over ${LABEL_LIMITS.titleWords} words: "${title}"`);
    if (words(text) > LABEL_LIMITS.textWords)
      this.warnings.push(`label line over ${LABEL_LIMITS.textWords} words: "${text}"`);
    if (FORBIDDEN_WORDS.test(`${title} ${text}`))
      throw new Error(
        `label uses a forbidden word (facts only, never labels): "${title} / ${text}"`,
      );
    const t = round3(this.clipTime());
    this.labels.push({ t, title, text, at });
    return t;
  }

  role(name) {
    this.roles.push({ t: round3(this.clipTime()), role: name });
  }

  async timelapse(factor, fn) {
    const from = this.clipTime();
    try {
      return await fn();
    } finally {
      const to = this.clipTime();
      if (to - from > 0.4) this.lapses.push({ from: round3(from), to: round3(to), factor });
    }
  }

  async waitFor(target, { state = "visible", timeout = 40000, factor = 6 } = {}) {
    const loc = this.locator(target).first();
    return this.timelapse(factor, async () => {
      try {
        await loc.waitFor({ state, timeout });
        return true;
      } catch {
        return false;
      }
    });
  }

  adopt(page, createdAt = Date.now()) {
    const seen = this.segments.some((s) => s.page === page && s.from !== null);
    super.adopt(page, createdAt);
    this.watchGuide(page);
    if (seen) this.mark();
  }

  watchGuide(page) {
    if (this.mode !== "web" || page.__guideWatched) return;
    page.__guideWatched = true;
    const timer = setInterval(() => {
      page
        .evaluate(() => {
          const open = document.querySelector('[data-testid="guide-welcome"]');
          const close = document.querySelector('[data-testid="guide-dismiss"]');
          if (open && close) close.click();
        })
        .catch(() => {});
    }, 250);
    page.on("close", () => clearInterval(timer));
  }

  async closeGuide(account) {
    const login = await fetch(`${BASE}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: account.email, password: account.password }),
    });
    if (!login.ok) return false;
    const { access_token: token } = await login.json();
    const res = await fetch(`${BASE}/api/v1/me/guide`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "dismiss" }),
    });
    return res.ok;
  }

  async dismissGuide({ wait = 2500 } = {}) {
    const welcome = this.page.getByTestId("guide-welcome");
    try {
      await welcome.waitFor({ state: "visible", timeout: wait });
    } catch {
      return false;
    }
    await this.click(this.page.getByTestId("guide-dismiss"), { after: 300 });
    return true;
  }

  async goto(path, { settle = 350, wait = "domcontentloaded", ready } = {}) {
    return super.goto(path, { settle, wait, ready });
  }

  async settled(extra = 350) {
    try {
      await this.page.evaluate(() => document.fonts.ready);
    } catch {}
    try {
      await this.page.waitForLoadState("networkidle", { timeout: 1200 });
    } catch {}
    await sleep(extra);
  }

  async card(title, line = "", ms = 1900) {
    if (this.mode === "phone") throw new Error("card() is for the website; the phone has no cards");
    const back = this.page.url();
    await this.page.goto(cardUrl({ kind: "switch", eyebrow: "Next account", title, line }));
    await this.page.evaluate(() => document.fonts.ready);
    this.mark();
    const from = this.clipTime();
    await sleep(ms);
    this.cards.push({ from: round3(from), to: round3(this.clipTime()) });
    return back;
  }

  async changePersona(persona, title, line = "", ms = 1900) {
    await this.card(title, line, ms);
    await this.switchTo(persona);
  }

  async glide(x, y, { ms } = {}) {
    const from = { ...this.pos };
    const dx = x - from.x;
    const dy = y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) return;
    const total = ms ?? Math.max(180, Math.min(MAX_GLIDE_MS, dist * 0.8));
    const steps = Math.max(10, Math.min(26, Math.round(total / 17)));
    const arc = Math.min(28, dist * 0.04) * (dx >= 0 ? 1 : -1);
    const nx = -dy / dist;
    const ny = dx / dist;
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps);
      const bend = Math.sin(Math.PI * t) * arc;
      await this.page.mouse.move(
        i === steps ? x : from.x + dx * t + nx * bend,
        i === steps ? y : from.y + dy * t + ny * bend,
      );
      await sleep(total / steps);
    }
    this.pos = { x, y };
  }

  async hover(target, opts = {}) {
    await this.moveTo(target, opts);
    await sleep(opts.hold ?? 350);
  }

  async click(target, opts = {}) {
    let { x, y } = await this.moveTo(target, opts);
    await sleep(opts.pause ?? 110);
    const point = isPoint(target);
    for (let i = 0; i < 3 && !point; i++) {
      const b = await this.boxOf(target).catch(() => null);
      if (!b) break;
      const nx = b.x + b.width * (opts.fx ?? 0.5);
      const ny = b.y + b.height * (opts.fy ?? 0.5);
      if (Math.hypot(nx - x, ny - y) <= 3) break;
      await this.glide(nx, ny, { ms: 160 });
      x = nx;
      y = ny;
      await sleep(100);
    }
    await this.page.mouse.click(x, y, { delay: 55 });
    await sleep(opts.after ?? 260);
  }

  async type(target, text, { delay = 30, clear = false, click = true } = {}) {
    if (click) await this.click(target, { after: 150 });
    if (clear) {
      await this.page.keyboard.press("Control+A");
      await this.page.keyboard.press("Backspace");
    }
    await this.page.keyboard.type(text, { delay });
    await sleep(220);
  }

  async press(key, { after = 250 } = {}) {
    await this.page.keyboard.press(key);
    await sleep(after);
  }

  async scroll(dy, { perStep = 50, every = 16, at } = {}) {
    return super.scroll(dy, { perStep, every, at });
  }

  async chooseFile(target, files) {
    const loc = this.locator(target);
    await this.reveal(loc);
    const [chooser] = await Promise.all([
      this.page.waitForEvent("filechooser"),
      this.click(loc, { after: 120 }),
    ]);
    await chooser.setFiles(files);
  }

  async newTab(trigger, { settle = 350 } = {}) {
    const created = Date.now();
    const [tab] = await Promise.all([this.context.waitForEvent("page"), trigger()]);
    this.adopt(tab, created);
    await tab.waitForLoadState("domcontentloaded");
    await this.settled(settle);
    this.mark();
    return tab;
  }

  remember(key, value) {
    const state = loadState();
    state[key] = value;
    saveState(state);
  }

  recall(key) {
    return loadState()[key] ?? null;
  }

  async freshIdentity(kind = "buyer", overrides = {}) {
    const clock = Date.now();
    const digits = `2${String(clock).slice(-7)}`;
    const tag = clock.toString(36);
    const store = kind === "store";
    const nickname = `${store ? "zitouna" : "nadia"}.${tag}`.slice(0, 20);
    return {
      kind,
      digits,
      nickname,
      email: `${nickname}@exemple.tn`,
      password: "jasmin-Mer-47",
      fullName: store ? "Zitouna Ben Amor" : "Nadia Ben Salah",
      ...(store ? { storeName: "Atelier Zitouna Sfax" } : {}),
      ...overrides,
    };
  }

  async smsCode(digits, { timeout = 20000 } = {}) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      for (const item of await inboxItems()) {
        if (item.channel !== "sms" || !item.to.replace(/\D/g, "").endsWith(digits)) continue;
        const code = item.text.match(/\b(\d{6})\b/)?.[1];
        if (code) return code;
      }
      await sleep(250);
    }
    throw new Error(`no SMS for +216${digits} in the dev inbox`);
  }

  async emailCode(address, { timeout = 20000, notBefore = new Set() } = {}) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      for (const item of await inboxItems()) {
        if (item.channel !== "email" || item.to !== address) continue;
        const code = item.text.match(/^(?!.*https?:\/\/).*?(\d{6})\s*$/m)?.[1];
        if (code && !notBefore.has(code)) return code;
      }
      await sleep(250);
    }
    throw new Error(`no e-mail code for ${address} in the dev inbox`);
  }

  async signUpPhone(identity) {
    const number = this.page.getByLabel("Numéro de téléphone");
    await this.goto("/sign-up", { ready: number });
    await this.type(number, identity.digits);
    await this.click(this.page.getByRole("button", { name: "Recevoir le code par SMS" }));
    const code = await this.smsCode(identity.digits);
    await this.type(this.page.getByRole("textbox", { name: "Code reçu par SMS" }), code, {
      delay: 45,
    });
    await this.page
      .getByRole("region", { name: "Votre profil" })
      .waitFor({ state: "visible", timeout: 15000 });
  }

  async fillProfile(identity, { onAvailable } = {}) {
    const p = this.page;
    await this.type(p.getByLabel("Nom complet"), identity.fullName);
    await this.type(p.getByLabel("Pseudo"), identity.nickname);
    await p.getByText("Disponible").first().waitFor({ state: "visible", timeout: 15000 });
    if (onAvailable) await onAvailable();
    await this.type(p.getByLabel("E-mail"), identity.email);
    await this.type(p.getByLabel("Mot de passe", { exact: true }), identity.password);
    await this.type(p.getByLabel("Confirmer"), identity.password);
  }

  async switchToAccount(key) {
    const account = this.recall(key);
    if (!account?.email)
      throw new Error(`no remembered account "${key}": record the scene that creates it first`);
    const phone = this.mode === "phone";
    const res = await this.context.request.post(`${phone ? APP_API : BASE}/api/v1/auth/login`, {
      data: { identifier: account.email, password: account.password },
      headers: { "X-Client-Type": phone ? "app" : "web" },
    });
    if (res.status() !== 200) throw new Error(`login ${key}: ${res.status()} ${await res.text()}`);
    const body = await res.json();
    if (!phone) await this.closeGuide(account);
    this.logins = (this.logins ?? 0) + 1;
    const cookies = [{ name: "demo_mark", value: `${key}-${this.logins}`, url: this.base }];
    if (phone) cookies.push({ name: "demo_rt", value: body.refresh_token, url: this.base });
    await this.context.addCookies(cookies);
  }
}

function segmentLength(seg) {
  const end = seg.to ?? Date.now();
  return Math.max(0, (end - seg.from) / 1000);
}

function encodeRaw({ segments, out }) {
  const inputs = [];
  const filters = [];
  const labels = [];
  segments.forEach((seg, i) => {
    inputs.push("-ss", seg.start.toFixed(3), "-t", seg.length.toFixed(3), "-i", seg.file);
    filters.push(`[${i}:v]fps=${FPS},format=yuv420p,setsar=1[s${i}]`);
    labels.push(`[s${i}]`);
  });
  filters.push(`${labels.join("")}concat=n=${labels.length}:v=1:a=0[v]`);
  ffmpeg([
    ...inputs,
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[v]",
    ...ENCODE(12, "veryfast"),
    out,
  ]);
}

export async function recordRoleScene(scene, { browser: sharedBrowser } = {}) {
  const phone = scene.mode === "phone";
  const name = `${scene.id}-${scene.slug}`;
  const work = join(WORK, "scenes", name);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  mkdirSync(CLIPS, { recursive: true });
  const browser = sharedBrowser ?? (await launchBrowser());
  console.log(`\n=== ${name}: ${scene.title}`);
  const size = phone
    ? { width: PHONE_WIDTH, height: PHONE_HEIGHT }
    : { width: WIDTH, height: HEIGHT };
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
    locale: scene.locale,
    timezoneId: "Africa/Tunis",
    colorScheme: "light",
    recordVideo: { dir: work, size },
  });
  await context.addInitScript(forceLightTheme);
  await context.addInitScript(hideDevPersonas);
  await context.addInitScript(installCursor, { touch: phone });
  await context.addInitScript(sessionBridge);
  const stage = new RoleStage({ context, browser, mode: scene.mode, scene });
  let failed = false;
  try {
    if (scene.persona) await stage.switchTo(scene.persona);
    else if (scene.account) await stage.switchToAccount(scene.account);
    context.on("page", (p) => {
      stage.created.set(p, Date.now());
    });
    const createdAt = Date.now();
    const page = await context.newPage();
    stage.adopt(page, createdAt);
    stage.roles.push({ t: 0, role: scene.role });
    await scene.run(stage);
    await sleep(TAIL_MS);
  } catch (error) {
    failed = true;
    stage.errors.push(`SCENE FAILED: ${error.stack ?? error}`);
    await stage.page?.screenshot({ path: join(work, "failure.png") }).catch(() => {});
    console.error(error);
  } finally {
    stage.finish();
    const segs = [];
    for (const seg of stage.segments) {
      if (seg.from === null) continue;
      const length = segmentLength(seg);
      if (length < 0.05) continue;
      segs.push({ page: seg.page, seg, length });
    }
    await context.close();
    for (const a of stage.apis) await a.dispose().catch(() => {});
    const files = [];
    for (const { page, seg, length } of segs) {
      const file = await page.video()?.path();
      if (!file) continue;
      const start = Math.max(0, (seg.from - seg.created) / 1000 - 0.08);
      files.push({ file, start, length });
    }
    if (!sharedBrowser) await browser.close();
    if (!files.length) throw new Error(`${name}: nothing was recorded`);
    const out = join(CLIPS, `${name}.mp4`);
    encodeRaw({ segments: files, out });
    const seconds = durationOf(out);
    const meta = {
      id: scene.id,
      slug: scene.slug,
      part: scene.part,
      role: scene.role,
      number: scene.number,
      example: scene.example,
      title: scene.title,
      mode: scene.mode,
      target: scene.target,
      seconds,
      failed,
      labels: stage.labels,
      roles: stage.roles,
      cards: stage.cards,
      lapses: stage.lapses,
      warnings: stage.warnings,
      errors: stage.errors,
      recordedAt: new Date().toISOString(),
    };
    writeFileSync(join(CLIPS, `${name}.json`), JSON.stringify(meta, null, 2));
    console.log(
      `${name}.mp4: ${seconds.toFixed(1)} s raw (target ${scene.target ?? "n/a"} s), ${stage.labels.length} label(s), ${stage.errors.length} page error(s)`,
    );
    for (const w of stage.warnings) console.log("   ~ " + w);
    for (const e of stage.errors) console.log("   ! " + e.split("\n")[0]);
    return { file: out, seconds, failed, errors: stage.errors, meta };
  }
}

export async function runIfMain(importMetaUrl, scene) {
  if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === importMetaUrl) {
    const res = await recordRoleScene(scene);
    process.exitCode = res.failed ? 1 : 0;
  }
}

export async function preflight({ phone = false } = {}) {
  const checks = [
    ["the website", BASE + "/"],
    ["the API and its demo tools", `${APP_API}/api/v1/dev/personas`],
  ];
  if (phone) checks.push(["the phone app", APP_BASE + "/"]);
  const down = [];
  for (const [what, url] of checks) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) down.push(`${what} answered ${res.status} at ${url}`);
    } catch (error) {
      down.push(`${what} is unreachable at ${url} (${error.cause?.code ?? error.message})`);
    }
  }
  if (down.length) throw new Error(`the stack is not ready:\n  ${down.join("\n  ")}`);
}

export function readClipMetas() {
  if (!existsSync(CLIPS)) return [];
  const out = [];
  for (const f of readdirSync(CLIPS)) {
    if (!f.endsWith(".json")) continue;
    const meta = JSON.parse(readFileSync(join(CLIPS, f), "utf8"));
    out.push({ ...meta, name: f.replace(/\.json$/, "") });
  }
  return out.sort((a, b) => sceneRank(a.id) - sceneRank(b.id));
}
