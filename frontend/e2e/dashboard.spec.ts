/**
 * "Ma boutique" (docs/design/dashboard-desktop; build map section 9a), against the real backend and
 * the demo seed, as Chic Store's owner: the shared tabs, Aujourd'hui (tiles, the queue of the day),
 * Livraison (its sections, the money with the carriers), Réputation (six months, reviews),
 * Réglages (the rules). Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("Ma boutique opens on Aujourd'hui: tiles and the queue of the day", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard\/today$/);
  await expect(page.getByTestId("dashboard-tab-today")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("today")).toContainText("LA FILE DU JOUR");
  await expect(page.getByTestId("today-task").first()).toBeVisible();
});

test("the tabs lead to Livraison, Réputation and Réglages", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/today");
  await page.getByTestId("dashboard-tab-delivery").click();
  await expect(page).toHaveURL(/\/dashboard\/delivery/);
  await page.getByTestId("dashboard-sub-cash").click();
  await expect(page.getByTestId("delivery-cash")).toContainText("Chez les transporteurs");
  await page.getByTestId("dashboard-tab-reputation").click();
  await expect(page.getByTestId("reputation-public")).toContainText("Votre état, mois par mois");
  await page.getByTestId("dashboard-tab-settings").click();
  await page.getByTestId("dashboard-sub-rules").click();
  await expect(page.getByTestId("settings-rules")).toContainText(
    "Confirmer toute seule si le produit est en stock",
  );
});

test("the search bar finds a product of the store, and the keyboard opens it", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/today");
  const box = page.getByRole("combobox", { name: "Chercher dans ma boutique" });
  await box.fill("robe");
  const list = page.getByRole("listbox", { name: "Résultats" });
  await expect(list).toContainText(/Robe/i);
  // ArrowDown highlights the first result, Enter opens it (an order or a product)
  await box.press("ArrowDown");
  await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/(dashboard\/products\?product=|orders\/[^?]+\?as=store)/);
});

test("Réputation › Litiges reads the server's turn: only those to answer say so", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const token = await signInAs(page, demo.personas.verifiedStoreOwner);
  const res = await page.context().request.get("/api/v1/me/store/reputation", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const rep = (await res.json()) as { disputes: { to_answer: boolean }[] };
  await page.goto("/dashboard/reputation?sub=disputes");
  const rows = page.getByTestId("reputation-dispute-standing");
  await expect(rows).toHaveCount(rep.disputes.length);
  await expect(page.locator('[data-standing="toAnswer"]')).toHaveCount(
    rep.disputes.filter((d) => d.to_answer).length,
  );
});

test("a buyer cannot open Ma boutique", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/dashboard/today");
  await expect(page.getByTestId("dashboard-denied")).toBeVisible();
});

test("Analyse, Marché and Stock answer with the store's own numbers", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/analysis");
  await expect(page.getByTestId("analysis-per-day")).toBeVisible();
  await page.getByTestId("question-loss").click();
  await expect(page.getByTestId("answer-loss")).toContainText("colis sur");
  await page.getByTestId("dashboard-sub-reach").click();
  await expect(page.getByTestId("analysis-reach")).toContainText(
    "on ne vous dit jamais qui a regardé",
  );
  await page.getByTestId("dashboard-tab-market").click();
  await expect(page.getByTestId("market-prices")).toContainText("médiane");
  await page.getByTestId("dashboard-sub-demand").click();
  await expect(page.getByTestId("market-demand")).toContainText("Ce qui ne trouve rien");
  await page.goto("/dashboard/stock");
  await expect(page.getByTestId("stock-product").first()).toBeVisible();
});
