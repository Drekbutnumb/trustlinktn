import { defineScene, runIfMain } from "../roles-lib.mjs";

const PRODUCT = "Kimono léger fleuri";

export const scene = defineScene({
  id: "B5",
  slug: "order-market",
  title: "Order on the Marché",
  target: 38,
  persona: "buyer_amira",
  changesData: true,
  async run(s) {
    const main = s.page;
    const market = main.getByTestId("market");
    await s.goto("/market", {
      ready: market.getByRole("button", { name: /^Ouvrir / }).first(),
    });
    s.label(
      "Marché: neutral, paid at delivery",
      "Sorted by date or price, never \"recommended\"; no money passes through the site.",
    );
    await s.click(main.getByText("Prix ↑", { exact: true }).first(), { after: 900 });
    await s.click(main.getByText("Nouveautés", { exact: true }).first(), { after: 900 });
    await s.hold(600);

    await s.type(main.getByTestId("market-search"), "kimono");
    await s.press("Enter", { after: 400 });
    const open = main.getByRole("button", { name: new RegExp(`^Ouvrir ${PRODUCT}`) }).first();
    await open.waitFor({ state: "visible", timeout: 20000 });
    await s.click(open, { after: 300 });
    const win = main.getByTestId("product-window");
    await win.waitFor({ state: "visible", timeout: 15000 });
    await s.settled(300);
    s.label(
      "The store's facts travel with it",
      "Every product shows its store's record: reports, orders received, answers to buyers.",
    );
    await s.hover(win.getByText("Son rapport complet").first(), { hold: 1900 });

    const tab = await s.newTab(() => s.click(win.getByTestId("order-now"), { after: 150 }));
    await tab.waitForURL(/\/checkout\?store=/, { timeout: 30000 });
    const order = tab.getByTestId("checkout");
    await order.waitFor({ state: "visible", timeout: 30000 });
    await s.settled(400);
    await s.click(order.getByRole("radio").first(), { after: 200 });
    await s.hover(tab.getByTestId("checkout-governorate"), { hold: 200 });
    await tab.getByTestId("checkout-governorate").selectOption("sfax");
    await s.hold(300);
    await s.type(tab.getByTestId("checkout-city"), "Sakiet Ezzit");
    await s.type(tab.getByTestId("checkout-address"), "route de Tunis, km 4");
    await s.type(tab.getByTestId("checkout-recipient"), "Amira B.");
    await s.click(tab.getByTestId("checkout-next"), { after: 300 });
    await tab.getByTestId("checkout-consent").waitFor({ state: "visible", timeout: 15000 });
    s.label(
      "Consent before the store sees you",
      "The store sees the phone and address for this order only; every display is logged.",
    );
    await s.hold(2400);
    await s.click(tab.getByTestId("checkout-consent"), { after: 300 });
    await s.click(tab.getByTestId("checkout-next"), { after: 300 });
    await tab.getByTestId("checkout-commitment").waitFor({ state: "visible", timeout: 15000 });
    await s.hold(500);
    await s.click(tab.getByTestId("checkout-commitment"), { after: 300 });
    s.label(
      "One order, one shared record",
      "The slip is the record of both sides; the courier collects the total at the door.",
    );
    await s.click(tab.getByTestId("checkout-confirm"), { after: 300 });
    await tab.getByTestId("checkout-done").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(400);
    await s.hold(2500);
    const slip = await tab.getByTestId("order-slip").innerText();
    const reference = slip.match(/ORD-[A-Z0-9]+/)?.[0];
    if (!reference) throw new Error("no order reference on the slip");

    s.adopt(main);
    await s.goto("/orders", { ready: main.getByTestId("orders") });
    const mine = main.getByText(reference).first();
    await s.waitFor(mine, { factor: 3 });
    await s.hover(mine, { hold: 1800 });
  },
});

await runIfMain(import.meta.url, scene);
