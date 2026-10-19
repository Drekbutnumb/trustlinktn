import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, type APIRequestContext, type Locator, type Page } from "./pw";

export const API = process.env.API_ORIGIN ?? "http://127.0.0.1:8001";

const PERSONAS_PY = readFileSync(join(__dirname, "../../backend/app/demo/personas.py"), "utf8");

function demoPassword(): string {
  const found = PERSONAS_PY.match(/^DEMO_PASSWORD\s*=\s*"([^"]+)"/m)?.[1];
  if (!found) throw new Error("DEMO_PASSWORD not found in backend/app/demo/personas.py");
  return found;
}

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
    corroborated: "tiktok.com/@bestdeals.tn.demo",
    resolved: "instagram.com/chic.store.demo",
    unknown: "instagram.com/nouvelle.boutique.demo",
  },
} as const;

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

export async function authOf(
  request: APIRequestContext,
  key: string,
): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${(await loginAs(request, key)).access_token}` };
}

let marker = 0;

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
      if (window.sessionStorage.getItem(mark) === "1") return;
      window.sessionStorage.setItem(mark, "1");
      window.localStorage.setItem("tl_refresh_token", value);
    },
    [`e2e-session-${key}-${Date.now()}-${marker}`, token] as const,
  );
}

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

const LABEL_WORDS = [
  /\barnaqu(e|eur|euse)s?\b/i,
  /\bescroc(s|querie)?\b/i,
  /\bfraud(e|eur|euse|ulent)s?\b/i,
  /\bscam(mer|s)?\b/i,
  /\bcoupable\b/i,
  /\bna[9q]ab\b/i,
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

export async function expectNoLabelsIn(part: Locator): Promise<void> {
  const text = await part.innerText();
  for (const word of LABEL_WORDS) {
    expect(text, `label word on screen: ${word}`).not.toMatch(word);
  }
}

export function menuRow(page: Page, id: string) {
  return page.getByTestId(`menu-${id}`);
}
