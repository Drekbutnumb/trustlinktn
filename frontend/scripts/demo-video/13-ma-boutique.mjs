// Scene 13: Ma boutique (demo-script steps 40, 43, 44 and 45), as chic_owner: Aujourd'hui, Analyse, Marché, Stock.
// The stock reception for the beige XL tells the readers who wait for it (one real change, as in the script).
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 13,
  slug: "ma-boutique",
  title: "Ma boutique: today, analysis, prices, stock",
  line: "What waits today, where money is lost, how prices compare, and stock that tells the readers who wait.",
  persona: "chic_owner",
  async run(s) {
    const { page } = s;
    const tab = (name) => page.getByRole("link", { name: new RegExp(`^${name}`) }).first();
    await s.goto("/dashboard", { settle: 2400 });
    await s.hold(3000);
    await s.scroll(380, { at: { x: 720, y: 560 } });
    await s.hold(3200);
    await s.scroll(380);
    await s.hold(2800);
    await s.scroll(-760, { perStep: 60 });
    await s.hold(800);

    await s.click(tab("Analyse"), { after: 900 });
    await page
      .getByText("Où est-ce que je perds de l'argent")
      .first()
      .waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1000);
    await s.hold(3000);
    await s.scroll(450, { at: { x: 720, y: 560 } });
    await s.hold(3200);
    await s.scroll(450);
    await s.hold(3000);
    await s.scroll(-900, { perStep: 60 });
    await s.hold(500);

    await s.click(tab("Marché"), { after: 900 });
    await page.getByText("Où est votre prix").first().waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1000);
    await s.hold(2400);
    await s.click(page.getByText("Robe lin beige, coupe droite", { exact: true }).first(), {
      after: 1500,
    });
    await s.hold(3800);

    await s.click(tab("Produits"), { after: 900 });
    await s.click(page.getByText("Stock", { exact: true }).first(), { after: 1200 });
    const qty = page.getByLabel("Quantité reçue pour Beige · XL").first();
    await qty.waitFor({ state: "visible", timeout: 30000 });
    await s.settled(900);
    await s.hold(2200);
    await s.reveal(qty);
    await s.type(qty, "6", { delay: 160 });
    await s.hold(900);
    const card = page
      .locator("section, article, div")
      .filter({ has: qty })
      .filter({ has: page.getByRole("button", { name: "Enregistrer la réception" }) })
      .last();
    await s.click(card.getByRole("button", { name: "Enregistrer la réception" }), { after: 1500 });
    await s.hold(3500);
  },
};

await runIfMain(import.meta.url, scene);
