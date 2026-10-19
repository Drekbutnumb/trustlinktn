import { API, authOf, requireDevTools } from "./helpers";
import { expect, test, type APIRequestContext, type Locator, type Page } from "./pw";

type Counters = Record<string, number | null>;

async function countersOf(request: APIRequestContext, key: string): Promise<Counters> {
  const counters = await request.get(`${API}/api/v1/me/counters`, {
    headers: await authOf(request, key),
  });
  expect(counters.ok()).toBe(true);
  return (await counters.json()) as Counters;
}

async function expectCounter(row: Locator, title: string, count: number | null | undefined) {
  if (count) await expect(row).toHaveText(`${title}${count > 99 ? "99+" : String(count)}`);
  else await expect(row).toHaveText(title);
}

async function switchTo(page: Page, key: string, name: string) {
  const row = page.getByTestId(`persona-${key}`);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByText(`Connecté en tant que ${name}`)).toBeVisible();
  await expect(row).toContainText("✓");
}

async function expectStoreMenu(page: Page, request: APIRequestContext) {
  const store = await countersOf(request, "chic_owner");
  await expectCounter(page.getByTestId("menu-dashboard"), "Ma boutique", store.store_to_do);
  await expectCounter(page.getByTestId("menu-disputes"), "Mes litiges", store.disputes_to_answer);
  await expectCounter(page.getByTestId("menu-messages"), "Messages", store.messages_unread);
  await expectCounter(page.getByTestId("menu-saved"), "Enregistrés", store.saved_unseen);
}

test("Comptes de démo: a buyer, then a store; the account menu and its counters follow", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await page.goto("/profile");
  await expect(page.getByTestId("profile-tab")).toBeVisible();
  await expect(page.getByTestId("demo-personas")).toBeVisible();
  await expect(page.getByTestId("menu-orders")).toHaveCount(0);
  await expect(page.getByTestId("tab-claim")).toHaveCount(0);

  await switchTo(page, "buyer_amira", "Amira (buyer)");
  const tab = page.getByTestId("profile-tab");
  await expect(tab).toContainText("@amira");
  await expect(tab).toContainText("Compte acheteur");
  await expect(page.getByTestId("menu-orders")).toBeVisible();
  await expect(page.getByTestId("menu-dashboard")).toHaveCount(0);
  await expect(page.getByTestId("tab-claim")).toBeVisible();
  const buyer = await countersOf(request, "buyer_amira");
  await expectCounter(page.getByTestId("menu-disputes"), "Mes litiges", buyer.disputes_to_answer);
  await expectCounter(page.getByTestId("menu-orders"), "Mes commandes", buyer.orders_to_act);
  await expectCounter(page.getByTestId("menu-messages"), "Messages", buyer.messages_unread);
  await expectCounter(page.getByTestId("menu-saved"), "Enregistrés", buyer.saved_unseen);

  await switchTo(page, "chic_owner", "Chic store (honest, Instagram)");
  await expect(tab).toContainText("@chic.shop");
  await expect(tab).toContainText("Boutique vérifiée");
  await expect(page.getByTestId("persona-buyer_amira")).not.toContainText("✓");
  await expect(page.getByTestId("menu-dashboard")).toBeVisible();
  await expect(page.getByTestId("menu-orders")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("profile-tab")).toContainText("@chic.shop");
  await expectStoreMenu(page, request);

  await page.getByTestId("menu-dashboard").click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("dashboard-tabs")).toBeVisible();
});

test("switching from a buyer to a store reloads the account menu's counters", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await page.goto("/profile");
  await switchTo(page, "buyer_amira", "Amira (buyer)");
  await expect(page.getByTestId("menu-orders")).toBeVisible();
  await switchTo(page, "chic_owner", "Chic store (honest, Instagram)");
  await expect(page.getByTestId("menu-dashboard")).toBeVisible();
  await expectStoreMenu(page, request);
});
