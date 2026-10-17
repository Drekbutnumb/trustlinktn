// Scene 1: checking a store before paying (landing page signed out, then the Vérifier report).
// Reads: demo-script steps 1 and 21; the store link is the seed's BestDeals (TikTok), a fixed demo input.
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 1,
  slug: "store-check",
  title: "Checking a store before paying",
  line: "No account needed: paste a shop link and read what the evidence says.",
  async run(s) {
    const { page } = s;
    await s.goto("/", { settle: 1500 });
    await s.hold(2200);
    const input = page.getByLabel("Lien de boutique ou numéro");
    await s.type(input, "tiktok.com/@bestdeals.tn.demo");
    await s.hold(700);
    await s.press("Enter", { after: 300 });
    await page
      .getByText("Signalements corroborés")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.hold(3200);
    await s.click(page.getByRole("tab", { name: "Réponses" }), { after: 1800 });
    await s.click(page.getByRole("tab", { name: "Historique" }), { after: 2200 });
    await s.click(page.getByRole("tab", { name: "Faits" }), { after: 1200 });
    await s.click(page.getByRole("link", { name: /Rapport complet/ }), { after: 600 });
    await page
      .getByText("EN BREF", { exact: false })
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.settled(900);
    await s.hold(3000);
    await s.click(
      page
        .getByRole("button", { name: "Pourquoi ce niveau" })
        .or(page.getByText("Pourquoi ce niveau")),
      { after: 2600 },
    );
    await s.press("Escape", { after: 600 });
    await s.scroll(520, { at: { x: 850, y: 500 } });
    await s.hold(3200);
    await s.scroll(520);
    await s.hold(3200);
    await s.scroll(560);
    await s.hold(3200);
  },
};

await runIfMain(import.meta.url, scene);
