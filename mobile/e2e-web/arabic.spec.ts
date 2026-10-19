import { demo, requireDevTools, signInAs } from "./helpers";
import { expect, test, type Page } from "./pw";

async function direction(page: Page): Promise<string> {
  return page.getByTestId("profile-tab").evaluate((el) => getComputedStyle(el).direction);
}

async function xOf(page: Page, tab: string): Promise<number> {
  const box = await page.getByTestId(`tab-${tab}`).boundingBox();
  expect(box, `tab-${tab} is on screen`).not.toBeNull();
  return box!.x + box!.width / 2;
}

async function switchLocale(page: Page, label: string) {
  await page.getByTestId("locale-switch").getByRole("button", { name: label, exact: true }).click();
}

async function expectFrench(page: Page) {
  await expect(page.getByTestId("tab-home")).toContainText("Accueil");
  await expect.poll(() => direction(page)).toBe("ltr");
  expect(await xOf(page, "home")).toBeLessThan(await xOf(page, "communities"));
}

async function expectArabic(page: Page) {
  await expect(page.getByTestId("tab-home")).toContainText("الرئيسية");
  await expect(page.getByTestId("tab-check")).toContainText("تحقّق");
  await expect(page.getByTestId("profile-tab")).toContainText("التفضيلات");
  await expect(page.getByTestId("profile-tab")).toContainText("اللغة");
  await expect.poll(() => direction(page)).toBe("rtl");
  expect(await xOf(page, "home")).toBeGreaterThan(await xOf(page, "communities"));
}

test("a guest switches to العربية: right to left, Arabic words; then back to French", async ({
  page,
}) => {
  await page.goto("/profile");
  await expect(page.getByTestId("profile-tab")).toBeVisible();
  await expectFrench(page);

  await switchLocale(page, "العربية");
  await expectArabic(page);
  await expect(page.getByTestId("profile-tab")).toContainText("حسابك");
  await page.getByTestId("tab-home").click();
  await expect(page.getByTestId("home-screen")).toContainText("المجتمعات");
  await expect
    .poll(() => page.getByTestId("home-screen").evaluate((el) => getComputedStyle(el).direction))
    .toBe("rtl");
  await page.goto("/profile");
  await expectArabic(page);

  await switchLocale(page, "Français");
  await expectFrench(page);
  await expect(page.getByTestId("profile-tab")).toContainText(/préférences/i);
});

test("a buyer in Arabic: the account menu in Arabic, right to left; back to French", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/profile");
  await expect(page.getByTestId("profile-tab")).toContainText("@amira");
  await switchLocale(page, "العربية");
  await expectArabic(page);
  await expect(page.getByTestId("tab-claim")).toContainText("شكوى");
  await expect(page.getByTestId("menu-orders")).not.toContainText("Mes commandes");
  const row = page.getByTestId("menu-orders");
  const rowBox = (await row.boundingBox())!;
  const words = (await row
    .getByText(/\p{Script=Arabic}/u)
    .first()
    .boundingBox())!;
  expect(words.x + words.width).toBeGreaterThan(rowBox.x + rowBox.width / 2);

  await switchLocale(page, "Français");
  await expectFrench(page);
  await expect(page.getByTestId("menu-orders")).toContainText("Mes commandes");
});
