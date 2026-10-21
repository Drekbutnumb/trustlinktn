import { defineScene, runIfMain } from "../roles-lib.mjs";

const CLAIM_TITLE = "Coffret bijoux payé par D17, rien reçu après 6 jours";

export const scene = defineScene({
  id: "B4",
  slug: "follow-dispute",
  title: "Follow the dispute",
  target: 22,
  persona: "buyer_amira",
  after: ["B3"],
  async run(s) {
    const page = s.page;
    const api = await s.api("buyer_amira");
    const remembered = s.recall("amiraClaim");
    let claimId = remembered?.id ?? null;
    if (!claimId) {
      const mine = await api.get("/me/claims");
      claimId = mine.find((c) => c.title === CLAIM_TITLE)?.id ?? mine[0]?.id;
    }
    if (!claimId) throw new Error("Amira has no claim to follow: record B3 first");
    const publics = (await api.get("/public/disputes?tab=latest&limit=50")).items;
    const decided = publics.find(
      (c) => c.respondent.name.includes("Mode Sfax") && c.status === "closed_by_moderation",
    );
    if (!decided) throw new Error("no decided public dispute of Mode Sfax in the data");

    await s.goto(`/disputes/${claimId}`, { ready: page.getByTestId("dispute-band") });
    s.label(
      "Public within seconds, weight zero",
      "Non vérifié or Revue finale: visible now, counted only once a moderator has verified it.",
    );
    await s.hold(3000);
    await s.scroll(300, { at: { x: 860, y: 520 } });
    await s.hold(2000);

    await s.goto("/disputes", { ready: page.getByTestId("my-counts") });
    s.label(
      "Mes litiges follows every claim",
      "Numbers, deadlines, drafts: the buyer always sees where each claim stands.",
    );
    const row = page.getByTestId("my-dispute-row").filter({ hasText: CLAIM_TITLE }).first();
    await s.waitFor(row, { factor: 3 });
    await s.hover(row, { hold: 2300 });

    await s.timelapse(4, () =>
      s.goto(`/disputes/${decided.case_number}`, { ready: page.getByTestId("dispute-thread") }),
    );
    s.label(
      "The store answered, a person decided",
      "The reply sits next to the claim; the decision has a written reason, never \"won\".",
    );
    const ending = page.getByTestId("dispute-ending");
    await s.scroll(380, { at: { x: 860, y: 520 } });
    await s.hold(1500);
    await s.reveal(ending);
    await s.scroll(240);
    await s.hold(3000);
  },
});

await runIfMain(import.meta.url, scene);
