/**
 * Shared bits of the app's flow tests (browser build, phone size, e2e API with the demo seed).
 *
 * - `API`: the e2e API the browser preview talks to (src/lib/config.ts WEB_PREVIEW_API).
 * - `demo`: inputs from the demo seed (backend/app/demo/personas.py, the website's e2e/fixtures.ts);
 *   the demo password and the personas' numbers are read from personas.py itself (one source).
 * - `signInAs(page, key)`: a session without the sign-in screens, for the journeys that are not
 *   about signing in: `POST /dev/login-as` as the app does it (`X-Client-Type: app`, the refresh
 *   token in the body), then the token is put where the app keeps it in the browser build
 *   (localStorage `tl_refresh_token`, src/lib/storage.ts) before the next page load, once per tab.
 *   No password or code is typed anywhere. Call it before a `goto`.
 * - `expectNoLabels(page)`: the wording hard rule (facts, never labels) on the whole page.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, type APIRequestContext, type Locator, type Page } from "./pw";

export const API = process.env.API_ORIGIN ?? "http://127.0.0.1:8001";

const PERSONAS_PY = readFileSync(join(__dirname, "../../backend/app/demo/personas.py"), "utf8");

/** `DEMO_PASSWORD = "..."` of personas.py: every demo account signs in with it (dev demo only). */
function demoPassword(): string {
  const found = PERSONAS_PY.match(/^DEMO_PASSWORD\s*=\s*"([^"]+)"/m)?.[1];
  if (!found) throw new Error("DEMO_PASSWORD not found in backend/app/demo/personas.py");
  return found;
}

/** The national number of a persona of personas.py, digits only ("22510101"). */
export function phoneOf(key: string): string {
  const found = PERSONAS_PY.match(new RegExp(`Persona\\(\\s*"${key}",\\s*"([\\d ]+)"`))?.[1];
  if (!found) throw new Error(`persona ${key} not found in backend/app/demo/personas.py`);
  return found.replace(/\D/g, "");
}

export const demo = {
  password: demoPassword(),
  personas: {
    buyer: "buyer_amira",
    buyer2: "buyer_youssef",
    store: "chic_owner",
  },
  stores: {
    /** 3 independent buyers, not answered (the seed's main story). */
    corroborated: "tiktok.com/@bestdeals.tn.demo",
    /** Resolved by agreement, confirmed orders, ratings. */
    resolved: "instagram.com/chic.store.demo",
    /** Not in the seed: all zeros. */
    unknown: "instagram.com/nouvelle.boutique.demo",
  },
} as const;

/** A session of a demo persona, the way the phone gets it (both tokens in the body). */
export async function loginAs(
  request: APIRequestContext,
  key: string,
): Promise<{ access_token: string; refresh_token: string }> {
  const res = await request.post(`${API}/api/v1/dev/login-as`, {
    data: { key },
    headers: { "X-Client-Type": "app" },
  });
  expect(res.status(), `POST /dev/login-as ${key}: ${await res.text()}`).toBe(200);
  const body = (await res.json()) as { access_token: string; refresh_token?: string | null };
  expect(body.refresh_token, "login-as answered without a refresh token").toBeTruthy();
  return { access_token: body.access_token, refresh_token: body.refresh_token! };
}

/** `Authorization` headers of a fresh session of a demo persona (for API reads and clean-ups). */
export async function authOf(
  request: APIRequestContext,
  key: string,
): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${(await loginAs(request, key)).access_token}` };
}

let marker = 0;

/**
 * Signs the next page load in as `key` (see the file header). The persona's guide "Premiers pas"
 * is closed first (as the website's e2e `signInAs()` does: a guide another spec left on "Plus tard"
 * would open over the screen); `{ guide: "keep" }` leaves it as it is.
 */
export async function signInAs(
  page: Page,
  key: string,
  options: { guide?: "close" | "keep" } = {},
): Promise<void> {
  const session = await loginAs(page.context().request, key);
  if (options.guide !== "keep") {
    const res = await page.context().request.put(`${API}/api/v1/me/guide`, {
      data: { action: "dismiss" },
      headers: { Authorization: `Bearer ${session.access_token}`, "X-Client-Type": "app" },
    });
    expect(res.status(), `PUT /me/guide dismiss for ${key}: ${await res.text()}`).toBe(200);
  }
  const token = session.refresh_token;
  marker += 1;
  await page.addInitScript(
    ([mark, value]) => {
      // Once per tab: the app rotates the token afterwards, and a sign-out must stay signed out.
      if (window.sessionStorage.getItem(mark) === "1") return;
      window.sessionStorage.setItem(mark, "1");
      window.localStorage.setItem("tl_refresh_token", value);
    },
    [`e2e-session-${key}-${Date.now()}-${marker}`, token] as const,
  );
}

/** Demo tools of the API (`GET /dev/personas` = 200), else the test is skipped. */
export async function requireDevTools(request: APIRequestContext): Promise<void> {
  let status = 0;
  try {
    status = (await request.get(`${API}/api/v1/dev/personas`)).status();
  } catch {
    status = 0;
  }
  expect(status, `demo tools are off (GET ${API}/api/v1/dev/personas answered ${status})`).toBe(
    200,
  );
}

/** Words that must never be shown (hard rule: facts, never labels). Same list as the website's. */
const LABEL_WORDS = [
  /\barnaqu(e|eur|euse)s?\b/i,
  /\bescroc(s|querie)?\b/i,
  /\bfraud(e|eur|euse|ulent)s?\b/i,
  /\bscam(mer|s)?\b/i,
  /\bcoupable\b/i,
  /\bna[9q]ab\b/i,
  // "Carte de confiance" is the product's name for the facts card (the user's choice, 2026-10-16):
  // allowed as that name only, never as a label for a store or a person.
  /(?<!cartes?\s)\bde confiance\b/i,
  /\btrusted\b/i,
  /موثوق/,
];

export async function expectNoLabels(page: Page): Promise<void> {
  const text = await page.evaluate(() => document.body.innerText ?? "");
  for (const word of LABEL_WORDS) {
    expect(text, `label word on screen: ${word}`).not.toMatch(word);
  }
}

/** The same rule on one part of the screen (a screen whose help text quotes a word it never uses). */
export async function expectNoLabelsIn(part: Locator): Promise<void> {
  const text = await part.innerText();
  for (const word of LABEL_WORDS) {
    expect(text, `label word on screen: ${word}`).not.toMatch(word);
  }
}

/** The account menu row of the Profil tab (`menu-<id>`). */
export function menuRow(page: Page, id: string) {
  return page.getByTestId(`menu-${id}`);
}
