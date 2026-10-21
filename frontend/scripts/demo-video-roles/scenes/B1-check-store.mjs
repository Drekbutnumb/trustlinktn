import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "B1",
  slug: "check-store",
  title: "Check a store before paying",
  target: 25,
  persona: null,
  async run(s) {
    const page = s.page;
    const box = page.getByLabel("Lien de boutique ou numéro");
    await s.goto("/", { ready: box });
    await s.type(box, "tiktok.com/@bestdeals.tn.demo");
    s.label(
      "Check before you pay",
      "No account needed: the level describes the evidence, never the person.",
    );
    await s.press("Enter", { after: 200 });
    await s.waitFor(page.getByText("Signalements corroborés"), { factor: 4 });
    await s.hold(3000);
    await s.click(page.getByRole("tab", { name: "Réponses" }), { after: 1000 });
    await s.click(page.getByRole("tab", { name: "Historique" }), { after: 1700 });
    await s.click(page.getByRole("link", { name: /Rapport complet/ }), { after: 300 });
    await s.waitFor(page.getByText("EN BREF", { exact: false }), { factor: 4 });
    await s.settled(300);
    s.label(
      "Why this level",
      "Reviewed claims from independent buyers and the store's answers: the rule is written down.",
    );
    await s.click(
      page
        .getByRole("button", { name: "Pourquoi ce niveau" })
        .or(page.getByText("Pourquoi ce niveau")),
      { after: 300 },
    );
    await s.waitFor(page.getByText("RÈGLE", { exact: true }), { factor: 2 });
    await s.hold(2800);
    await s.press("Escape", { after: 400 });
    const photos = page.getByTestId("photos-line");
    s.label(
      "Photos seen elsewhere",
      "The listing's photos also appear on other stores: a fact, not a verdict.",
    );
    await s.scrollUntil(photos, { steps: 10, step: 380 });
    await s.reveal(photos);
    await s.hold(3000);
  },
});

await runIfMain(import.meta.url, scene);
