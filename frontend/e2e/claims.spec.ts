/**
 * Mes litiges and the claim window (docs/design/disputes-desktop.dc.html, claim-desktop.dc.html, build
 * map section 5), against the real backend and the demo seed. A claim needs a photo; it lands on its
 * dispute page. Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** A past day that changes with each run: one open claim per incident (same store, same day). */
function incidentDay(): string {
  const d = new Date(Date.now() - (30 + Math.floor(Math.random() * 300)) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("Mes litiges: the counts, the groups, a row opens its dispute", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes");
  await expect(page.getByRole("heading", { level: 1, name: "Mes litiges" })).toBeVisible();
  await expect(page.getByTestId("my-counts")).toBeVisible();
  const row = page.getByTestId("my-dispute-row").first();
  await expect(row).toBeVisible();
  const text = (await page.getByTestId("my-disputes").innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|voleur|gagn|perdu/);
  await row.click();
  await expect(page).toHaveURL(/\/disputes\/[0-9a-f-]{36}/);
});

test("a claim needs a photo, then lands on its dispute page", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes/new");
  const win = page.getByTestId("claim-window");
  await expect(win).toBeVisible();

  // 1 · who: a store, by its link (Enter confirms)
  const link = win.getByRole("textbox", { name: /Lien de la boutique/ });
  await link.fill(`https://www.${demo.stores.resolved}/`);
  await link.press("Enter");
  await expect(page.getByTestId("claim-preview")).toContainText("Chic Store");

  // 2 · what happened
  await win
    .getByRole("textbox", { name: /Racontez avec vos mots/ })
    .fill(
      "Commandée beige, reçue marron trois jours plus tard. La boutique dit que c'est la lumière de la photo.",
    );
  await win.getByRole("textbox", { name: /Titre/ }).fill("Robe reçue dans une autre couleur");
  await win.getByLabel("Date de l'incident").fill(incidentDay());

  // Without a photo it can't go.
  const send = page.getByTestId("claim-send");
  await expect(send).toBeDisabled();

  // 3 · a screenshot
  await win.locator('input[type="file"]').setInputFiles({
    name: "capture.png",
    mimeType: "image/png",
    buffer: PNG_1X1,
  });
  await expect(win.getByText("capture.png")).toBeVisible();
  await expect(send).toBeEnabled();

  // The public preview shows facts, no label.
  const preview = (await page.getByTestId("claim-preview").innerText()).toLowerCase();
  expect(preview).not.toMatch(/arnaqu|escroc|fraude|voleur/);

  await send.click();
  await expect(page).toHaveURL(/\/disputes\/[0-9a-f-]{36}/, { timeout: 15_000 });
  await expect(page.getByText("Robe reçue dans une autre couleur").first()).toBeVisible();
});
