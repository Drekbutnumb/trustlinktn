/**
 * Orders on the Marché (docs/design/order-desktop, orders-desktop, dashboard-desktop tab orders; build
 * map section 7a), against the real backend and the demo seed: the buyer orders from the basket on the
 * ordering page, the store confirms it and gives it to the courier, the buyer follows it. Words are the
 * app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a buyer orders from the basket, the store confirms and ships, the buyer follows", async ({
  page,
  request,
}, testInfo) => {
  // One demo buyer, one basket: desktop and phone would order the same product at the same time.
  test.skip(testInfo.project.name !== "chromium", "the ordering flow runs once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/market");
  // start from an empty basket (the ordering page shows the store's whole group)
  await page.getByTestId("basket-button").click();
  const panel = page.getByTestId("basket-panel");
  await expect(panel).toBeVisible();
  const remove = panel.getByRole("button", { name: "Retirer" });
  await expect(panel.getByTestId("basket-empty").or(remove.first())).toBeVisible();
  for (let n = await remove.count(); n > 0; n--) {
    await remove.first().click();
    await expect(remove).toHaveCount(n - 1);
  }
  await panel.getByRole("button", { name: "Fermer" }).click();
  await page
    .getByTestId("market")
    .getByRole("button", { name: /^Ouvrir / })
    .first()
    .click();
  const win = page.getByTestId("product-window");
  await expect(win).toBeVisible();
  // choose a value in stock for each option, then "Commander": the ordering page opens in a new tab
  await expect(win.locator('[data-testid^="axis-"]').first()).toBeVisible();
  for (const axis of await win.locator('[data-testid^="axis-"]').all())
    await axis.locator("button:not([disabled])").first().click();
  const [checkout] = await Promise.all([
    page.context().waitForEvent("page"),
    win.getByTestId("order-now").click(),
  ]);
  await checkout.waitForURL(/\/checkout\?store=/);
  const order = checkout.getByTestId("checkout");
  await expect(order).toBeVisible();

  // 1 · the product: its options came from the window, so the page opens on the delivery
  await expect(checkout.getByTestId("checkout-governorate")).toBeVisible();
  // 2 · the delivery
  await order.getByRole("radio").first().click();
  await checkout.getByTestId("checkout-governorate").selectOption("sfax");
  await checkout.getByTestId("checkout-city").fill("Sakiet Ezzit");
  await checkout.getByTestId("checkout-address").fill("route de Tunis, km 4");
  await checkout.getByTestId("checkout-recipient").fill("Amira B.");
  await checkout.getByTestId("checkout-next").click();
  // 3 · what the store will see
  await checkout.getByTestId("checkout-consent").check();
  await checkout.getByTestId("checkout-next").click();
  // 4 · check and confirm
  await expect(checkout.getByTestId("checkout-confirm")).toBeDisabled();
  await checkout.getByTestId("checkout-commitment").check();
  await checkout.getByTestId("checkout-confirm").click();
  await expect(checkout.getByTestId("checkout-done")).toBeVisible();
  await expect(checkout.getByTestId("order-stamp")).toContainText("Commande passée");
  const reference = (await checkout.getByTestId("order-slip").innerText()).match(
    /ORD-[A-Z0-9]+/,
  )?.[0];
  expect(reference).toBeTruthy();

  // The store confirms and hands it to the courier.
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/orders");
  const row = page.getByTestId("store-order-row").filter({ hasText: reference! });
  await expect(row).toBeVisible();
  await row.getByRole("link").click();
  await page.getByTestId("store-confirm").click();
  await page.getByTestId("tracking-input").fill("AR99001");
  await page.getByTestId("store-ship").click();
  await expect(page.getByTestId("order")).toContainText("AR99001");
  const text = (await page.getByTestId("order").innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude/);
  // on its way: the store says what happened; a parcel back carries its reason (Analyse counts it)
  await page
    .getByRole("combobox", { name: "Pourquoi le colis est revenu" })
    .selectOption("wrong_address");
  await page.getByTestId("store-returned").click();
  await expect(page.getByTestId("store-returned")).toBeHidden();
});

test("Mes commandes groups the orders and opens one", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/orders");
  await expect(page.getByTestId("orders")).toBeVisible();
  const row = page.getByTestId("order-row").first();
  await expect(row).toBeVisible();
  await row.getByRole("link", { name: /Ouvrir la commande/ }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("route-line")).toBeVisible();
  await expect(page.locator('[data-testid="my-data"]:visible')).toBeVisible();
});
