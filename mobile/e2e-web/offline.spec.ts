import { API, demo, requireDevTools, signInAs } from "./helpers";
import { expect, test } from "./pw";

test("Offline: Mes commandes and the opened order stay readable, dated, without actions", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/orders");
  const row = page.getByTestId("order-row").first();
  await expect(row).toBeVisible();
  await row.getByRole("button").first().click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  const order = page.getByTestId("order").filter({ visible: true });
  await expect(order.getByTestId("order-status")).toBeVisible();
  await expect(order.getByTestId("offline-band")).toHaveCount(0);
  const reference =
    (await order
      .getByText(/ORD-[A-Z0-9]+/)
      .first()
      .textContent()) ?? "";
  expect(reference).toMatch(/ORD-/);

  await page.route(`${API}/**`, (route) => route.abort("internetdisconnected"));
  await page.reload();
  const saved = page.getByTestId("order").filter({ visible: true });
  await expect(saved.getByTestId("offline-band")).toContainText("Hors ligne · données du");
  await expect(saved).toContainText(reference);
  await expect(saved.getByTestId("order-open-dispute")).toBeDisabled();

  await page.goto("/orders");
  await expect(page.getByTestId("offline-band")).toBeVisible();
  await expect(page.getByTestId("order-row").first()).toBeVisible();
});
