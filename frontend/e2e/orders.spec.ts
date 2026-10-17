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

test("a store types an order for a number, reads the reviewed claims, and the buyer confirms it", async ({
  page,
  request,
}, testInfo) => {
  // one typed order per run is enough: desktop only
  test.skip(testInfo.project.name !== "chromium", "types one order, on desktop");
  await requireDevTools(request);
  // the WhatsApp link opens in a new tab: never leave the demo for it
  await page.context().route(/wa\.me|whatsapp\.com/, (route) => route.fulfill({ body: "" }));
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/orders?new=1");
  const drawer = page.getByTestId("new-order");
  await expect(drawer).toBeVisible();
  await drawer.getByTestId("new-order-phone").fill(demo.numbers.buyerWithRefusals);
  await drawer.getByRole("button", { name: "Vérifier", exact: true }).click();
  // the reviewed claims as rows (month, type, where it stands, outcome, the buyer's answer)
  const check = drawer.getByTestId("new-order-check");
  await expect(check).toBeVisible();
  await expect(check.getByTestId("new-order-report").getByRole("listitem").first()).toBeVisible();
  await expect(check).toContainText("consultation enregistrée");
  expect((await check.innerText()).toLowerCase()).not.toMatch(/arnaqu|escroc|fraude/);
  // one phrase per row: an unanswered claim is not said three times
  for (const row of await check.getByTestId("new-order-report").getByRole("listitem").all())
    expect((await row.innerText()).match(/sans réponse/g)?.length ?? 0).toBeLessThan(2);
  await drawer.getByTestId("new-order-send").click();
  // added: said at once, with the WhatsApp link and the message exactly as it was sent
  const sent = drawer.getByTestId("new-order-sent");
  await expect(sent).toBeVisible();
  await expect(sent).toBeInViewport();
  await expect(sent.getByTestId("new-order-whatsapp")).toHaveAttribute("href", /wa\.me/);
  await expect(sent.getByTestId("new-order-message")).toContainText(/Réf : ORD-/);

  // the buyer of that number confirms it from "Mes commandes": it waits for her ("À vous")
  await signInAs(page, "buyer_problem");
  await page.goto("/orders");
  await expect(page.getByTestId("orders")).toBeVisible();
  const confirm = page.getByTestId("quick-confirm").first();
  await expect(confirm).toBeVisible();
  const before = Number(await page.getByTestId("fact-toYou").innerText());
  await confirm.click();
  await expect
    .poll(async () => Number(await page.getByTestId("fact-toYou").innerText()))
    .toBe(before - 1);
});

test("the store's order page: its note, its receipt, the buyer's record inside the order", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "writes once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/orders");
  const card = page.getByTestId("board-col-to_prepare").getByTestId("store-order-row").first();
  await expect(card).toBeVisible();
  await card.getByRole("link").first().click();
  await expect(page.getByTestId("order")).toBeVisible();
  const side = page.locator('[data-testid="buyer-side"]:visible');

  // "Note pour vous": saved when the box is left, seen by the store only
  const note = side.getByTestId("order-note-input");
  await note.fill("Appeler avant 17 h");
  await note.blur();
  await expect(side.getByTestId("order-note")).toContainText("Note enregistrée");
  await page.reload();
  await expect(page.locator('[data-testid="order-note-input"]:visible')).toHaveValue(
    "Appeler avant 17 h",
  );

  // "Reçu PDF": the numbered receipt opens in a new tab, the number stays on the page
  const [pdf] = await Promise.all([
    page.context().waitForEvent("page"),
    page.locator('[data-testid="receipt-issue"]:visible').click(),
  ]);
  await pdf.close();
  await expect(page.locator('[data-testid="receipt-number"]:visible')).toContainText(/R-/);

  // a Marché buyer's nickname opens her record inside this order
  const link = page.locator('[data-testid="buyer-profile-link"]:visible');
  if (await link.count())
    await expect(link).toHaveAttribute("href", /\/profile\/[^?]+\?order=[0-9a-f-]{36}$/);
});

test("Mes commandes: the facts come from every order, the search asks the server", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/orders");
  await expect(page.getByTestId("orders")).toBeVisible();
  await expect(page.getByTestId("fact-toYou")).toHaveText(/^\d+$/);
  await expect(page.getByTestId("fact-done")).toHaveText(/^\d+$/);
  const first = page.getByTestId("order-row").first();
  await expect(first).toBeVisible();
  await page.getByTestId("orders-search").fill("zzzz-aucune-commande");
  await expect(page.getByTestId("orders-empty")).toBeVisible();
  await page.getByTestId("orders-search").fill("");
  await expect(page.getByTestId("order-row").first()).toBeVisible();
});

test("Mes commandes groups the orders and opens one", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  // the order page knows from the order whether it has a review: it never asks to find out
  const reviewReads: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "GET" && /\/me\/orders\/[^/]+\/review$/.test(r.url()))
      reviewReads.push(r.url());
  });
  await page.goto("/orders");
  await expect(page.getByTestId("orders")).toBeVisible();
  const row = page.getByTestId("order-row").first();
  await expect(row).toBeVisible();
  await row.getByRole("link", { name: /Ouvrir la commande/ }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("route-line")).toBeVisible();
  await expect(page.locator('[data-testid="my-data"]:visible')).toBeVisible();
  expect(reviewReads).toEqual([]);
});

test("Mes commandes: what waits for the store is 'En attente', 'En route' only what was shipped", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const token = await signInAs(page, demo.personas.buyer);
  const headers = { Authorization: `Bearer ${token}` };
  const tab = async (name: string) =>
    (await (
      await page.request.get(`/api/v1/me/orders?tab=${name}&limit=200`, { headers })
    ).json()) as { status: string }[];
  const waiting = await tab("waiting");
  const onTheWay = await tab("on_the_way");
  expect(waiting.length).toBeGreaterThan(0);
  expect(waiting.every((o) => ["pending_confirmation", "confirmed"].includes(o.status))).toBe(true);
  expect(onTheWay.every((o) => o.status === "shipped")).toBe(true);
  await page.goto("/orders");
  await expect(page.getByTestId("fact-waiting")).toHaveText(String(waiting.length));
  await expect(page.getByTestId("fact-onTheWay")).toHaveText(String(onTheWay.length));
  await page.getByRole("button", { name: /^En attente/ }).click();
  await expect(page.getByTestId("order-row")).toHaveCount(waiting.length);
});

test("the store's page of an order-book order names its buyer by the number's last digits", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const token = await signInAs(page, demo.personas.verifiedStoreOwner);
  const list = (await (
    await page.request.get("/api/v1/me/store/orders?tab=all&limit=50", {
      headers: { Authorization: `Bearer ${token}` },
    })
  ).json()) as { items: { id: string; source: string; buyer_phone_tail: string | null }[] };
  const book = list.items.find((o) => o.source === "book" && o.buyer_phone_tail)!;
  await page.goto(`/orders/${book.id}?as=store`);
  await expect(page.locator('[data-testid="buyer-book"]:visible')).toHaveText(
    `client · …${book.buyer_phone_tail}`,
  );
});
