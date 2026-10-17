// Scene 4: check a phone number as a buyer, then a store checks a buyer before shipping (demo-script steps 2 and 4).
// Persona: buyer_amira, then chic_owner. Numbers are the seed's demo numbers (the parcel-label number of BestDeals,
// the buyer with two refused parcels); the store's own order is never sent.
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 4,
  slug: "phone-and-buyer-check",
  title: "Checking a number, and a buyer before shipping",
  line: "A buyer checks a number privately. A verified store checks a buyer before it ships.",
  persona: "buyer_amira",
  async run(s) {
    const { page } = s;
    await s.goto("/check", { settle: 1600 });
    await s.hold(1800);
    const box = page.getByRole("combobox", { name: "Lien de boutique ou numéro" });
    await s.type(box, "52 610 202", { delay: 90 });
    await s.hold(600);
    await s.press("Enter", { after: 300 });
    await page
      .getByText("Rapport privé · filigrané")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.hold(3200);
    await s.hover(page.getByText("Rapport privé · filigrané").first(), { hold: 1800 });
    await s.hover(page.getByText("Jamais l'identité des personnes").first(), { hold: 3200 });
    await s.hover(page.getByText("Rapport privé : visible par vous seulement").first(), {
      hold: 2200,
    });

    // Now the store's side.
    await s.card(
      "Now: the store, before it ships",
      "A verified store enters the buyer's number. The report is logged.",
      2400,
    );
    await s.switchTo("chic_owner");
    await s.goto("/dashboard/orders", { settle: 2000 });
    await s.hold(2500);
    await s.click(page.getByTestId("dashboard-new-order"), { after: 1200 });
    await s.hold(1500);
    await s.type(page.getByTestId("new-order-phone"), "29 510 107", { delay: 90 });
    await s.hold(500);
    await s.click(page.getByTestId("new-order").getByRole("button", { name: "Vérifier" }), {
      after: 600,
    });
    await page
      .getByText("signalements revus")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.hold(4500);
    await s.hover(page.getByText("Copie n°").first(), { hold: 2500 });
    await s.click(page.getByTestId("new-order").getByRole("button", { name: "Fermer" }).first(), {
      after: 1500,
    });
    await s.hold(1500);
  },
};

await runIfMain(import.meta.url, scene);
