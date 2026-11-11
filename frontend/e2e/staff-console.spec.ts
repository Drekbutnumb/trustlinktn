import { expect, requireBackend, test } from "./fixtures";

const PASSWORD = "TrustDemo#2026";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(testInfo.project.name === "phone", "the console: desktop only");
  requireBackend(backend);
});

test("a moderator signs in on the console with e-mail and password", async ({ page }) => {
  await page.goto("/moderation/sign-in");
  await page.locator('input[type="email"]').fill("sana.team@demo.trustlink.test");
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/moderation(\?.*)?$/);
  await expect(page.getByTestId("moderation")).toBeVisible();
});

test("a moderator has no link to the staff page", async ({ page }) => {
  await page.goto("/moderation/sign-in");
  await page.locator('input[type="email"]').fill("sana.team@demo.trustlink.test");
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByTestId("moderation")).toBeVisible();
  await expect(page.locator('a[href$="/moderation/staff"]')).toHaveCount(0);
});

test("an administrator opens the staff accounts and sees the team", async ({ page }) => {
  await page.goto("/moderation/sign-in");
  await page.locator('input[type="email"]').fill("nour.team@demo.trustlink.test");
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByTestId("moderation")).toBeVisible();
  await page.locator('a[href$="/moderation/staff"]').first().click();
  await expect(page).toHaveURL(/\/moderation\/staff$/);
  await expect(page.getByText("sana.team@demo.trustlink.test")).toBeVisible();
  await expect(page.getByText("hedi.team@demo.trustlink.test")).toBeVisible();
});
