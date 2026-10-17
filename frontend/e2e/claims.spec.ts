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
  // the photo is there: only "J'ai compris qui verra quoi" is left (step 4 below)
  await expect(page.getByTestId("claim-preview")).toBeVisible();

  // The proof carries a kind; the public preview shows facts, no label.
  await expect(win.getByTestId("proof-kind")).toHaveValue("other");
  const preview = (await page.getByTestId("claim-preview").innerText()).toLowerCase();
  expect(preview).not.toMatch(/arnaqu|escroc|fraude|voleur/);

  // 4 · sending waits for "J'ai compris qui verra quoi"
  await expect(send).toBeDisabled();
  await win.getByRole("checkbox", { name: "J'ai compris qui verra quoi" }).click();
  await expect(send).toBeEnabled();

  await send.click();
  // the sent state, then the dispute
  const sent = win.getByTestId("claim-sent");
  await expect(sent).toBeVisible({ timeout: 15_000 });
  await expect(sent).toContainText("RÉCLAMATION ENVOYÉE");
  await sent.getByRole("link", { name: "Voir le litige" }).click();
  await expect(page).toHaveURL(/\/disputes\/[0-9a-f-]{36}/, { timeout: 15_000 });
  await expect(page.getByText("Robe reçue dans une autre couleur").first()).toBeVisible();
});

test("a number or a wallet: never public, the private card instead", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes/new?about=number");
  const win = page.getByTestId("claim-window");
  await expect(win).toBeVisible();

  // D17 / Flouci pills under "a number"
  await win.getByTestId("provider-d17").click();
  await expect(win.getByTestId("provider-d17")).toHaveAttribute("aria-pressed", "true");
  const number = win.getByRole("textbox", { name: /portefeuille/ });
  await number.fill(demo.numbers.anyTunisian);
  await number.press("Enter");
  const target = win.getByTestId("claim-target");
  await expect(target).toContainText("D17");
  // never shown in full
  await expect(target).not.toContainText("123 456");

  await expect(page.getByTestId("claim-preview")).toHaveCount(0);
  const card = page.getByTestId("claim-private");
  await expect(card).toContainText("SIGNALEMENT PRIVÉ");
  await expect(card).toContainText("Pas de version publique");
  await expect(win.getByTestId("claim-before")).toContainText("Jamais public.");
});

test("a refused file is named, a proof can be removed", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes/new");
  const win = page.getByTestId("claim-window");
  await expect(win).toBeVisible();

  await win.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello"),
  });
  const refused = win.getByTestId("claim-refused");
  await expect(refused).toContainText("notes.txt");
  await expect(refused).toContainText("format non accepté");

  await win.locator('input[type="file"]').setInputFiles({
    name: "capture.png",
    mimeType: "image/png",
    buffer: PNG_1X1,
  });
  await expect(win.getByTestId("claim-proof")).toHaveCount(1);
  await win.getByRole("button", { name: "Retirer P1" }).click();
  await expect(win.getByTestId("claim-proof")).toHaveCount(0);
});

test("a click on the drop zone opens the file picker and the window stays in place", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/disputes/new");
  const win = page.getByTestId("claim-window");
  await expect(win).toBeVisible();
  const link = win.getByRole("textbox", { name: /Lien de la boutique/ });
  await link.fill(`https://www.${demo.stores.resolved}/`);
  await link.press("Enter");
  await expect(page.getByTestId("claim-preview")).toContainText("Chic Store");

  const chooser = page.waitForEvent("filechooser");
  await win.getByTestId("claim-drop").click();
  await (await chooser).setFiles({ name: "capture.png", mimeType: "image/png", buffer: PNG_1X1 });
  await expect(win.getByTestId("claim-proof")).toHaveCount(1);
  // The frame itself never scrolls: focusing the hidden file input once pulled the whole window up by
  // ~340 px (its header cut off, a blank band under the footer) until it was closed.
  expect(await win.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(win.getByRole("heading", { name: "Déposer une réclamation" })).toBeInViewport();
});

test("closing with something written asks first, and keeps the draft", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes/new");
  const win = page.getByTestId("claim-window");
  await win
    .getByRole("textbox", { name: /Racontez avec vos mots/ })
    .fill("Un brouillon à garder : commande passée, rien reçu depuis deux semaines.");
  await win.getByTestId("claim-close").click();
  const bar = win.getByTestId("claim-closing");
  await expect(bar).toContainText("Garder le brouillon ?");
  await bar.getByRole("button", { name: "Continuer" }).click();
  await expect(bar).toHaveCount(0);

  await win.getByTestId("claim-close").click();
  await win.getByTestId("claim-closing").getByRole("button", { name: "Garder et fermer" }).click();
  await expect(page).toHaveURL(/\/disputes$/);
});
