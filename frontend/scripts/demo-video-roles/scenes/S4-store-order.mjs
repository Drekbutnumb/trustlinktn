import { defineScene, runIfMain } from "../roles-lib.mjs";

const BUYERS = ["buyer_youssef", "buyer_karim", "buyer_salma", "buyer_ines", "buyer_mehdi"];

async function waitingOrder(s) {
  const store = await s.api("chic_owner");
  const board = await store.get("/me/store/orders/board");
  const waiting = board.columns
    .find((c) => c.key === "to_confirm")
    ?.items.find((o) => o.source === "market");
  if (waiting) return waiting;
  const found = (await store.get("/public/stores/chic-store/products?q=chemise")).items.find(
    (p) => p.name === "Chemise en lin blanc",
  );
  if (!found) throw new Error("Chic Store has no Chemise en lin blanc");
  const detail = await store.get(`/market/products/${found.id}`);
  let options = detail.variants.find((v) => v.in_stock)?.options;
  if (!options) {
    options = { colour: "white", size_clothes: "m" };
    await store.post(`/me/store/products/${found.id}/reception`, {
      cells: [{ options, quantity: 4 }],
    });
  }
  for (const key of BUYERS) {
    const buyer = await s.api(key);
    try {
      const order = await buyer.post("/me/orders/market", {
        store_profile_id: detail.store.profile_id,
        lines: [{ product_id: found.id, options, quantity: 1 }],
        delivery: {
          mode: "carrier",
          governorate: "sfax",
          city: "Sakiet Ezzit",
          address: "route de Tunis, km 4",
          recipient: "Youssef B.",
        },
        consent: true,
        commitment: true,
      });
      return { id: order.id, reference: order.reference };
    } catch (error) {
      if (key === BUYERS.at(-1)) throw error;
    }
  }
  throw new Error("no buyer could place an order at Chic Store");
}

export const scene = defineScene({
  id: "S4",
  slug: "store-order",
  title: "Handle an order",
  target: 25,
  persona: "chic_owner",
  changesData: true,
  async run(s) {
    const p = s.page;
    const order = await waitingOrder(s);
    const tracking = `AR99${String(Date.now()).slice(-3)}`;

    await s.card(
      "Now: Chic Store, a verified store with orders",
      "Same product, another account.",
      2200,
    );
    await s.goto("/dashboard/orders", { ready: p.getByTestId("store-order-row").first() });
    const row = p
      .getByTestId("board-col-to_confirm")
      .getByTestId("store-order-row")
      .filter({ hasText: order.reference });
    await row.waitFor({ state: "visible", timeout: 20000 });
    s.label(
      "Ma boutique: the Commandes board",
      "Five columns from À confirmer to Terminées; Marché and outside orders together.",
      { at: "top" },
    );
    await s.hold(2800);
    await s.hover(row, { hold: 600 });
    await s.click(row.getByRole("link").first());

    await p.getByTestId("store-confirm").waitFor({ state: "visible", timeout: 20000 });
    s.label(
      "Confirm, then hand to the courier",
      "The tracking number reaches the buyer; the steps are the shared record.",
    );
    await s.click(p.getByTestId("store-confirm"));
    const input = p.getByTestId("tracking-input");
    await input.waitFor({ state: "visible", timeout: 20000 });
    await s.type(input, tracking);
    await s.click(p.getByTestId("store-ship"));
    await p
      .getByTestId("order")
      .getByText(tracking)
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.hold(1800);

    const cash = p.getByText("À encaisser par le livreur").filter({ visible: true }).first();
    s.label(
      "No money passes through the site",
      "The courier collects the total at the door; nobody may ask to be paid first.",
    );
    const spot = await cash.boundingBox();
    await s.hover({ x: spot.x + 60, y: spot.y + 50 }, { hold: 3200 });

    const show = p
      .getByRole("button", { name: "Voir le numéro" })
      .filter({ visible: true })
      .first();
    s.label(
      "The buyer's phone, on a click",
      "Shown only inside a confirmed order, with consent; every display is logged for her.",
    );
    await s.click(show);
    await p
      .getByText(/\+216 \d{2} \d{3} \d{3}/)
      .filter({ visible: true })
      .first()
      .waitFor({ state: "visible", timeout: 10000 });
    await s.hold(3200);
  },
});

await runIfMain(import.meta.url, scene);
