// Scene 11: the Marché and an order, then the store's board receives it (demo-script steps 25, 28, 30 and 47).
// Personas: buyer_amira, then chic_owner. The ordering page opens in its own tab; the order's reference is read from the
// slip at run time and found again on the store's board. Her seeded basket (Chic's shirt, a shelf from another store)
// is shown, then the shirt is removed so that the order is the dress alone.
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 11,
  slug: "market-order",
  title: "The Marché, and an order",
  line: "Paid at delivery only. The ordering page opens in its own tab. The store's board receives the order.",
  persona: "buyer_amira",
  async run(s) {
    const { page: main, context } = s;
    const page = main;
    await s.goto("/market", { settle: 2400 });
    await page
      .getByTestId("market")
      .getByRole("button", { name: /^Ouvrir / })
      .first()
      .waitFor({ state: "visible", timeout: 30000 });
    await s.hold(2400);
    await s.click(page.getByText("Prix ↑", { exact: true }).first(), { after: 1800 });
    await s.click(page.getByText("Prix ↓", { exact: true }).first(), { after: 1800 });
    await s.click(page.getByText("Nouveautés", { exact: true }).first(), { after: 1500 });
    // The basket groups its lines by store: one order per store.
    await s.click(page.getByTestId("basket-button"), { after: 1200 });
    const panel = page.getByTestId("basket-panel");
    await panel.waitFor({ state: "visible", timeout: 10000 });
    await s.hold(3200);
    const shirt = panel
      .locator("div, li, article")
      .filter({ hasText: "Chemise en lin blanc" })
      .getByRole("button", { name: "Retirer" })
      .first();
    if (await shirt.isVisible().catch(() => false)) await s.click(shirt, { after: 1200 });
    await s.hold(1200);
    await s.click(panel.getByRole("button", { name: "Fermer" }), { after: 900 });

    // The product window: options, delivery, "Commander".
    const open = page.getByRole("button", { name: "Ouvrir Robe lin beige, coupe droite" }).first();
    await s.click(open, { after: 900 });
    const win = page.getByTestId("product-window");
    await win.waitFor({ state: "visible", timeout: 15000 });
    await s.hold(2800);
    await s.hover(win.getByText("Son rapport complet").first(), { hold: 1500 });
    for (const axis of await win.locator('[data-testid^="axis-"]').all()) {
      await s.click(axis.locator("button:not([disabled])").first(), { after: 700 });
    }
    await s.hold(1800);
    const created = Date.now();
    const [tab] = await Promise.all([
      context.waitForEvent("page"),
      s.click(win.getByTestId("order-now"), { after: 200 }),
    ]);
    s.adopt(tab, created);
    await tab.waitForURL(/\/checkout\?store=/, { timeout: 30000 });
    const order = tab.getByTestId("checkout");
    await order.waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1500);
    s.mark();
    await s.hold(3200);
    // 2 · the delivery
    await s.click(order.getByRole("radio").first(), { after: 700 });
    await s.hover(tab.getByTestId("checkout-governorate"), { hold: 400 });
    await tab.getByTestId("checkout-governorate").selectOption("sfax");
    await s.hold(900);
    await s.type(tab.getByTestId("checkout-city"), "Sakiet Ezzit", { delay: 55 });
    await s.type(tab.getByTestId("checkout-address"), "route de Tunis, km 4", { delay: 50 });
    await s.type(tab.getByTestId("checkout-recipient"), "Amira B.", { delay: 60 });
    await s.hold(1000);
    await s.click(tab.getByTestId("checkout-next"), { after: 1200 });
    // 3 · what the store will see
    await s.hold(3200);
    await s.click(tab.getByTestId("checkout-consent"), { after: 800 });
    await s.click(tab.getByTestId("checkout-next"), { after: 1200 });
    // 4 · check and confirm
    await s.hold(2600);
    await s.click(tab.getByTestId("checkout-commitment"), { after: 800 });
    await s.click(tab.getByTestId("checkout-confirm"), { after: 800 });
    await tab.getByTestId("checkout-done").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(900);
    await s.hold(3800);
    const reference = (await tab.getByTestId("order-slip").innerText()).match(/ORD-[A-Z0-9]+/)?.[0];
    if (!reference) throw new Error("no order reference on the slip");

    // The store's side.
    s.adopt(main);
    await s.card("Now: the store's board", "The new order waits in its first column.", 2400);
    await s.switchTo("chic_owner");
    await s.goto("/dashboard/orders", { settle: 2200 });
    const row = page.getByTestId("store-order-row").filter({ hasText: reference }).first();
    await row.waitFor({ state: "visible", timeout: 30000 });
    await s.hold(2800);
    await s.hover(row, { hold: 1800 });
    await s.click(row.getByRole("link").first(), { after: 900 });
    await page.getByTestId("order").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1200);
    await s.hold(2800);
    await s.click(page.getByTestId("store-confirm"), { after: 1500 });
    await s.type(page.getByTestId("tracking-input"), "AR99001", { delay: 70 });
    await s.hold(600);
    await s.click(page.getByTestId("store-ship"), { after: 1500 });
    await s.hold(2200);
    // The buyer's number is shown inside this order only; every display is logged and the buyer sees it.
    const show = page.getByRole("button", { name: /Voir le numéro/ }).first();
    await show.waitFor({ state: "visible", timeout: 15000 });
    await s.click(show, { after: 1500 });
    await s.hold(3500);
  },
};

await runIfMain(import.meta.url, scene);
