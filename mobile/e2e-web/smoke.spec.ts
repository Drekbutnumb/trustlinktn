import { expect, test } from "./pw";

test("a guest opens the app: Accueil, the phone bar, Vérifier, the Marché", async ({ page }) => {
  await page.goto("/home");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  for (const tab of ["home", "check", "communities"]) {
    await expect(page.getByTestId(`tab-${tab}`)).toBeVisible();
  }
  await expect(page.getByTestId("tab-claim")).toHaveCount(0); // a guest has no claim to file
  await page.getByTestId("tab-check").click();
  await expect(page).toHaveURL(/\/check/);
  await page.goto("/market");
  await expect(page.getByText(/Marché/).first()).toBeVisible();
});
