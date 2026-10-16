/**
 * Sign-up page (docs/design/signup-desktop.dc.html) against the real backend: the SMS code is
 * read from the dev inbox (`GET /dev/inbox`), never faked. Each run uses a fresh number and
 * nickname, so the tests can run again without re-seeding.
 */
import type { APIRequestContext, Page } from "@playwright/test";

import {
  API_ORIGIN,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  test,
} from "./fixtures";

/** A Tunisian number nobody has: 2 + 7 digits from the clock and the worker. */
function freshPhone(seed: number): string {
  return `2${String(Date.now() + seed * 7919).slice(-7)}`;
}

function freshNickname(seed: number): string {
  return `e2e${(Date.now() + seed).toString(36)}`.slice(0, 20);
}

/** The 6 digits of the last SMS sent to `+216<digits>` (polls the dev inbox briefly). */
async function lastCode(request: APIRequestContext, digits: string): Promise<string> {
  for (let i = 0; i < 20; i += 1) {
    let items: { to: string; text: string; channel: string }[] = [];
    try {
      const res = await request.get(`${API_ORIGIN}/api/v1/dev/inbox?limit=50`);
      items = (await res.json()) as typeof items;
    } catch {
      // A dropped connection on a busy machine: try again.
    }
    const sms = items.find(
      (item) => item.channel === "sms" && item.to.replace(/\D/g, "").endsWith(digits),
    );
    const code = sms?.text.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no SMS for +216${digits} in the dev inbox`);
}

async function startWithPhone(
  page: Page,
  request: APIRequestContext,
  digits: string,
): Promise<string> {
  await page.goto("/sign-up");
  await page.getByLabel("Numéro de téléphone").fill(digits);
  await page.getByRole("button", { name: "Recevoir le code par SMS" }).click();
  return lastCode(request, digits);
}

/** The last e-mail the app sent to `address` (polls the dev inbox briefly). */
/**
 * The newest e-mail to `address` in the dev inbox; `notBefore`: the texts already there (a resent
 * e-mail replaces the earlier link, so the caller waits for one it has not seen).
 */
async function lastEmail(
  request: APIRequestContext,
  address: string,
  notBefore: ReadonlySet<string> = new Set(),
): Promise<string> {
  for (let i = 0; i < 20; i += 1) {
    let items: { to: string; text: string; channel: string }[] = [];
    try {
      const res = await request.get(`${API_ORIGIN}/api/v1/dev/inbox?limit=50`);
      items = (await res.json()) as typeof items;
    } catch {
      // A dropped connection on a busy machine: try again.
    }
    const mail = items.find(
      (item) => item.channel === "email" && item.to === address && !notBefore.has(item.text),
    );
    if (mail) return mail.text;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no e-mail for ${address} in the dev inbox`);
}

/** The texts of the e-mails to `address` in the dev inbox now. */
async function emailsTo(request: APIRequestContext, address: string): Promise<string[]> {
  try {
    const res = await request.get(`${API_ORIGIN}/api/v1/dev/inbox?limit=50`);
    const items = (await res.json()) as { to: string; text: string; channel: string }[];
    return items.filter((i) => i.channel === "email" && i.to === address).map((i) => i.text);
  } catch {
    return [];
  }
}

/** The phone and code steps done: the profile form is open. */
async function openProfile(page: Page, request: APIRequestContext, digits: string): Promise<void> {
  const code = await startWithPhone(page, request, digits);
  await page.getByRole("textbox", { name: "Code reçu par SMS" }).fill(code);
  await expect(page.getByRole("region", { name: "Votre profil" })).toBeVisible({
    timeout: 10_000,
  });
}

async function fillAccount(page: Page, nickname: string): Promise<void> {
  await page.getByLabel("Nom complet").fill("Test Bout En Bout");
  await page.getByLabel("Pseudo").fill(nickname);
  await expect(page.getByText("Disponible")).toBeVisible();
  await page.getByLabel("E-mail").fill(`${nickname}@exemple.tn`);
  await page.getByLabel("Mot de passe", { exact: true }).fill("jasmin-Mer-47");
  await page.getByLabel("Confirmer").fill("jasmin-Mer-47");
}

const chooseStore = (page: Page) =>
  page.getByRole("radiogroup", { name: "Vous êtes" }).getByRole("radio", { name: /Boutique/ });

/** A 1x1 PNG: a real image the backend accepts as a `profile_screenshot` upload. */
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("sign-up", () => {
  test.beforeEach(async ({ backend, request }) => {
    requireBackend(backend);
    await requireDevTools(request);
  });

  test("a buyer creates an account with the real SMS code and is signed in", async ({
    page,
    request,
  }) => {
    const digits = freshPhone(1);
    const nickname = freshNickname(1);
    const code = await startWithPhone(page, request, digits);

    await page.getByRole("textbox", { name: "Code reçu par SMS" }).fill(code);
    await expect(page.getByRole("region", { name: "Votre profil" })).toBeVisible({
      timeout: 10_000,
    });

    await page.getByLabel("Nom complet").fill("Test Bout En Bout");
    await page.getByLabel("Pseudo").fill(nickname);
    await expect(page.getByText("Disponible")).toBeVisible();
    await page.getByLabel("E-mail").fill(`${nickname}@exemple.tn`);
    await page.getByLabel("Mot de passe", { exact: true }).fill("jasmin-Mer-47");
    await page.getByLabel("Confirmer").fill("jasmin-Mer-47");
    await page.getByRole("button", { name: "Créer mon compte" }).click();

    await expect(
      page.getByRole("heading", { name: new RegExp(`Bienvenue, @${nickname}`) }),
    ).toBeVisible({
      timeout: 10_000,
    });
    // Signed in: the header shows the account instead of "Se connecter".
    await expect(page.getByRole("banner").getByRole("link", { name: "Se connecter" })).toHaveCount(
      0,
    );
  });

  test("a wrong code says how many tries are left, and a taken nickname offers another", async ({
    page,
    request,
  }) => {
    const digits = freshPhone(2);
    const code = await startWithPhone(page, request, digits);

    await page
      .getByRole("textbox", { name: "Code reçu par SMS" })
      .fill(code === "000000" ? "111111" : "000000");
    await expect(page.getByText("Code incorrect · 4 essais restants").first()).toBeVisible();

    await expect(page.getByRole("textbox", { name: "Code reçu par SMS" })).toHaveValue("", {
      timeout: 5_000,
    });
    await page.getByRole("textbox", { name: "Code reçu par SMS" }).fill(code);
    await expect(page.getByRole("region", { name: "Votre profil" })).toBeVisible({
      timeout: 10_000,
    });

    // `amira` belongs to a demo persona.
    await page.getByLabel("Pseudo").fill("amira");
    await expect(page.getByRole("button", { name: /Prendre @amira\.tn/ })).toBeVisible();
  });

  // The store part of the drawing: "Votre boutique a-t-elle déjà une page ailleurs ?".
  // Needs the backend's store-born-here part (`store_kind: "here"`, `native_store`).
  test("a store born here: its name, then its e-mail is its verification", async ({
    page,
    request,
  }) => {
    const digits = freshPhone(3);
    const nickname = freshNickname(3);
    const storeName = `Dar E2E ${Date.now().toString(36)}`;
    await openProfile(page, request, digits);

    await chooseStore(page).click();
    const question = page.getByRole("radiogroup", {
      name: "Votre boutique a-t-elle déjà une page ailleurs ?",
    });
    await expect(question.getByRole("radio", { name: /Oui, elle a une page/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await question.getByRole("radio", { name: /Non, elle commence ici/ }).click();
    // The link goes away, the name takes its place with the live hint.
    await expect(page.getByLabel("Lien de votre boutique")).toHaveCount(0);
    await expect(page.getByText("C'est le nom affiché sur votre page.")).toBeVisible();
    await page.getByLabel("Nom de votre boutique").fill("Da");
    await expect(page.getByText("Trois lettres au moins.")).toBeVisible();
    await page.getByLabel("Nom de votre boutique").fill(storeName);
    await expect(page.getByText(/Bon nom pour l'instant./)).toBeVisible();
    await fillAccount(page, nickname);
    await expect(page.getByLabel("E-mail")).toHaveAccessibleDescription(
      "Obligatoire pour une boutique qui commence ici : confirmer cet e-mail, c'est sa vérification.",
    );
    await page.getByRole("button", { name: "Créer mon compte" }).click();

    // The last step is "Confirmez votre e-mail", not a code to paste.
    await expect(page.getByRole("heading", { name: "Confirmez votre e-mail" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("heading", { name: "Vérifiez votre boutique" })).toHaveCount(0);
    const ending = page.locator('[data-slot="native-ending"]');
    await expect(ending).toContainText(storeName);
    await expect(ending).toContainText(`${nickname[0]}•••@exemple.tn`);
    await expect(ending).not.toContainText(`${nickname}@exemple.tn`);
    await expect(ending).toContainText(
      "Ce badge vaut pour TrustLinkTN seulement. Pour commencer : 5 commandes en cours au plus, jusqu'à 3 commandes terminées.",
    );
    await expect(page.getByLabel("Importer une capture de ma page")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Plus tard" })).toHaveAttribute("href", "/setup");

    // The link was not opened yet.
    await page.getByRole("button", { name: "J'ai ouvert le lien" }).click();
    await expect(page.locator('[data-slot="native-not-yet"]')).toContainText("Pas encore confirmé");

    // "Renvoyer" sends the link now; opening it is what the e-mail page does (POST the token). The
    // earlier link stops working: wait for the new e-mail.
    const sent = new Set(await emailsTo(request, `${nickname}@exemple.tn`));
    await page.getByRole("button", { name: "Renvoyer" }).click();
    await expect(page.getByRole("button", { name: "Envoyé ✓" })).toBeVisible();
    const mail = await lastEmail(request, `${nickname}@exemple.tn`, sent);
    const token = mail.match(/token=([\w-]+)/)?.[1];
    expect(token, "the e-mail holds a confirmation link").toBeTruthy();
    const verified = await request.post(`${API_ORIGIN}/api/v1/auth/email/verify`, {
      data: { token },
    });
    expect(verified.status()).toBe(200);
    expect(await verified.json()).toMatchObject({ native_store_verified: true });

    await page.getByRole("button", { name: "J'ai ouvert le lien" }).click();
    await expect(page.locator('[data-slot="native-verified"]')).toContainText(
      `E-mail confirmé : ${storeName} est vérifiée sur TrustLinkTN.`,
    );
    await expect(page.getByRole("link", { name: "Continuer vers ma boutique" })).toHaveAttribute(
      "href",
      "/setup",
    );
    await expectNoLabels(page);
  });

  test("a store with a page imports a real screenshot, shown back, then goes on", async ({
    page,
    request,
  }) => {
    const digits = freshPhone(4);
    const nickname = freshNickname(4);
    await openProfile(page, request, digits);

    await chooseStore(page).click();
    await page.getByLabel("Lien de votre boutique").fill(`instagram.com/e2e.${nickname}`);
    await fillAccount(page, nickname);
    await page.getByRole("button", { name: "Créer mon compte" }).click();

    await expect(page.getByRole("heading", { name: "Vérifiez votre boutique" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Le code reste valable 48 h.")).toBeVisible();
    await expect(page.locator('[data-slot="store-code"]')).toContainText("TL-");

    // A real file picker: the input takes images only.
    const picker = page.getByLabel("Importer une capture de ma page");
    await expect(picker).toHaveAttribute("accept", "image/png,image/jpeg,image/webp");
    await picker.setInputFiles({ name: "capture-bio.png", mimeType: "image/png", buffer: PNG_1X1 });

    const row = page.locator('[data-slot="shot-import"]');
    await expect(row).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
    await expect(row).toContainText("capture-bio.png");
    await expect(row).toContainText(
      "1 Ko · importée ✓ · un modérateur vérifie, en moins de 24 heures",
    );

    // "Retirer" drops it: the picker is back, nothing was handed to a moderator.
    await row.getByRole("button", { name: "Retirer" }).click();
    await expect(row).toHaveAttribute("data-state", "none");
    await picker.setInputFiles({ name: "capture-bio.png", mimeType: "image/png", buffer: PNG_1X1 });
    await expect(row).toHaveAttribute("data-state", "ready", { timeout: 15_000 });

    // "Continuer" hands it to the moderators (POST /stores/ownership/{id}/screenshot), then the set-up.
    const handedOver = page.waitForResponse(
      (response) =>
        response.url().includes("/stores/ownership/") &&
        response.url().endsWith("/screenshot") &&
        response.request().method() === "POST",
    );
    await row.getByRole("button", { name: "Continuer" }).click();
    expect((await handedOver).status()).toBe(200);
    await expect(page).toHaveURL(/\/setup$/);
  });
});
