import { join } from "node:path";

import { PHOTOS, defineScene, runIfMain } from "../roles-lib.mjs";

const CANDIDATES = [
  { persona: "chic_owner", store: "Chic Store" },
  { persona: "promo_owner", store: "Promo Nabeul" },
];

async function openDispute(s) {
  const board = (await (await s.api("chic_owner")).get("/public/disputes?limit=50")).items;
  for (const { persona, store } of CANDIDATES) {
    const hit = board.find(
      (d) =>
        d.respondent?.name === store &&
        d.public_state === "unverified" &&
        !d.answered &&
        d.status === "awaiting_response",
    );
    if (hit) return { persona, case: hit.case_number };
  }
  throw new Error("no store dispute is waiting for an answer: seed again");
}

export const scene = defineScene({
  id: "S6",
  slug: "store-answer",
  title: "Answer a claim with proof",
  target: 20,
  persona: "chic_owner",
  changesData: true,
  async run(s) {
    const p = s.page;
    const dispute = await openDispute(s);
    if (dispute.persona !== "chic_owner") await s.switchTo(dispute.persona);

    await s.goto(`/disputes/${dispute.case}`, { ready: p.getByTestId("dispute-composer") });
    s.label(
      "Your right of reply",
      "The store reads the claim, has a deadline, and replies inside the same thread.",
    );
    await s.hold(2800);
    await s.scroll(380, { at: { x: 850, y: 540 } });
    await s.hold(500);

    const composer = p.getByTestId("dispute-composer");
    await s.reveal(composer);
    await s.type(
      composer.getByRole("textbox").first(),
      "Colis préparé en taille M, comme la commande : l'étiquette est visible sur la photo. Échange sans frais proposé.",
    );
    s.label(
      "Proof, then a public preview",
      "A reply needs evidence too; names and numbers are masked before it goes public.",
    );
    await s.chooseFile(
      composer.getByRole("button", { name: /Ajouter une preuve/ }),
      join(PHOTOS, "colis.jpg"),
    );
    await composer.getByText("colis.jpg").first().waitFor({ state: "visible", timeout: 20000 });
    await s.hold(600);
    await s.click(composer.getByRole("button", { name: "Aperçu public" }));
    const publish = p.getByRole("button", { name: /^Publier la réponse/ });
    await publish.waitFor({ state: "visible", timeout: 15000 });
    await s.hold(2400);

    await s.click(publish);
    await publish.waitFor({ state: "hidden", timeout: 30000 });
    await s.settled(500);
    await s.hold(2200);
  },
});

await runIfMain(import.meta.url, scene);
