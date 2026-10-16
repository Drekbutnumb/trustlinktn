/**
 * "Ma boutique › Produits": "Partager dans une communauté" opens the Communautés tab with the
 * composer open and the product in it (`/communities?share=<id>`), never Accueil. Read-only: the
 * post is not sent.
 */
import { demo, expectNoLabels, requireDevTools, signInAs } from "../helpers";
import { expect, test } from "../pw";

test("'Partager dans une communauté' opens the composer with the product", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.store);
  await page.goto("/dashboard/products");
  await expect(page.getByTestId("catalogue")).toBeVisible();

  // a published product of the store (only those can be shared)
  const card = page
    .getByTestId("catalogue-card")
    .filter({ has: page.getByTestId("share-community") })
    .first();
  await expect(card, "the seed gives Chic Store a published product").toBeVisible();
  const name = (await card.getAttribute("aria-label")) ?? "";
  expect(name, "the card names its product").not.toBe("");

  await card.getByTestId("share-community").click();
  await expect(page).toHaveURL(/\/communities\?share=[^&]+$/);
  await expect(page.getByTestId("composer")).toBeVisible();
  const preview = page.getByTestId("share-preview");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(name);
  await expectNoLabels(page);
});
