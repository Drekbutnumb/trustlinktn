/**
 * The new-store page `/setup` (build map section 1, drawing start-desktop) against the real
 * backend and the demo seed (scenario 18 of docs/demo-script.md):
 * - the seeded stores in each state: Atelier Lin (code not placed), Nouveau Shop (screenshot with
 *   a moderator), Jasmin Déco (verified, two of four steps done);
 * - the whole journey of a store born here, fresh on every run: sign-up through the API, the
 *   e-mail's 6-digit code typed in the window, the four steps, "Lever le rideau", the open screen.
 * Codes are read from the dev inbox (`GET /dev/inbox`), never faked.
 */
import type { APIRequestContext, Page } from "@playwright/test";

import {
  API_ORIGIN,
  closeGuideWhenItOpens,
  expect,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

type InboxItem = { to: string; text: string; channel: string };

async function inbox(request: APIRequestContext): Promise<InboxItem[]> {
  try {
    const res = await request.get(`${API_ORIGIN}/api/v1/dev/inbox?limit=50`);
    return (await res.json()) as InboxItem[];
  } catch {
    return []; // a dropped connection on a busy machine: the caller polls again
  }
}

/** Polls the dev inbox for the first message that `pick` reads a value from. */
async function fromInbox(
  request: APIRequestContext,
  pick: (item: InboxItem) => string | undefined,
  what: string,
): Promise<string> {
  for (let i = 0; i < 40; i += 1) {
    for (const item of await inbox(request)) {
      const value = pick(item);
      if (value) return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`nothing in the dev inbox: ${what}`);
}

/**
 * A new store born here, signed in in this browser: the three sign-up calls go through the web
 * origin, so the refresh cookie lands here as after the real form, then the session marker is
 * written before the app starts (as `signInAs` does).
 */
async function signUpStoreBornHere(page: Page, request: APIRequestContext, seed: number) {
  const digits = `2${String(Date.now() + seed * 7919).slice(-7)}`;
  const nickname = `e2e${(Date.now() + seed).toString(36)}`.slice(0, 20);
  const email = `${nickname}@exemple.tn`;
  const name = `Atelier ${nickname.slice(-5).toUpperCase()}`;
  const web = page.context().request;
  const headers = { "X-Client-Type": "web" };

  expect((await web.post("/api/v1/auth/signup/start", { data: { phone: digits } })).status()).toBe(
    202,
  );
  const code = await fromInbox(
    request,
    (item) =>
      item.channel === "sms" && item.to.replace(/\D/g, "").endsWith(digits)
        ? item.text.match(/\b(\d{6})\b/)?.[1]
        : undefined,
    `SMS to ${digits}`,
  );
  const verified = await web.post("/api/v1/auth/signup/verify-phone", {
    data: { phone: digits, code },
  });
  expect(verified.status()).toBe(200);
  const { signup_token } = (await verified.json()) as { signup_token: string };
  const created = await web.post("/api/v1/auth/signup", {
    headers,
    data: {
      signup_token,
      full_name: "Test Bout En Bout",
      nickname,
      email,
      password: "jasmin-Mer-47",
      account_type: "store",
      store_kind: "here",
      store_name: name,
    },
  });
  expect(created.status(), await created.text()).toBe(201);

  await page.addInitScript(() => {
    if (window.sessionStorage.getItem("e2e-session-marker") === "1") return;
    window.sessionStorage.setItem("e2e-session-marker", "1");
    window.localStorage.setItem("tl_session_hint", "1");
  });
  return { email, name };
}

/** Opens one step of "Mise en route" (one is open at a time; a click on an open one closes it). */
async function openStep(page: Page, title: string): Promise<void> {
  const header = page.getByRole("button", { name: new RegExp(`^${title}`) });
  if ((await header.getAttribute("aria-expanded")) !== "true") await header.click();
  await expect(header).toHaveAttribute("aria-expanded", "true");
}

test.describe("new store /setup", () => {
  test.beforeEach(async ({ backend, request }) => {
    requireBackend(backend);
    await requireDevTools(request);
  });

  test("a store whose code is not placed yet: the lock, then the window with its code", async ({
    page,
  }) => {
    await signInAs(page, "atelier_owner");
    await page.goto("/setup");

    const hero = page.getByTestId("setup-hero");
    await expect(
      hero.getByRole("heading", { name: /^Prouvez que .+ est à vous\.$/ }),
    ).toBeVisible();
    await expect(hero).toContainText(/TL-[A-Z0-9]{6}, valable 48 h/);
    await expect(page.getByTestId("setup-state")).toHaveText("à vérifier");
    await expect(page.getByTitle("Après la vérification")).toHaveCount(6);

    await hero.getByRole("button", { name: "Vérifier ma boutique" }).click();
    const dialog = page.getByRole("dialog", { name: "Vérifier votre boutique" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Publiez ce code sur votre page.").first()).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Vérifier maintenant" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(hero).toBeVisible(); // "Plus tard": the lock stays
  });

  test("a screenshot with a moderator: the page says so", async ({ page }) => {
    await signInAs(page, "newshop_owner");
    await page.goto("/setup");
    await expect(
      page.getByRole("heading", { name: "Un modérateur regarde votre capture d'écran." }),
    ).toBeVisible();
    await expect(page.getByTestId("setup-state")).toHaveText("vérification en cours");
  });

  test("a verified store getting ready: unlocked, two steps done, opening still off", async ({
    page,
  }) => {
    await signInAs(page, "jasmin_owner");
    await page.goto("/setup");
    await expect(page.getByText("DÉVERROUILLÉ")).toBeVisible();
    await expect(page.getByTestId("setup-state")).toHaveText("en préparation");
    const open = page.getByTestId("open-store");
    await expect(open).toHaveText("Encore 2 étapes avant d'ouvrir");
    await expect(open).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("live-preview")).toContainText("Jasmin Déco");
  });

  test("Remplir depuis ma page: the page's proposal fills the first step, nothing is saved", async ({
    page,
  }) => {
    // STO-8: the demo seed keeps a reading of Jasmin Déco's Facebook page (app/demo/store_prefill.py)
    await signInAs(page, "jasmin_owner");
    await page.goto("/setup");
    await openStep(page, "L'enseigne");
    const tagline = page.getByRole("textbox", { name: "Votre boutique en une phrase" });
    const saved = "Coussins et nappes brodés à la main, à Sousse.";
    await expect(tagline).toHaveValue(saved);

    const fill = page.getByTestId("prefill-button");
    await expect(fill).toHaveText("Remplir depuis ma page Facebook (phrase, catégorie, hashtags)");
    await fill.click();
    await expect(fill).toHaveText("Rempli depuis votre page Facebook ✓ : vérifiez et corrigez");
    await expect(fill).toHaveAttribute("aria-pressed", "true");
    // the line without the page's counters, its name and its phone number; its hashtags below
    await expect(tagline).toHaveValue(
      "Coussins, nappes et rideaux brodés à la main à Sousse. Commandes en message",
    );
    await expect(page.getByTestId("prefill-note")).toContainText(
      "Rien n'est enregistré avant « Enregistrer ».",
    );
    await expect(page.locator('[data-slot="hashtag"]', { hasText: "#broderie" })).toBeVisible();
    await expect(page.getByTestId("live-preview")).toContainText("rideaux brodés");

    // "Annuler": the form is as before, and nothing was saved (read again from the server)
    await page.getByTestId("prefill-undo").click();
    await expect(tagline).toHaveValue(saved);
    await expect(fill).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await openStep(page, "L'enseigne");
    await expect(page.getByRole("textbox", { name: "Votre boutique en une phrase" })).toHaveValue(
      saved,
    );
    await expect(page.locator('[data-slot="hashtag"]', { hasText: "#broderie" })).toHaveCount(0);
  });

  test("a store born here: the e-mail code, the four steps, then the shutter goes up", async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(120_000);
    await closeGuideWhenItOpens(page); // a new account: the guide's welcome on its first page
    const { email, name } = await signUpStoreBornHere(page, request, testInfo.workerIndex);
    await page.goto("/setup");

    // 1. Verify: the e-mail's 6 digits, typed in the window.
    const hero = page.getByTestId("setup-hero");
    await expect(
      hero.getByRole("heading", { name: `Confirmez votre e-mail : ${name} sera vérifiée.` }),
    ).toBeVisible();
    await hero.getByRole("button", { name: "Vérifier ma boutique" }).click();
    const dialog = page.getByRole("dialog", { name: "Vérifier votre boutique" });
    // "Renvoyer" makes the earlier code invalid: wait for a code this e-mail did not carry before
    const codeOf = (item: InboxItem) =>
      item.channel === "email" && item.to === email
        ? item.text.match(/^(?!.*https?:\/\/).*?(\d{6})\s*$/m)?.[1]
        : undefined;
    const before = new Set((await inbox(request)).map(codeOf).filter(Boolean));
    await dialog.getByRole("button", { name: "Renvoyer le message" }).click();
    const code = await fromInbox(
      request,
      (item) => {
        const value = codeOf(item);
        return value && !before.has(value) ? value : undefined;
      },
      `the new code e-mailed to ${email}`,
    );
    await dialog.getByRole("textbox", { name: "Chiffre 1 sur 6" }).fill(code);
    await expect(dialog.getByText(`${name} est vérifiée sur TrustLinkTN.`)).toBeVisible({
      timeout: 15_000,
    });
    await dialog.getByRole("button", { name: "Passer à la mise en route" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("DÉVERROUILLÉ")).toBeVisible();

    // 2. Prepare: the four steps (each saves itself; the steps' state comes from the server).
    const open = page.getByTestId("open-store");
    await expect(open).toHaveText("Encore 4 étapes avant d'ouvrir");

    await openStep(page, "L'enseigne");
    await expect(page.getByTestId("prefill-button")).toHaveCount(0); // no page elsewhere to read
    await page
      .getByRole("textbox", { name: "Votre boutique en une phrase" })
      .fill("Des sacs en cuir cousus à la main, à Tunis.");
    await page.getByRole("radio", { name: /Je fabrique/ }).check({ force: true }); // the input sits under its drawn tile
    await page.getByRole("checkbox", { name: "Fashion" }).check({ force: true }); // the input sits under its drawn tile
    await expect(open).toHaveText("Encore 3 étapes avant d'ouvrir", { timeout: 10_000 });

    await openStep(page, "La livraison");
    await page.getByRole("radio", { name: "Tunis", exact: true }).check({ force: true }); // the input sits under its drawn tile
    await page.getByRole("checkbox", { name: /Un transporteur/ }).check({ force: true }); // the input sits under its drawn tile
    await page.getByRole("radio", { name: /DT partout/ }).check({ force: true }); // the input sits under its drawn tile
    await expect(open).toHaveText("Encore 2 étapes avant d'ouvrir", { timeout: 10_000 });

    await openStep(page, "Les retours");
    await page.getByRole("radio", { name: /Échange à 7 jours/ }).check({ force: true }); // the input sits under its drawn tile
    await expect(open).toHaveText("Encore 1 étape avant d'ouvrir", { timeout: 10_000 });

    await openStep(page, "Un premier produit");
    await page.getByRole("button", { name: "Passer pour l'instant" }).click();
    await expect(open).toHaveText("Lever le rideau : ouvrir la boutique", { timeout: 10_000 });
    await expect(page.getByTestId("shop-front")).toHaveAttribute("data-shutter", "12");

    // 3. Open.
    await open.click();
    await expect(page.getByRole("heading", { name: `${name} est ouverte.` })).toBeVisible();
    await expect(page.getByTestId("setup-state")).toHaveText("ouverte");
    await expect(page.getByRole("link", { name: "Voir ma page" })).toHaveAttribute(
      "href",
      /\/stores\/atelier-/,
    );
    await expect(page.getByRole("img", { name: "Code QR de votre page" })).toBeVisible();
    await expect(page.getByText("ET MAINTENANT : VOTRE PREMIÈRE COMMANDE")).toBeVisible();
  });
});
