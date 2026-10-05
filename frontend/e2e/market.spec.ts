/**
 * The Marché and a product's window (docs/design/home-desktop.dc.html, feed = market; build map
 * section 6), against the real backend and the demo seed: public listing, totals for a governorate,
 * the search that understands words, the window with its thread. Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a guest browses the Marché: cards, totals for a governorate, the product window", async ({
  page,
}) => {
  await page.goto("/market");
  const market = page.getByTestId("market");
  await expect(market.getByTestId("market-card").first()).toBeVisible();
  const text = (await market.innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|recommandé|sponsoris/);

  await page.getByTestId("market-governorate").selectOption("sfax");
  await expect(market.getByTestId("card-total").first()).toContainText("au livreur");

  await market.getByRole("button", { name: /^Ouvrir / }).first().click();
  const win = page.getByTestId("product-window");
  await expect(win).toBeVisible();
  await expect(win.getByTestId("product-delivery")).toContainText("À donner au livreur");
  await expect(win.getByTestId("product-thread")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(win).toBeHidden();
});

test("the search understands Derja words and hashtags", async ({ page }) => {
  await page.goto("/market");
  const box = page.getByTestId("market-search");
  await box.fill("kattan");
  await box.press("Enter");
  await expect(page.getByTestId("understood-chip").first()).toBeVisible();
  await expect(page.getByTestId("market-card").first()).toBeVisible();
});

test("a signed-in buyer asks a question under a product", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/market");
  await page.getByTestId("market").getByRole("button", { name: /^Ouvrir / }).first().click();
  const thread = page.getByTestId("product-thread");
  await expect(thread).toBeVisible();
  const words = `Elle taille comment en M ? (${Date.now() % 100000})`;
  await thread.getByTestId("thread-input").fill(words);
  await thread.getByRole("button", { name: "Envoyer" }).click();
  await expect(thread.getByText(words)).toBeVisible();
});
