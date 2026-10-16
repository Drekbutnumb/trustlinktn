/**
 * The saved page (docs/design/saved-desktop; build map section 8c), against the real backend and
 * the demo seed: her saved things with what changed since, the kinds as tabs, her lists, a price
 * alert, "tout marquer comme vu"; a store's "Prix à suivre". Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("her saved things, what changed, the kinds and her lists", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/saved");
  await expect(page.getByTestId("saved")).toBeVisible();
  await expect(page.getByTestId("since-last-visit")).toContainText("Depuis votre dernière visite");
  await expect(page.getByTestId("saved-card").first()).toBeVisible();
  await page.getByTestId("saved-tab-product").click();
  await expect(page.getByTestId("saved-card").first()).toContainText("Produit");
  // the list itself (its "Gérer la liste « Cadeaux »" button comes next to it)
  await expect(page.getByRole("button", { name: /Cadeaux/ }).first()).toBeVisible();
});

test("'Tout marquer comme vu' clears what changed", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo account once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/saved");
  await expect(page.getByTestId("saved-card").first()).toBeVisible();
  const seen = page.getByTestId("mark-seen");
  test.skip(!(await seen.isVisible()), "nothing changed since the last visit in this seed");
  await seen.click();
  await expect(seen).toBeHidden();
});

test("a store sees 'Prix à suivre'", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/saved");
  await expect(page.getByTestId("price-watch")).toContainText("Prix à suivre");
});

test("a saved public dispute shows as followed on its page", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/saved");
  await page.getByTestId("saved-tab-dispute").click();
  const card = page.getByTestId("saved-card").first();
  await expect(card).toBeVisible();
  await card.getByRole("link").first().click();
  await expect(page.getByTitle("Suivre ce litige")).toHaveAttribute("aria-pressed", "true");
});

test("a Marché search can be saved", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/market?q=sac%20cuir");
  const save = page.getByTestId("save-search");
  await expect(save).toContainText("Enregistrer la recherche");
  await save.click();
  await expect(save).toContainText("Recherche enregistrée");
});
