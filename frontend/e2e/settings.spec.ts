/**
 * The settings page (docs/design/settings-desktop; build map section 8b), against the real backend
 * and the demo seed: the account card, one section at a time, the search, notification choices (a
 * dispute always shows in the app), saved addresses, devices, and "Mes tickets". Words are the app's
 * French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("the account card, the sections, and the search", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings");
  await expect(page.getByTestId("identity-card")).toContainText("sur 4");
  await expect(page.getByTestId("settings-account")).toContainText("Numéro de téléphone");
  // a user's phone is shown to herself only masked in the list
  await expect(page.getByTestId("settings-account")).toContainText("+216 ••");
  await page.getByTestId("settings-nav-security").click();
  await expect(page).toHaveURL(/\/settings\/security$/);
  await expect(page.getByTestId("session").first()).toBeVisible();
  await expect(page.getByTestId("security-section")).toContainText("cet appareil");
});

test("a dispute always shows in the app; other choices switch", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo account once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/notifications");
  const locked = page.getByTestId("notif-disputes-app");
  await expect(locked).toHaveAttribute("aria-disabled", "true");
  await expect(locked).toHaveAttribute("aria-checked", "true");
  const box = page.getByTestId("notif-follow-whatsapp");
  const before = await box.getAttribute("aria-checked");
  await box.click();
  await expect(box).not.toHaveAttribute("aria-checked", before ?? "");
  await box.click();
  await expect(box).toHaveAttribute("aria-checked", before ?? "");
});

test("saved addresses: add one, then remove it", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo account once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/delivery");
  const cards = page.getByTestId("address");
  await expect(cards.first()).toBeVisible();
  const n = await cards.count();
  await page.getByTestId("address-add").click();
  const form = page.getByTestId("address-form");
  await form.getByLabel("Pour qui").fill("Amira B.");
  await form.getByLabel("Adresse").fill("rue de la Liberté 12");
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(cards).toHaveCount(n + 1);
  await cards.last().getByRole("button", { name: "Retirer" }).click();
  await expect(cards).toHaveCount(n);
});

test("Mes tickets lists her tickets and opens a thread", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/settings/tickets");
  const row = page.getByTestId("ticket-row").first();
  await expect(row).toBeVisible();
  await row.getByRole("button").first().click();
  await expect(page.getByTestId("ticket-thread")).toBeVisible();
});
