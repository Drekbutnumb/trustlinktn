// Scene 7: the store answers a public dispute with proof (demo-script step 19, step 32), then an appeal goes to a
// different moderator (step 7, moderator scene M7).
// Personas: chic_owner (the reported store of a "Non vérifié" dispute waiting for its answer), then moderator2.
// Read at run time: GET /public/disputes as the store -> its dispute that waits for an answer.
import { join } from "node:path";

import { REPO, runIfMain } from "./lib.mjs";

export const scene = {
  num: 7,
  slug: "store-answers-appeal",
  title: "The store answers, and an appeal",
  line: "The store replies with its own proof. An appeal is decided by a different moderator.",
  persona: "chic_owner",
  async run(s) {
    const { page } = s;
    const api = await s.api("chic_owner");
    const list = (await api.get("/public/disputes?limit=50")).items;
    const mine =
      list.find(
        (d) =>
          d.respondent?.name === "Chic Store" &&
          d.public_state === "unverified" &&
          !d.answered &&
          d.respondent_side?.can_reply !== false,
      ) ?? list.find((d) => d.respondent?.name === "Chic Store" && d.public_state === "unverified");
    if (!mine) throw new Error("no Chic Store dispute waiting for an answer");
    await s.goto(`/disputes/${mine.case_number}`, { settle: 1800 });
    await s.hold(2800);
    await s.scroll(380, { at: { x: 850, y: 540 } });
    await s.hold(2200);
    const composer = page.getByTestId("dispute-composer");
    await s.reveal(composer);
    await s.hold(1200);
    await s.type(
      composer.getByRole("textbox").first(),
      "Colis préparé le 03/10 en taille M, comme la commande. L'étiquette de la taille est visible sur la photo d'envoi. Nous proposons l'échange sans frais.",
      { delay: 36 },
    );
    await s.hold(900);
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      s.click(composer.getByRole("button", { name: /Ajouter une preuve/ }), { after: 200 }),
    ]);
    await chooser.setFiles(join(REPO, "backend", "app", "demo", "photos", "colis.jpg"));
    await page
      .getByTestId("dispute-composer")
      .getByText("colis.jpg")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.hold(2500);
    await s.click(composer.getByRole("button", { name: "Aperçu public" }), { after: 1200 });
    await s.hold(3500);
    const publish = page.getByRole("button", { name: /^Publier la réponse/ });
    await publish.waitFor({ state: "visible", timeout: 15000 });
    await s.hold(800);
    await s.click(publish, { after: 800 });
    await publish.waitFor({ state: "hidden", timeout: 30000 });
    await s.settled(1500);
    await s.hold(3500);

    // The appeal goes to a different moderator.
    await s.card(
      "Now: an appeal, decided by a different moderator",
      "The moderator who decided first never sees it in their queue.",
      2600,
    );
    await s.switchTo("moderator2");
    await s.goto("/moderation/appeals", { settle: 1800 });
    const row = page.getByTestId("queue-row").first();
    await row.waitFor({ state: "visible", timeout: 30000 });
    await s.hold(2200);
    await s.click(row, { after: 1000 });
    await s.hold(3800);
    await s.hover(page.getByText("Raison écrite").first(), { hold: 2600 });
    await s.hold(1500);
  },
};

await runIfMain(import.meta.url, scene);
