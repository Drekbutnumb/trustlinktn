/**
 * Shared Playwright fixtures for the TrustLinkTN web app.
 *
 * - `backend` (worker-scoped): pings the real backend once per worker. Tests that need the demo
 *   data call `requireBackend(backend)` and are skipped with a clear message when it is down.
 * - `landing` (test-scoped): locators for the landing page, named after the approved drawing
 *   (docs/design/landing-desktop.dc.html and landing-mobile.dc.html).
 * - `demo`: inputs from the demo seed (backend/app/demo/personas.py, docs/demo-script.md).
 * - `expectNoLabels(page)`: the wording hard rule (facts, never labels) checked on the whole page.
 *
 * Usage:
 *   import { demo, expect, requireBackend, test } from "./fixtures";
 *   test("scan", async ({ page, landing, backend }) => {
 *     requireBackend(backend);
 *     await landing.goto();
 *     await landing.scan(demo.stores.corroborated);
 *   });
 */
import {
  test as base,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

import fr from "../messages/fr.json";

/** Backend origin. The Next dev server proxies /api/* to it (next.config.ts, API_ORIGIN). */
export const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";

/** Time zone fixed by src/i18n/request.ts: dates in the report are formatted in it. */
export const TIME_ZONE = "Africa/Tunis";

/**
 * The part of `LookupOut` (docs/frontend-api-map.md 3.1) the landing scenarios compare the console
 * with. Read straight from the backend so the tests assert the seed's facts, never a copy of them.
 */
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

/** `POST /lookup/store {url}` as the console sends it: the truth the report must match. */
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

/** "mars 2026" for an ISO date, as the console's `useFormatter` prints it (fr, Africa/Tunis). */
export function monthLabel(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

/**
 * "Mars 2026", "Juil. 2026": the month column of the report's history tab (short month, first
 * letter capitalised like the drawing; fr, Africa/Tunis).
 */
export function historyMonthLabel(iso: string): string {
  const label = new Intl.DateTimeFormat("fr-FR", {
    month: "short",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
  return label.charAt(0).toLocaleUpperCase("fr-FR") + label.slice(1);
}

/** French labels of the console for backend codes (messages/fr.json, `console.*`). */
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

/**
 * GET {origin}/health (no /api/v1 prefix): 200 when Postgres, Redis and storage answer,
 * 503 while a service is still starting, network error when the API process is not running.
 */
export async function checkBackend(origin = API_ORIGIN, timeoutMs = 5_000): Promise<BackendStatus> {
  try {
    const res = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) return { up: true };
    let detail = "";
    try {
      detail = ` Body: ${JSON.stringify(await res.json())}`;
    } catch {
      // not JSON: nothing to add
    }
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

/** Skip the current test (or every test of a describe block) when the backend is down. */
export function requireBackend(backend: BackendStatus): void {
  base.skip(!backend.up, backend.up ? "" : backend.reason);
}

/**
 * The demo tools of the backend (api map 4.2: `/dev/*`, only with `APP_ENV=dev` and `DEMO_TOOLS`).
 * Skips the current test when they are off (`GET /dev/personas` answers 404).
 */
export async function requireDevTools(request: APIRequestContext): Promise<void> {
  let status = 0;
  try {
    status = (await request.get(`${API_ORIGIN}/api/v1/dev/personas`)).status();
  } catch {
    status = 0;
  }
  base.skip(status !== 200, `demo tools are off (GET /dev/personas answered ${status})`);
}

/** The session marker of src/lib/auth/hint.ts: without it the app start sends no refresh. */
const SESSION_HINT_KEY = "tl_session_hint";

/**
 * Sign in as a demo persona without the OTP screens (they are not built yet): `POST
 * /dev/login-as {key}` through the web origin, so the `tl_refresh` cookie lands in this browser
 * context exactly as after a real sign-in, then the session marker is written once (first
 * document of the tab, before the app starts) so the app restores the session from the cookie.
 * Call it before the first `goto`. No password or code is typed anywhere.
 *
 * The guide "Premiers pas" opens by itself on an account's first visit (docs/contracts/guide.md):
 * its window would cover the page a spec drives. So the persona's guide is closed here
 * ("Ne plus afficher", like the seed's `--guide-seen`), whatever the database; a spec about the
 * guide passes `{ guide: "keep" }` and sets the state it needs with `setGuide()`.
 * Returns the access token (for `setGuide()` and other calls made outside the page).
 */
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
    // Once per tab: a later sign-out must be able to remove the marker for good.
    if (window.sessionStorage.getItem("e2e-session-marker") === "1") return;
    window.sessionStorage.setItem("e2e-session-marker", "1");
    window.localStorage.setItem(key, "1");
  }, SESSION_HINT_KEY);
  return token;
}

/** One move of the account's guide "Premiers pas" (`PUT /me/guide`), with `signInAs()`'s token. */
/**
 * A brand-new account (signed up in the test) gets the guide's welcome on its first page: close it
 * ("Ne plus afficher") whenever it shows, so it never covers what the test clicks. Personas signed in
 * with `signInAs()` have theirs closed already.
 */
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

/** Where the account's guide stands (`GET /me/guide`). */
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

/** Inputs that exist in the demo seed. Store links are public; numbers are demo personas. */
export const demo = {
  stores: {
    /** 3 independent buyers, not answered, 4/4 photos also on other stores. */
    corroborated: "tiktok.com/@bestdeals.tn.demo",
    /** Old handle of the same store: renaming does not erase history. */
    corroboratedOldHandle: "tiktok.com/@bestdeals.demo",
    /** Resolved by agreement (refunded), originals registered, confirmed orders, ratings. */
    resolved: "instagram.com/chic.store.demo",
    /** One claim published by the AI fast-track, waiting for a moderator. */
    underFinalReview: "instagram.com/montres.sousse.demo",
    /** Not in the seed: all zeros, "nouvelle sur notre radar". */
    unknown: "instagram.com/nouvelle.boutique.demo",
  },
  numbers: {
    /** Any Tunisian number: in buyer mode the scanner shows the sign-up gate. */
    anyTunisian: "+216 22 123 456",
    /** buyer_problem persona: 2 refused parcels from 2 stores (store mode, buyer report). */
    buyerWithRefusals: "+216 29 510 107",
    /** Digits only, for "never in a URL" assertions. */
    buyerWithRefusalsDigits: "29510107",
  },
  personas: {
    verifiedStoreOwner: "chic_owner",
    buyer: "buyer_amira",
    moderator: "moderator",
  },
} as const;

/** Words that must never appear on a public page (hard rule: facts, never labels). */
const LABEL_WORDS = [
  /\barnaqu(e|eur|euse)s?\b/i,
  /\bescroc(s|querie)?\b/i,
  /\bfraud(e|eur|euse|ulent)s?\b/i,
  /\bscam(mer|s)?\b/i,
  /\bcoupable\b/i,
  /\bna[9q]ab\b/i,
  // "trusted" is on the never-shown list too (api map 2.7): the badge says "owner verified" only.
  // Arabic "موثوق" (trusted) is a different word from "موثَّق" (verified), which stays allowed.
  // "Carte de confiance" is the product's name for the facts card (the user's choice, 2026-10-16):
  // allowed as that name only, never as a label for a store or a person.
  /(?<!cartes?\s)\bde confiance\b/i,
  /\btrusted\b/i,
  /موثوق/,
];

/**
 * Fails when a label word is visible anywhere on the page, without exception: even the level-map
 * legend says "Aucune étiquette sur ce site" without quoting a word, and the owner-badge line no
 * longer quotes « de confiance » (docs/decisions.md, Frontend design).
 */
export async function expectNoLabels(page: Page): Promise<void> {
  const text = await page.evaluate(() => {
    const body = document.body.cloneNode(true) as HTMLElement;
    // Scripts carry the RSC payload (the whole message catalog), never shown to anyone.
    body.querySelectorAll("script, style, noscript, template").forEach((el) => el.remove());
    // A detached clone has no layout: textContent is the whole text, hidden parts included.
    return body.textContent ?? "";
  });
  for (const word of LABEL_WORDS) {
    expect(text, `label word on a public page: ${word}`).not.toMatch(word);
  }
}

/** The landing page, seen through the drawing's roles and French copy. */
export class LandingPage {
  constructor(readonly page: Page) {}

  /** "/" is French (no prefix); "/ar" and "/en" carry the locale. */
  async goto(locale: "fr" | "ar" | "en" = "fr"): Promise<void> {
    await this.page.goto(locale === "fr" ? "/" : `/${locale}`);
  }

  /** The paste box: labelled "Lien de boutique ou numéro" (desktop) / "Lien ou numéro" (phone). */
  get input(): Locator {
    return this.page.getByLabel(/lien (de boutique )?ou num[ée]ro/i);
  }

  /** The red button: "Scanner" in buyer mode, "Vérifier" in store mode. */
  get scanButton(): Locator {
    return this.page.getByRole("button", { name: /^(scanner|v[ée]rifier)$/i });
  }

  get buyerModeButton(): Locator {
    return this.page.getByRole("radio", { name: "Je suis acheteur" });
  }

  get storeModeButton(): Locator {
    return this.page.getByRole("radio", { name: "Je suis une boutique" });
  }

  /** Sun / moon button in the header (aria-label from the drawing). */
  get themeToggle(): Locator {
    return this.page.getByRole("button", { name: /changer de mode/i });
  }

  /**
   * The scan console (an <aside>, `data-slot="scan-console"`): "Console de scan" in buyer mode,
   * "Rapport acheteur" in store mode. Located by its slot so it is found in every locale.
   */
  get console(): Locator {
    return this.page.locator("[data-slot='scan-console']");
  }

  /** One of the four fact tiles of the report (`data-tile`, its number in `data-value`). */
  tile(id: "replies" | "orders" | "nameChanges" | "photos"): Locator {
    return this.console.locator(`[data-tile='${id}']`);
  }

  /** The level map block ("Carte des niveaux"); `data-current-tier` = tier of the last scan. */
  get levelMap(): Locator {
    return this.page.locator("[data-feature='levels']");
  }

  /** "Détecté : Instagram" / "Détecté : numéro tunisien" under the paste box. */
  get detected(): Locator {
    return this.page.getByText(/d[ée]tect[ée] :/i);
  }

  /** The round assistant button bottom-right (aria-label "Assistant"). */
  get assistantButton(): Locator {
    return this.page.getByRole("button", { name: "Assistant", exact: true });
  }

  /** The assistant panel (a non-modal dialog titled "Assistant"). */
  get assistantPanel(): Locator {
    return this.page.getByRole("dialog", { name: "Assistant" });
  }

  /** The one-line composer of the assistant ("Posez votre question…"). */
  get assistantInput(): Locator {
    return this.assistantPanel.getByRole("textbox", { name: /posez votre question/i });
  }

  async setMode(mode: "buyer" | "store"): Promise<void> {
    await (mode === "buyer" ? this.buyerModeButton : this.storeModeButton).click();
  }

  /** Types the value and presses the scan button. */
  async scan(value: string): Promise<void> {
    await this.input.fill(value);
    await this.scanButton.click();
  }

  /**
   * The console is idle: phase `idle` and the radar's "EN ATTENTE". Waits until exactly one
   * label is attached: right after a navigation the streamed copy of the page (React's hidden
   * `S:0` container) can still be in the DOM next to the hydrated one for a moment.
   */
  async expectIdle(): Promise<void> {
    await expect(this.console).toHaveAttribute("data-phase", "idle");
    const label = this.console.getByText("EN ATTENTE");
    await expect(label).toHaveCount(1);
    await expect(label).toBeVisible();
  }

  /** Current theme, from the attribute the tokens are keyed on. */
  async theme(): Promise<string | null> {
    return this.page.locator("html").getAttribute("data-theme");
  }
}

type TestFixtures = { landing: LandingPage };
type WorkerFixtures = { backend: BackendStatus };

// The second parameter is Playwright's `use` (provide the value); named `provide` here so the React
// hooks lint rule does not mistake it for React's `use`.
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
