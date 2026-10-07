/**
 * The settings page, second part (docs/design/settings-desktop; build map section 8b-2), against the
 * real backend and the demo seed: the accounts she no longer wants to see, "Mes données", the
 * sensitive zone (checked, never run); a store's "Boutique" (pause), its privacy lines and "Vente
 * et livraison". Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a buyer's privacy: hidden accounts, her data, the sensitive zone", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/privacy");
  await expect(page.getByTestId("hidden-accounts")).toContainText(
    "Comptes que vous ne voulez plus voir",
  );
  await expect(page.getByTestId("my-data")).toContainText("Mes données");
  await page.getByTestId("danger-open").click();
  const go = page.getByTestId("danger-go");
  await expect(go).toBeDisabled();
  await page.getByTestId("danger-typed").fill("quelqu'un d'autre");
  await page.getByTestId("danger-password").fill("x");
  await expect(go).toBeDisabled();
});

test("'Préparer une copie' asks for her data", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "asks once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/privacy");
  const row = page.getByTestId("my-data");
  // wait for the row to know its state (a copy may already be asked from an earlier run)
  await expect(row).toContainText(/Préparer une copie|en préparation|Télécharger/);
  const ask = page.getByTestId("my-data-ask");
  if (await ask.isVisible()) await ask.click();
  await expect(page.getByTestId("my-data")).toContainText(
    /en préparation|Télécharger|déjà été demandée/,
  );
});

test("a store's sections: Boutique, its privacy lines, Vente et livraison", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/settings/shop");
  await expect(page.getByTestId("shop-section")).toContainText("Numéro professionnel");
  await expect(page.getByTestId("pause-row")).toContainText("Mettre la boutique en pause");
  await page.getByTestId("settings-nav-privacy").click();
  await expect(page.getByTestId("privacy-section")).toContainText(
    "Questions publiques sur mes produits",
  );
  await page.getByTestId("danger-open").click();
  await expect(page.getByTestId("danger-go")).toBeDisabled();
  // a store has no "Livraison": its address is "Vente et livraison"
  await page.goto("/settings/delivery");
  await expect(page.getByTestId("selling-section")).toContainText("Retrait en boutique");
});

test("a store pauses, then opens again", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo store, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/settings/shop");
  const sw = page.getByTestId("pause-switch");
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(page.getByTestId("pause-row")).toContainText("En pause depuis");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
});
