import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "X1",
  slug: "example",
  title: "Example: check a store, then open the store's board",
  target: 22,
  persona: null,
  async run(s) {
    const box = s.page.getByLabel("Lien de boutique ou numéro");
    await s.goto("/", { ready: box });
    s.label(
      "Check before you pay",
      "No account needed: the level describes the evidence, never the person.",
    );
    await s.type(box, "tiktok.com/@bestdeals.tn.demo");
    await s.press("Enter");
    await s.waitFor(s.page.getByText("Signalements corroborés"), { factor: 4 });
    await s.hold(2500);
    s.label(
      "Answers sit next to claims",
      "Reviewed claims and the store's replies: the rule is written down.",
    );
    await s.click(s.page.getByRole("tab", { name: "Réponses" }));
    await s.hold(2000);
    await s.changePersona(
      "chic_owner",
      "Now: Chic Store, a verified store",
      "Same product, another account.",
    );
    s.role("STORE");
    await s.goto("/dashboard/orders", { ready: s.page.getByTestId("store-order-row") });
    s.label(
      "Ma boutique: the Commandes board",
      "Five columns from À confirmer to Terminées, all orders together.",
      { at: "top" },
    );
    await s.hold(3200);
  },
});

await runIfMain(import.meta.url, scene);
