/**
 * The holes filled in Paramètres, the new-store page and Enregistrés (build notes 2026-10-16,
 * package "settings-saved-account"), against the real backend and the demo seed: "Restrictions et
 * recours", the phone app's column of the notifications, who looked at her information, the help
 * answers, editing an address, "Annuler" after a change that saved itself; a store's verified
 * accounts; the saved page's tab in the address, "Annuler" after taking something off, a store's
 * "Chez vous". Words are the app's French messages.
 */
import {
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("Restrictions et recours: what limits the account, and her appeals", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/restrictions");
  const section = page.getByTestId("restrictions-section");
  await expect(section).toContainText("Restrictions de votre compte");
  await expect(section).toContainText("Mes recours");
  await expect(page.getByTestId("no-limits").or(page.getByTestId("limited-account"))).toBeVisible();
  await expectNoLabels(page);
});

test("notifications have a column for the phone app", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/notifications");
  await expect(page.getByTestId("notif-desk")).toContainText("Téléphone");
  await expect(page.getByTestId("notif-orders-push")).toBeVisible();
  // the bell of a dispute stays locked on
  await expect(page.getByTestId("notif-disputes-app")).toHaveAttribute("aria-disabled", "true");
});

test("a change that saved itself can be undone for five seconds", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo account once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/notifications");
  const box = page.getByTestId("notif-follow-whatsapp");
  const before = await box.getAttribute("aria-checked");
  await box.click();
  await expect(box).not.toHaveAttribute("aria-checked", before ?? "");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(box).toHaveAttribute("aria-checked", before ?? "");
});

test("privacy shows who looked at her information; help topics open their answer", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/privacy");
  await expect(page.getByTestId("settings-looked")).toContainText("Qui a regardé vos informations");
  await page.goto("/settings/help");
  const topic = page.getByTestId("help-topic").first();
  test.skip(!(await topic.isVisible().catch(() => false)), "the help centre is switched off");
  await topic.getByRole("button").click();
  await expect(page.getByTestId("help-answer")).toBeVisible();
});

test("an address is edited in place", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo account once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/delivery");
  const card = page.getByTestId("address").first();
  await expect(card).toBeVisible();
  await card.getByTestId("address-edit").click();
  const form = page.getByTestId("address-edit-form");
  const city = form.getByLabel("Ville");
  const was = await city.inputValue();
  await city.fill("La Marsa");
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByTestId("address").first()).toContainText("La Marsa");
  // put it back
  await page.getByTestId("address").first().getByTestId("address-edit").click();
  await page.getByTestId("address-edit-form").getByLabel("Ville").fill(was);
  await page.getByTestId("address-edit-form").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByTestId("address-edit-form")).toBeHidden();
});

test("a store's verified accounts: until when, verify again, add a page", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/settings/shop");
  const accounts = page.getByTestId("store-accounts");
  await expect(accounts).toContainText("Vérification de la boutique");
  const row = page.getByTestId("store-account").first();
  await expect(row).toBeVisible();
  await expect(row.getByTestId("store-account-until")).toContainText(/Vérifiée|terminée/);
  await page.getByTestId("account-add").click();
  await expect(page.getByTestId("account-link")).toBeVisible();
  await expect(page.getByTestId("business-number")).toContainText("Numéro professionnel");
});

test("Enregistrés: the tab is in the address", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/saved?kind=search");
  await expect(page.getByTestId("saved-tab-search")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("saved-tab-product").click();
  await expect(page).toHaveURL(/[?&]kind=product/);
  await expect(page.getByTestId("saved-tab-product")).toHaveAttribute("aria-selected", "true");
});

test("taking a saved thing off can be undone", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo account once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/saved?kind=product");
  const cards = page.getByTestId("saved-card");
  await expect(cards.first()).toBeVisible();
  const n = await cards.count();
  await cards.first().getByRole("button", { name: "Retirer" }).click();
  await expect(cards).toHaveCount(n - 1);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(cards).toHaveCount(n);
});

test("a store sees how often its products were saved this week, never who", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/saved");
  const band = page.getByTestId("saved-at-your-store");
  await expect(band).toContainText("Chez vous");
  await expect(band).toContainText("jamais qui");
  await expect(band).toHaveAttribute("href", /\/dashboard\/analysis\?sub=reach/);
});
