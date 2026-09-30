/**
 * Sign-up page (docs/design/signup-desktop.dc.html) against the real backend: the SMS code is
 * read from the dev inbox (`GET /dev/inbox`), never faked. Each run uses a fresh number and
 * nickname, so the tests can run again without re-seeding.
 */
import type { APIRequestContext, Page } from "@playwright/test";

import { API_ORIGIN, expect, requireBackend, requireDevTools, test } from "./fixtures";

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
});
