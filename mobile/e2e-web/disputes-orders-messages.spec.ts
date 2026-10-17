/**
 * The buyer's own lists, reached from Profil's account menu (the website's left menu): Mes litiges
 * (rows that unfold in place, then open the thread), Mes commandes (groups, one order with its route
 * line), Messages (conversations only around a product or an order; one opens). Read-only: nothing is
 * answered or sent.
 */
import { demo, expectNoLabelsIn, requireDevTools, signInAs } from "./helpers";
import { expect, test } from "./pw";

test.beforeEach(async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/profile");
  await expect(page.getByTestId("profile-tab")).toContainText("@amira");
});

test("Mes litiges: the counts, a row unfolds in place, then opens its thread", async ({ page }) => {
  await page.getByTestId("menu-disputes").click();
  await expect(page).toHaveURL(/\/disputes$/);
  const screen = page.getByTestId("my-disputes");
  await expect(screen).toBeVisible();
  await expect(page.getByTestId("my-counts")).toBeVisible();
  await expect(page.getByTestId("my-tabs")).toBeVisible();

  const row = page.getByTestId("my-dispute-row").first();
  await expect(row).toBeVisible();
  // the row's head (its expanded state is not exposed on the web build: see the details instead)
  const head = row.getByRole("button").first();
  const details = row.getByTestId("my-dispute-details");
  if ((await details.count()) > 0) {
    await head.click(); // start folded
    await expect(details).toHaveCount(0);
  }
  await head.click();
  await expect(details).toBeVisible();
  await expectNoLabelsIn(screen);
  // folds again
  await head.click();
  await expect(details).toHaveCount(0);
  await head.click();
  // its button opens the thread (to answer, or just to read)
  const go = row.getByTestId("my-dispute-reply").or(row.getByTestId("my-dispute-open")).first();
  await go.click();
  await expect(page).toHaveURL(/\/disputes\/[0-9a-zA-Z-]+$/);
  await expect(page.getByTestId("dispute-thread").filter({ visible: true })).toBeVisible();
});

test("Mes commandes: the groups, one order opens with its route line", async ({ page }) => {
  // the order says whether it has a review (`rated`): its page never asks GET …/review
  const reviewReads: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "GET" && /\/me\/orders\/[^/]+\/review/.test(r.url()))
      reviewReads.push(r.url());
  });
  await page.getByTestId("menu-orders").click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByTestId("orders")).toBeVisible();
  await expect(page.getByTestId("orders-facts")).toBeVisible();
  // "En attente" (the store confirms or packs) apart from "En route" (shipped only)
  await expect(page.getByTestId("fact-waiting")).toBeVisible();
  await expect(page.getByTestId("orders-tabs")).toBeVisible();
  await expect(page.getByTestId("orders-tabs")).toContainText("En attente");
  const row = page.getByTestId("order-row").first();
  await expect(row).toBeVisible();
  await row.getByRole("button").first().click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  const order = page.getByTestId("order").filter({ visible: true });
  await expect(order).toBeVisible();
  await expect(order).toContainText(/ORD-[A-Z0-9]+/);
  await expect(order.getByTestId("route-line").first()).toBeVisible();
  await expect(order.getByTestId("order-status")).toBeVisible();
  // her own data, as the store sees it inside this order only
  await expect(order.getByTestId("my-data")).toBeVisible();
  await expectNoLabelsIn(order);
  expect(reviewReads).toEqual([]);
});

test("Messages: the conversations around a product or an order; one opens", async ({ page }) => {
  await page.getByTestId("menu-messages").click();
  await expect(page).toHaveURL(/\/messages$/);
  const list = page.getByTestId("messages");
  await expect(list).toBeVisible();
  await expect(list).toContainText("Seulement autour d'un produit ou d'une commande");
  const rows = page.getByTestId("conversation-row");
  await expect(rows.first()).toBeVisible();
  // the filters: orders, then questions, keep their own kind
  await page.getByTestId("messages-filter-orders").click();
  await expect(rows.first()).toContainText(/commande ORD-/i);
  await page.getByTestId("messages-filter-questions").click();
  await expect(rows.first()).toContainText(/question · /i);
  // an order's conversation (it has messages: a question may still be empty)
  await page.getByTestId("messages-filter-orders").click();
  await expect(rows.first()).toContainText(/commande ORD-/i);
  const first = rows.first();
  const party = (await first.innerText()).split("\n").find((l) => l.trim().length > 2) ?? "";
  await first.click();
  await expect(page).toHaveURL(/\/messages\/[0-9a-zA-Z-]+$/);
  const conversation = page.getByTestId("conversation").filter({ visible: true });
  await expect(conversation).toBeVisible();
  await expect(conversation).toContainText(party.trim());
  await expect(conversation.getByTestId("message").first()).toBeVisible();
  await expect(
    conversation
      .getByTestId("composer")
      .or(conversation.getByTestId("conversation-closed"))
      .first(),
  ).toBeVisible();
});
