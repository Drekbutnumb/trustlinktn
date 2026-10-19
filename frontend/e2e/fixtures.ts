import {
  test as base,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

import fr from "../messages/fr.json";

export const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";

export const TIME_ZONE = "Africa/Tunis";

export interface StoreTruth {
  kind: string;
  display: string;
  claims_by_buyers: {
    under_review: number;
    under_review_by_type: Record<string, number>;
    under_final_review: number;
    under_final_review_by_type: Record<string, number>;
    reviewed_total: number;
    by_type: Record<string, number>;
    by_status: Record<string, number>;
    by_outcome: Record<string, number>;
    tier: string;
  };
  store: {
    owner_verified: boolean;
    verified_since: string | null;
    first_seen: string | null;
    current_handle: string | null;
    previous_handles: string[];
    name_changes: number;
    reviewed_claims: number;
    answered: number;
    settled: number;
  } | null;
  photos: {
    photos_indexed: number;
    also_on_other_stores: number;
    originals_registered: number;
    examples: unknown[];
  } | null;
  commerce: { orders_delivered_confirmed: number; distinct_buyers: number } | null;
  link_unresolved: boolean;
}

export async function lookupStore(request: APIRequestContext, url: string): Promise<StoreTruth> {
  const res = await request.post(`${API_ORIGIN}/api/v1/lookup/store`, {
    data: { url },
    headers: { "X-Client-Type": "web" },
  });
  expect(res.ok(), `POST /lookup/store ${url} answered ${res.status()}: ${await res.text()}`).toBe(
    true,
  );
  return (await res.json()) as StoreTruth;
}

export function monthLabel(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

export function historyMonthLabel(iso: string): string {
  const label = new Intl.DateTimeFormat("fr-FR", {
    month: "short",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
}

export const frConsole = {
  claimType: (code: string): string =>
    (fr.console.claimTypes as Record<string, string>)[code] ?? code.replace(/[_-]+/g, " "),
  status: (code: string): string =>
    (fr.console.statuses as Record<string, string>)[code] ?? code.replace(/[_-]+/g, " "),
  outcome: (code: string): string =>
    (fr.console.outcomes as Record<string, string>)[code] ?? code.replace(/[_-]+/g, " "),
  tierLabel: (tier: string): string =>
    (fr.console.tiers as Record<string, { label: string }>)[tier]?.label ?? tier,
};

export type BackendStatus = { up: true } | { up: false; reason: string };

const START_HINT =
  "Start it: `cd backend && uv run fastapi dev app/main.py` (Postgres/Redis/storage start by " +
  "themselves, cold start about 30 s). Demo data: " +
  '`uv run python -m app.demo.seed --yes-wipe --admin-phone "YOUR NUMBER"`.';

export async function checkBackend(origin = API_ORIGIN, timeoutMs = 5_000): Promise<BackendStatus> {
  try {
    const res = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) return { up: true };
    let detail = "";
    try {
      detail = ` Body: ${JSON.stringify(await res.json())}`;
    } catch {}
    return {
      up: false,
      reason:
        `Backend at ${origin} answered ${res.status} on /health (a service is down or still ` +
        `starting).${detail} ${START_HINT}`,
    };
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    return {
      up: false,
      reason: `Backend is down: ${origin}/health is unreachable (${why}). ${START_HINT}`,
    };
  }
}

export function requireBackend(backend: BackendStatus): void {
  base.skip(!backend.up, backend.up ? "" : backend.reason);
}

export async function requireDevTools(request: APIRequestContext): Promise<void> {
  let status = 0;
  try {
    status = (await request.get(`${API_ORIGIN}/api/v1/dev/personas`)).status();
  } catch {
    status = 0;
  }
  base.skip(status !== 200, `demo tools are off (GET /dev/personas answered ${status})`);
}

const SESSION_HINT_KEY = "tl_session_hint";

export async function signInAs(
  page: Page,
  persona: string,
  options: { guide?: "close" | "keep" } = {},
): Promise<string> {
  const res = await page.context().request.post("/api/v1/dev/login-as", {
    data: { key: persona },
    headers: { "X-Client-Type": "web" },
  });
  expect(res.status(), `POST /dev/login-as ${persona}: ${await res.text()}`).toBe(200);
  const token = ((await res.json()) as { access_token: string }).access_token;
  if (options.guide !== "keep") await setGuide(page, token, { action: "dismiss" });
  await page.addInitScript((key) => {
    if (window.sessionStorage.getItem("e2e-session-marker") === "1") return;
    window.sessionStorage.setItem("e2e-session-marker", "1");
    window.localStorage.setItem(key, "1");
  }, SESSION_HINT_KEY);
  return token;
}

export async function closeGuideWhenItOpens(page: Page): Promise<void> {
  await page.addLocatorHandler(page.getByTestId("guide-welcome"), async () => {
    await page.getByTestId("guide-dismiss").click();
  });
}

export async function setGuide(
  page: Page,
  token: string,
  body: { action: string; chapter?: string; step?: string },
): Promise<{ status: string; chapters_done: string[] }> {
  const res = await page.context().request.put("/api/v1/me/guide", {
    data: body,
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.status(), `PUT /me/guide ${body.action}: ${await res.text()}`).toBe(200);
  return (await res.json()) as { status: string; chapters_done: string[] };
}

export async function getGuide(
  page: Page,
  token: string,
): Promise<{ status: string; chapter: string | null; step: string | null }> {
  const res = await page.context().request.get("/api/v1/me/guide", {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  return (await res.json()) as { status: string; chapter: string | null; step: string | null };
}

export const demo = {
  stores: {
    corroborated: "tiktok.com/@bestdeals.tn.demo",
    corroboratedOldHandle: "tiktok.com/@bestdeals.demo",
    resolved: "instagram.com/chic.store.demo",
    underFinalReview: "instagram.com/montres.sousse.demo",
    unknown: "instagram.com/nouvelle.boutique.demo",
  },
  numbers: {
    anyTunisian: "+216 22 123 456",
    buyerWithRefusals: "+216 29 510 107",
    buyerWithRefusalsDigits: "29510107",
  },
  personas: {
    verifiedStoreOwner: "chic_owner",
    buyer: "buyer_amira",
    moderator: "moderator",
  },
} as const;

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
  const text = await page.evaluate(() => {
    const body = document.body.cloneNode(true) as HTMLElement;
    body.querySelectorAll("script, style, noscript, template").forEach((el) => el.remove());
    return body.textContent ?? "";
  });
  for (const word of LABEL_WORDS) {
    expect(text, `label word on a public page: ${word}`).not.toMatch(word);
  }
}

export class LandingPage {
  constructor(readonly page: Page) {}

  async goto(locale: "fr" | "ar" | "en" = "fr"): Promise<void> {
    await this.page.goto(locale === "fr" ? "/" : `/${locale}`);
  }

  get input(): Locator {
    return this.page.getByLabel(/lien (de boutique )?ou num[ée]ro/i);
  }

  get scanButton(): Locator {
    return this.page.getByRole("button", { name: /^(scanner|v[ée]rifier)$/i });
  }

  get buyerModeButton(): Locator {
    return this.page.getByRole("radio", { name: "Je suis acheteur" });
  }

  get storeModeButton(): Locator {
    return this.page.getByRole("radio", { name: "Je suis une boutique" });
  }

  get themeToggle(): Locator {
    return this.page.getByRole("button", { name: /changer de mode/i });
  }

  get console(): Locator {
    return this.page.locator("[data-slot='scan-console']");
  }

  tile(id: "replies" | "orders" | "nameChanges" | "photos"): Locator {
    return this.console.locator(`[data-tile='${id}']`);
  }

  get levelMap(): Locator {
    return this.page.locator("[data-feature='levels']");
  }

  get detected(): Locator {
    return this.page.getByText(/d[ée]tect[ée] :/i);
  }

  get assistantButton(): Locator {
    return this.page.getByRole("button", { name: "Assistant", exact: true });
  }

  get assistantPanel(): Locator {
    return this.page.getByRole("dialog", { name: "Assistant" });
  }

  get assistantInput(): Locator {
    return this.assistantPanel.getByRole("textbox", { name: /posez votre question/i });
  }

  async setMode(mode: "buyer" | "store"): Promise<void> {
    await (mode === "buyer" ? this.buyerModeButton : this.storeModeButton).click();
  }

  async scan(value: string): Promise<void> {
    await this.input.fill(value);
    await this.scanButton.click();
  }

  async expectIdle(): Promise<void> {
    await expect(this.console).toHaveAttribute("data-phase", "idle");
    const label = this.console.getByText("EN ATTENTE");
    await expect(label).toHaveCount(1);
    await expect(label).toBeVisible();
  }

  async theme(): Promise<string | null> {
    return this.page.locator("html").getAttribute("data-theme");
  }
}

type TestFixtures = { landing: LandingPage };
type WorkerFixtures = { backend: BackendStatus };

export const test = base.extend<TestFixtures, WorkerFixtures>({
  landing: async ({ page }, provide) => {
    await provide(new LandingPage(page));
  },
  backend: [
    async ({}, provide) => {
      await provide(await checkBackend());
    },
    { scope: "worker" },
  ],
});

export { expect };
