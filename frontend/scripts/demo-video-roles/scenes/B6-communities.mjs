import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "B6",
  slug: "communities",
  title: "Post in the communities",
  target: 18,
  persona: "buyer_amira",
  changesData: true,
  async run(s) {
    const page = s.page;
    const composer = page.getByTestId("composer");
    await s.goto("/home?feed=community", { ready: composer });
    await page.getByTestId("post-card").first().waitFor({ state: "visible", timeout: 20000 });
    const title = "Kimono léger fleuri : délai de livraison vers Sfax ?";
    await s.type(composer.getByLabel("Titre"), title);
    const details = composer.getByLabel("Détails", { exact: true });
    await s.type(details, "Appelez-moi au 22 123 456 pour en parler");
    await composer.getByTestId("text-check").waitFor({ state: "visible", timeout: 15000 });
    s.label(
      "No numbers, no labels",
      "Communities talk about facts and questions; an accusation becomes a claim with evidence.",
    );
    await s.hold(2500);
    await s.click(details, { after: 150 });
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.type(
      "Quelqu'un a déjà commandé chez Maison Lina ? Livraison en combien de jours ?",
      { delay: 30 },
    );
    await composer.getByTestId("text-check").waitFor({ state: "hidden", timeout: 10000 });
    await s.hold(500);
    s.label(
      "A question, not an accusation",
      "Posts never name or rank people; reactions never touch a store's facts.",
    );
    await s.click(composer.getByRole("button", { name: "Poser la question" }), { after: 300 });
    const card = page.getByTestId("post-card").filter({ hasText: title }).first();
    await card.waitFor({ state: "visible", timeout: 20000 });
    await s.reveal(card);
    await s.hold(2000);
  },
});

await runIfMain(import.meta.url, scene);
