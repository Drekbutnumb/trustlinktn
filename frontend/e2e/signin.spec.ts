/**
 * Sign-in page (docs/design/signin-desktop.dc.html) against the real backend: password (phone or
 * e-mail), the neutral error, SMS code sign-in and the forgot-password flow. Every test creates
 * its own account through the real sign-up API (code read from the dev inbox), so the demo
 * personas' passwords are never changed and the tests can run again without re-seeding.
 */
import type { APIRequestContext, Page } from "@playwright/test";

import { API_ORIGIN, expect, requireBackend, requireDevTools, test } from "./fixtures";

const PASSWORD = "quiet-Harbor-lamp-73";

function freshPhone(seed: number): string {
  // random part: the chromium and phone projects run at the same time with the same seeds
  const salt = Math.floor(Math.random() * 1e7);
  return `2${String((Date.now() + seed * 7919 + salt) % 1e7).padStart(7, "0")}`;
}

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

/** A real account made through the sign-up API: returns its phone digits, e-mail, nickname. */
async function createAccount(request: APIRequestContext, seed: number) {
  const digits = freshPhone(seed);
  const nickname = `e2e${(Date.now() + seed).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const email = `${nickname}@exemple.tn`;
  const api = (path: string) => `${API_ORIGIN}/api/v1/auth${path}`;
  expect((await request.post(api("/signup/start"), { data: { phone: digits } })).status()).toBe(
    202,
  );
  const verify = await request.post(api("/signup/verify-phone"), {
    data: { phone: digits, code: await lastCode(request, digits) },
  });
  const { signup_token } = (await verify.json()) as { signup_token: string };
  const res = await request.post(api("/signup"), {
    data: {
      signup_token,
      full_name: "Test Connexion",
      nickname,
      email,
      password: PASSWORD,
      account_type: "buyer",
      language: "fr",
      platform: "web",
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { digits, email, nickname };
}

async function expectSignedIn(page: Page, nickname: string) {
  await expect(
    page.getByRole("heading", { name: new RegExp(`Bon retour, @${nickname}`) }),
  ).toBeVisible({
    timeout: 10_000,
  });
}

test.describe("sign-in", () => {
  test.beforeEach(async ({ backend, request }) => {
    requireBackend(backend);
    await requireDevTools(request);
  });

  test("password sign-in by e-mail, with no site header on the page", async ({ page, request }) => {
    const account = await createAccount(request, 11);
    await page.goto("/sign-in");
    await expect(page.getByRole("banner").getByRole("link", { name: "Se connecter" })).toHaveCount(
      0,
    );

    await page.getByLabel("Téléphone ou e-mail").fill(account.email);
    await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Se connecter", exact: true }).click();
    await expectSignedIn(page, account.nickname);
  });

  test("a wrong password gets the neutral message, then the phone number works", async ({
    page,
    request,
  }) => {
    const account = await createAccount(request, 12);
    await page.goto("/sign-in");
    await page.getByLabel("Téléphone ou e-mail").fill(account.digits);
    await page.locator('input[autocomplete="current-password"]').fill("not-the-password-1");
    await page.getByRole("button", { name: "Se connecter", exact: true }).click();
    await expect(page.getByText("Identifiant ou mot de passe incorrect.")).toBeVisible();

    await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Se connecter", exact: true }).click();
    await expectSignedIn(page, account.nickname);
  });

  test("SMS code sign-in with the real code", async ({ page, request }) => {
    const account = await createAccount(request, 13);
    await page.goto("/sign-in");
    await page.getByRole("tab", { name: "Code SMS" }).click();
    await page.getByLabel("Numéro de téléphone").fill(account.digits);
    await page.getByRole("button", { name: "Recevoir le code" }).click();
    // Read the inbox only once the new code was sent (the sign-up code is older).
    await expect(page.getByText(/Code envoyé au/)).toBeVisible();
    const code = await lastCode(request, account.digits);
    await page.getByRole("textbox", { name: "Code reçu par SMS" }).fill(code);
    await expectSignedIn(page, account.nickname);
  });

  test("forgot password: real SMS code, new password, signed in", async ({ page, request }) => {
    const account = await createAccount(request, 14);
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Mot de passe oublié ?" }).click();
    await page.getByLabel("Numéro de téléphone du compte").fill(account.digits);
    await page.getByRole("button", { name: "Recevoir un code" }).click();
    // The reset code is the newest SMS for this number (the sign-up one came before).
    await expect(page.getByRole("heading", { name: "Le code reçu par SMS" })).toBeVisible();
    const code = await lastCode(request, account.digits);
    await page.getByRole("textbox", { name: "Code reçu par SMS" }).fill(code);
    await page.getByLabel("Nouveau mot de passe").fill("new-Jasmin-2026");
    await page.getByRole("button", { name: "Enregistrer et me connecter" }).click();
    await expectSignedIn(page, account.nickname);
  });
});
