/**
 * The directory of verified stores (`/stores`; decisions "The holes' product decisions": one rule for
 * both kinds of store), against the real backend and the demo seed (scene 20: Chic Store, Mode,
 * Dar Rayhana and Safa Créations published their card): both kinds side by side with their tags,
 * the filters in the URL, a neutral order, each card opening its store page; linked from the home's
 * "Boutiques vérifiées" ("Tout voir") and the Marché. Words are the app's French messages.
 */
import { API_ORIGIN, expect, expectNoLabels, requireBackend, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("both kinds of store side by side, each with its own tag, facts and no ranking", async ({
  page,
  request,
}) => {
  const api = await request.get(`${API_ORIGIN}/api/v1/directory/stores?limit=50`);
  expect(api.status()).toBe(200);
  const listed = (await api.json()) as { items: { verification_kind: string | null }[] };
  expect(listed.items.length).toBeGreaterThan(0);

  await page.goto("/stores");
  await expect(page.getByRole("heading", { level: 1, name: "Boutiques vérifiées" })).toBeVisible();
  const cards = page.getByTestId("directory-store");
  await expect(cards.first()).toBeVisible();
  await expect(cards).toHaveCount(Math.min(listed.items.length, 20));

  // a store with a page elsewhere says "Vérifiée"; a store born here never says it plainly
  const social = page.locator('[data-testid="directory-store"][data-kind="social"]');
  const native = page.locator('[data-testid="directory-store"][data-kind="native"]');
  await expect(social.first().getByTestId("directory-tag")).toHaveText("Vérifiée");
  await expect(native.first().getByTestId("directory-tag")).toHaveText("Vérifiée sur TrustLinkTN");

  // the order is one of the three neutral ones; the facts are the evidence state, never a score
  await expect(page.getByTestId("directory-sort-name")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Ordre neutre · rien n'est payé ni recommandé")).toBeVisible();
  await expect(cards.first().getByTestId("directory-tier")).toBeVisible();
  const text = (await page.getByTestId("directory").innerText()).toLowerCase();
  expect(text).not.toMatch(/score|meilleure|top \d/);
  await expectNoLabels(page);
});

test("the filters travel in the URL: the stores born here, a search, another order", async ({
  page,
}) => {
  await page.goto("/stores");
  await expect(page.getByTestId("directory-store").first()).toBeVisible();

  await page.getByTestId("directory-platform").selectOption("trustlinktn");
  await expect(page).toHaveURL(/\/stores\?platform=trustlinktn$/);
  const cards = page.getByTestId("directory-store");
  await expect(cards.first()).toBeVisible();
  for (const card of await cards.all()) await expect(card).toHaveAttribute("data-kind", "native");

  await page.getByTestId("directory-sort-followers").click();
  await expect(page).toHaveURL(/sort=followers/);
  await expect(page.getByTestId("directory-sort-followers")).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByRole("button", { name: "Effacer les filtres" }).first().click();
  await expect(page).toHaveURL(/\/stores\?sort=followers$/);

  await page.getByTestId("directory-search").fill("zzz-nothing-like-this");
  await expect(page).toHaveURL(/q=zzz-nothing-like-this/);
  await expect(page.getByTestId("directory-empty")).toContainText(
    "Aucune boutique de l'annuaire ne correspond à ces filtres.",
  );
});

test("a card opens its store page", async ({ page }) => {
  await page.goto("/stores");
  const link = page.getByTestId("directory-store-link").first();
  await expect(link).toHaveAttribute("href", /^\/stores\/[a-z0-9-]+$/);
  await link.click();
  await expect(page).toHaveURL(/\/stores\/[a-z0-9-]+$/);
  await expect(page.getByTestId("store-page")).toBeVisible();
});

test("the home's 'Boutiques vérifiées' and the Marché lead to the directory", async ({ page }) => {
  await page.goto("/home");
  const all = page.getByTestId("side-news-all");
  // the right column is hidden below 1181px: the link is there on a desktop
  if (await all.isVisible()) {
    await all.click();
    await expect(page).toHaveURL(/\/stores$/);
  }
  await page.goto("/market");
  const market = page.getByTestId("market-directory");
  if (await market.isVisible()) {
    await market.click();
    await expect(page).toHaveURL(/\/stores$/);
    await expect(page.getByTestId("directory")).toBeVisible();
  }
});
