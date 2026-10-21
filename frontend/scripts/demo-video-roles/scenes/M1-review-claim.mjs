import { defineScene, runIfMain } from "../roles-lib.mjs";

const PREFERRED_TITLE = "Casque payé, jamais reçu";

async function claimToReview(s) {
  const api = await s.api("moderator");
  const queue = await api.get("/moderation/claims?stage=submitted");
  const usable = queue.filter(
    (q) =>
      q.evidence_count >= 1 &&
      q.claim.direction === "buyer_to_seller" &&
      q.label_words_found.length === 0 &&
      q.reused_evidence === 0,
  );
  const chosen = usable.find((q) => q.claim.title === PREFERRED_TITLE) ?? usable[0];
  if (!chosen) throw new Error("no submitted claim with evidence is left in the À revoir queue");
  return chosen.claim.title;
}

export const scene = defineScene({
  id: "M1",
  slug: "review-claim",
  title: "Review a claim",
  target: 25,
  persona: "moderator",
  changesData: true,
  async run(s) {
    const p = s.page;
    const title = await claimToReview(s);
    const row = p.getByTestId("mod-claims-row").filter({ hasText: title });
    await s.goto("/moderation/claims?part=submitted", { ready: row });
    await row.first().scrollIntoViewIfNeeded();
    await s.hold(600);
    await s.click(row.first(), { after: 250 });
    await p.getByTestId("mod-claim-case").waitFor({ state: "visible", timeout: 30000 });
    await p.getByTestId("mod-claim-strip-file").first().waitFor({ state: "visible" });
    await s.hold(700);

    const run = p.getByTestId("mod-claim-ai-run");
    await run.waitFor({ state: "visible" });
    await s.scroll(1500, { perStep: 100, every: 14 });
    s.label(
      "The AI proposes, a person decides",
      "Checks cite the file and the words they read; no verdict, no label.",
    );
    await s.click(run, { after: 250 });
    const checks = p.getByTestId("mod-claim-ai-check");
    await checks.first().waitFor({ state: "visible", timeout: 20000 });
    await s.reveal(p.getByTestId("mod-claim-ai"));
    await s.hover(checks.first(), { hold: 1200 });
    await s.hover(checks.nth(6), { hold: 900 });

    const original = p
      .getByTestId("mod-claim-evidence")
      .first()
      .getByRole("button", { name: /Original/ });
    await s.hover(original, { hold: 100 });
    s.label(
      "Target seen in the evidence",
      "Approval needs the reported store visible in the proofs.",
    );
    const proof = await s.newTab(() => s.click(original, { after: 100 }));
    await proof.locator("img").waitFor({ state: "visible", timeout: 20000 });
    await s.hold(1500);
    await proof.close();
    s.adopt(p);

    await s.click(p.getByTestId("mod-claim-target-inline").locator("input"), { after: 250 });
    await s.click(p.getByTestId("decide-approve"), { after: 250 });
    const dialog = p.getByTestId("mod-claim-dialog");
    await dialog.waitFor({ state: "visible", timeout: 10000 });
    await s.click(dialog.getByRole("button", { name: "Cible vue" }), { after: 200 });
    await s.hold(1800);
    if (process.env.ROLES_REHEARSAL === "1") return;
    await s.click(p.getByTestId("mod-claim-dialog-confirm"), { after: 300 });
    await s.hold(1500);
  },
});

await runIfMain(import.meta.url, scene);
