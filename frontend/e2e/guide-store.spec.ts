/**
 * "Visite guidée" in "Ma boutique" starts the store's chapter of the guide "Premiers pas". It moves the
 * guide of a persona other specs use, so it runs in the guide projects, after every other spec
 * (playwright.config.ts).
 */
import {
  demo,
  expect,
  requireBackend,
  requireDevTools,
  setGuide,
  signInAs,
  test,
} from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("'Visite guidée' starts the store's guide on its day, then its orders", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "guide-chromium", "one store persona: desktop only");
  await requireDevTools(request);
  const token = await signInAs(page, demo.personas.verifiedStoreOwner, { guide: "keep" });
  await setGuide(page, token, { action: "restart" });
  await setGuide(page, token, { action: "dismiss" });
  await page.goto("/dashboard/today");
  await page.getByTestId("dashboard-tour-open").click();
  const tour = page.getByTestId("guide-popover");
  await expect(tour).toContainText("Aujourd'hui");
  await page.getByTestId("guide-next").click();
  await expect(page).toHaveURL(/\/dashboard\/orders$/);
  await expect(tour).toContainText("Les commandes, du début à la fin");
  await page.getByTestId("guide-quit").click();
  await page.getByTestId("guide-quit-dismiss").click();
  await expect(page.getByTestId("guide-tour")).toHaveCount(0);
});
