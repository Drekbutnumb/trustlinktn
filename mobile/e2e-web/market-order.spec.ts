/**
 * The Marché and an order on the phone (market-desktop, order-desktop, dashboard-desktop "Commandes"):
 * the Marché lists products, a product screen opens, the product goes to the basket, the basket opens
 * the ordering page with its order slip; the buyer places the order (paid at delivery, nothing here);
 * the store confirms it from Ma boutique › Commandes.
 *
 * Re-runnable on the shared demo database:
 * - the product: the first Chic Store product the Marché shows that the API says is orderable with a
 *   size / colour in stock (each run takes one piece of stock);
 * - the buyer: the first demo buyer the "one order at a time" rule lets order now (a new account, or
 *   one with two missed deliveries since its last received parcel, has one open order at a time;
 *   the website's run turns buyer_amira's parcel back each time, so she is often at her limit);
 * - the order stays confirmed: cancelling it would add a cancellation to the store's facts.
 * The second test shows the rule itself on a buyer at her limit, when the database has one.
 */
import { API, authOf, demo, requireDevTools, signInAs } from "./helpers";
import { expect, test, type APIRequestContext, type Page } from "./pw";

const BUYERS = [
  "buyer_youssef",
  "buyer_salma",
  "buyer_ines",
  "buyer_mehdi",
  "buyer_amira",
  "buyer_karim",
];
const STORE_SLUG = "chic-store";

interface Product {
  id: string;
  name: string;
  orderable: boolean;
  sold_out: boolean;
  store: { slug: string | null; name: string };
  variants: { options: Record<string, string>; in_stock: boolean }[];
  axes: { code: string; values: { code: string; name: { fr: string } }[] }[];
}

/** The Marché's products in its own order (newest first), with their stock. */
async function marketProducts(request: APIRequestContext): Promise<Product[]> {
  const page = await request.get(`${API}/api/v1/market/products?limit=50`);
  expect(page.ok()).toBe(true);
  const { items } = (await page.json()) as { items: { id: string }[] };
  const out: Product[] = [];
  for (const { id } of items) {
    const res = await request.get(`${API}/api/v1/market/products/${id}`);
    if (res.ok()) out.push((await res.json()) as Product);
  }
  return out;
}

function inStock(p: Product) {
  return p.orderable && !p.sold_out && p.variants.some((v) => v.in_stock);
}

/** Empties a buyer's basket (a run that stopped half-way leaves lines in it). */
async function emptyBasket(request: APIRequestContext, headers: Record<string, string>) {
  const basket = (await (await request.get(`${API}/api/v1/me/basket`, { headers })).json()) as {
    groups: { lines: { id: string }[] }[];
  };
  for (const line of basket.groups.flatMap((g) => g.lines)) {
    await request.delete(`${API}/api/v1/me/basket/lines/${line.id}`, { headers });
  }
}

/** Why a buyer could not order this product now (`null`: she can), read from her basket. */
async function blockerFor(
  request: APIRequestContext,
  key: string,
  product: Product,
): Promise<string | null> {
  const headers = await authOf(request, key);
  await emptyBasket(request, headers);
  const options = product.variants.find((v) => v.in_stock)!.options;
  const put = await request.put(`${API}/api/v1/me/basket/lines`, {
    headers,
    data: { product_id: product.id, options, quantity: 1 },
  });
  expect(put.ok(), `PUT /me/basket/lines: ${await put.text()}`).toBe(true);
  const basket = (await put.json()) as {
    groups: { store: { slug: string }; blocked: string | null }[];
  };
  const group = basket.groups.find((g) => g.store.slug === product.store.slug);
  await emptyBasket(request, headers);
  return group ? group.blocked : "no_group";
}

/** The Marché's card of a product (scrolls the list until the card is drawn). */
async function openCard(page: Page, name: string) {
  const card = page.locator(
    `[data-testid="market-card"][aria-label="${name.replace(/"/g, '\\"')}"]`,
  );
  for (let i = 0; i < 20 && (await card.count()) === 0; i++) {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(250);
  }
  await card.first().scrollIntoViewIfNeeded();
  await card
    .first()
    .getByRole("button", { name: `Ouvrir ${name}`, exact: true })
    .click();
}

test("a buyer orders from the basket on the ordering page; the store confirms it", async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  await requireDevTools(request);
  const products = (await marketProducts(request)).filter(
    (p) => p.store.slug === STORE_SLUG && inStock(p),
  );
  expect(products.length, "no Chic Store product in stock on the Marché").toBeGreaterThan(0);
  const product = products[0];
  let buyer: string | null = null;
  for (const key of BUYERS) {
    if ((await blockerFor(request, key, product)) === null) {
      buyer = key;
      break;
    }
  }
  expect(buyer, "every demo buyer is at her open-orders limit").not.toBeNull();

  // 1 · the Marché lists products; a product screen opens
  await signInAs(page, buyer!);
  await page.goto("/market");
  await expect(page.getByTestId("market")).toBeVisible();
  await expect(page.getByTestId("market-card").first()).toBeVisible();
  await openCard(page, product.name);
  await expect(page).toHaveURL(new RegExp(`/products/${product.id}`));
  const win = page.getByTestId("product-window");
  await expect(win).toBeVisible();
  await expect(win).toContainText(product.name);
  await expect(page.getByTestId("product-store")).toContainText("Chic Store");

  // 2 · the options of a variant in stock (the API says which), then "Ajouter au panier"
  const variant = product.variants.find((v) => v.in_stock)!;
  for (const axis of product.axes) {
    const value = axis.values.find((v) => v.code === variant.options[axis.code])!;
    await win
      .getByTestId(`axis-${axis.code}`)
      .getByRole("button", { name: value.name.fr, exact: true })
      .click();
  }
  const add = page.getByTestId("add-to-basket");
  await add.click();
  await expect(add).toContainText("Dans le panier");

  // 3 · the basket: one group per store, its button opens the ordering page
  await page.getByTestId("basket-button").filter({ visible: true }).click();
  const panel = page.getByTestId("basket-panel");
  await expect(panel).toBeVisible();
  // (a store's group has no testID in the Marché's basket sheet: its button is found by its words)
  await expect(panel).toContainText(product.name);
  await panel.getByRole("button", { name: "Commander chez Chic Store" }).click();
  await expect(page).toHaveURL(/\/checkout\?store=/);
  const checkout = page.getByTestId("checkout");
  await expect(checkout).toBeVisible();
  const slip = page.getByTestId("order-slip");
  await expect(slip).toContainText("Bon de commande");
  await expect(slip).toContainText("n° à venir");
  await expect(slip).toContainText(product.name);

  // 4 · the delivery (the product step is ready: its options came from the product screen)
  await page.getByTestId("checkout-governorate").click();
  await page.getByTestId("gov-sheet").getByTestId("gov-tunis").click();
  await page
    .getByTestId("step-delivery")
    .locator('[role="radio"]:not([aria-disabled="true"])')
    .first()
    .click();
  await page.getByTestId("checkout-city").fill("La Marsa");
  await page.getByTestId("checkout-address").fill("rue de la plage, n° 12");
  await page.getByTestId("checkout-recipient").fill("Client e2e");
  await page.getByTestId("checkout-next").click();
  // 5 · what the store will see: the consent
  await page.getByTestId("checkout-consent").click();
  await page.getByTestId("checkout-next").click();
  // 6 · check and confirm: not before the commitment
  const confirm = page.getByTestId("checkout-confirm");
  await expect(confirm).toBeDisabled();
  await page.getByTestId("checkout-commitment").click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByTestId("checkout-done")).toBeVisible();
  await expect(page.getByTestId("order-stamp")).toContainText("Commande passée");
  const reference = (await slip.innerText()).match(/ORD-[A-Z0-9]+/)?.[0];
  expect(reference, "the slip carries the order's number").toBeTruthy();

  // 7 · the store confirms it from Ma boutique › Commandes
  await signInAs(page, demo.personas.store);
  await page.goto("/dashboard/orders");
  await expect(page.getByTestId("orders-board")).toBeVisible();
  const columns = page.getByTestId("board-columns");
  await columns.getByRole("button", { name: /^À confirmer/ }).click();
  const row = page.getByTestId("store-order-row").filter({ hasText: reference! });
  await expect(row).toBeVisible();
  await row.getByTestId("board-confirm").click();
  await expect(row).toHaveCount(0);
  await columns.getByRole("button", { name: /^À préparer/ }).click();
  await expect(page.getByTestId("store-order-row").filter({ hasText: reference! })).toBeVisible();
  const text = (await page.getByTestId("orders-board").innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude/);
});

test("a buyer at her open-orders limit: the basket keeps the order for later", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const product = (await marketProducts(request)).find(
    (p) => p.store.slug === STORE_SLUG && inStock(p),
  );
  expect(product).toBeTruthy();
  let limited: string | null = null;
  for (const key of BUYERS) {
    if ((await blockerFor(request, key, product!)) === "first_order_pending") {
      limited = key;
      break;
    }
  }
  test.skip(
    limited === null,
    "no demo buyer is at her open-orders limit in this database right now",
  );

  // her basket holds the product; the store's button is off and says why
  const headers = await authOf(request, limited!);
  const options = product!.variants.find((v) => v.in_stock)!.options;
  await request.put(`${API}/api/v1/me/basket/lines`, {
    headers,
    data: { product_id: product!.id, options, quantity: 1 },
  });
  try {
    await signInAs(page, limited!);
    await page.goto("/market");
    await page.getByTestId("basket-button").filter({ visible: true }).click();
    const panel = page.getByTestId("basket-panel");
    await expect(panel).toContainText(product!.name);
    await expect(panel).toContainText("Une commande à la fois pour commencer");
    await expect(panel.getByRole("button", { name: "Commander chez Chic Store" })).toBeDisabled();
  } finally {
    await emptyBasket(request, headers);
  }
});
