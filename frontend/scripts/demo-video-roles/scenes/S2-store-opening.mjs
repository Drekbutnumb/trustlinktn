import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "S2",
  slug: "store-opening",
  title: "Mise en route and the opening",
  target: 25,
  account: "freshStore",
  changesData: true,
  after: ["S1"],
  async run(s) {
    const p = s.page;
    const store = s.recall("freshStore");
    const open = p.getByTestId("open-store");

    const openStep = async (title) => {
      const header = p.getByRole("button", { name: new RegExp(`^${title}`) });
      if ((await header.getAttribute("aria-expanded")) !== "true") await s.click(header);
    };
    const choose = async (target) => {
      const box = target.first();
      await s.reveal(box);
      await s.click(box, { after: 200 });
      if (!(await box.isChecked().catch(() => true))) await box.evaluate((el) => el.click());
    };

    await s.goto("/setup", { ready: p.getByText("DÉVERROUILLÉ") });
    await s.hold(800);

    await openStep("L'enseigne");
    s.label(
      "Mise en route: four steps",
      "Tagline, delivery, returns, a first product; the shop front fills itself as you answer.",
    );
    await s.type(
      p.getByRole("textbox", { name: "Votre boutique en une phrase" }),
      "Robes et chemises en lin cousues à Sfax.",
    );
    await choose(p.getByRole("radio", { name: /Je fabrique/ }));
    await choose(p.getByRole("checkbox", { name: "Fashion" }));
    await open.filter({ hasText: "Encore 3 étapes" }).waitFor({ state: "visible", timeout: 10000 });
    await s.hold(900);

    await openStep("La livraison");
    await choose(p.getByRole("radio", { name: "Sfax", exact: true }));
    await choose(p.getByRole("checkbox", { name: /Un transporteur/ }));
    await choose(p.getByRole("radio", { name: /DT partout/ }));
    await open.filter({ hasText: "Encore 2 étapes" }).waitFor({ state: "visible", timeout: 10000 });
    await s.hold(500);

    await openStep("Les retours");
    await choose(p.getByRole("radio", { name: /Échange à 7 jours/ }));
    await open.filter({ hasText: "Encore 1 étape" }).waitFor({ state: "visible", timeout: 10000 });
    await s.hold(500);

    await openStep("Un premier produit");
    await s.click(p.getByRole("button", { name: "Passer pour l'instant" }));
    await open.filter({ hasText: "Lever le rideau" }).waitFor({ state: "visible", timeout: 10000 });
    await s.hold(1500);

    s.label(
      "The shutter goes up",
      "The store page exists from day one, with a facts record kept by TrustLinkTN.",
    );
    await s.click(open);
    await p
      .getByRole("heading", { name: `${store.storeName} est ouverte.` })
      .waitFor({ state: "visible", timeout: 15000 });
    await s.hold(3000);
  },
});

await runIfMain(import.meta.url, scene);
