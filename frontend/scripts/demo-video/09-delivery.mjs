// Scene 9: delivery companies and the private agent rule (demo-script step 11).
// Signed out for the company's public report; chic_owner (a verified store) for the agent's private report;
// buyer_amira, who sees nothing for the same number. The agent's number is the seed's ColisExpress agent (no account).
import { runIfMain } from "./lib.mjs";

const AGENT = "53 700 301";

export const scene = {
  num: 9,
  slug: "delivery",
  title: "Delivery companies, and the agent rule",
  line: "A company's facts are public. An individual delivery agent is never public: only a verified store can look.",
  async run(s) {
    const { page } = s;
    await s.goto("/check", { settle: 1600 });
    await s.hold(1500);
    const box = page.getByRole("combobox", { name: "Lien de boutique ou numéro" });
    await s.type(box, "colisexpress", { delay: 70 });
    const option = page
      .getByTestId("verify-suggestions")
      .getByRole("option", { name: /ColisExpress/ });
    await option.waitFor({ state: "visible", timeout: 15000 });
    await s.hold(1200);
    await s.click(option, { after: 800 });
    await page
      .getByText("Les faits publiés sur cette société")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.settled(900);
    await s.hold(3200);
    await s.hover(page.getByText("Par type").first(), { hold: 1800 });
    await s.scroll(520, { at: { x: 720, y: 560 } });
    await s.hold(3200);
    await s.scroll(520);
    await s.hold(2800);

    await s.card(
      "A verified store looks up a delivery agent",
      "The agent's number gives a private report, logged and watermarked.",
      2600,
    );
    await s.switchTo("chic_owner");
    await s.goto("/check", { settle: 1800 });
    await s.hold(1200);
    await s.type(page.getByRole("combobox", { name: "Lien de boutique ou numéro" }), AGENT, {
      delay: 90,
    });
    await s.press("Enter", { after: 300 });
    await page.getByText("Rapport livreur").first().waitFor({ state: "visible", timeout: 20000 });
    await s.hold(3800);
    await s.hover(page.getByText("jamais les preuves ni leurs auteurs").first(), { hold: 2600 });

    await s.card(
      "The same number, as a buyer",
      "Delivery agents are never public: a buyer sees nothing.",
      2400,
    );
    await s.switchTo("buyer_amira");
    await s.goto("/check", { settle: 1800 });
    await s.hold(1000);
    await s.type(page.getByRole("combobox", { name: "Lien de boutique ou numéro" }), AGENT, {
      delay: 90,
    });
    await s.press("Enter", { after: 300 });
    await page.getByText("Aucun signalement").first().waitFor({ state: "visible", timeout: 20000 });
    await s.hold(4200);
  },
};

await runIfMain(import.meta.url, scene);
