import { defineScene, runIfMain } from "../roles-lib.mjs";

const PREFERRED_CLAIM = "Chaussures reçues en 41 au lieu de 43";
const WAITING_ZONE =
  '[data-testid="box-row"]:not([data-status="confirmed"]):not([data-status="rejected"])';

async function fileToMask(s) {
  if (process.env.ROLES_EVIDENCE_ID) return process.env.ROLES_EVIDENCE_ID;
  const api = await s.api("moderator");
  const queue = await api.get("/moderation/evidence/to-review");
  const claims = await api.get("/moderation/claims?stage=submitted");
  const titles = new Map(claims.map((q) => [q.claim.id, q.claim.title]));
  const proposed = queue.filter(
    (i) =>
      i.evidence.kind === "chat_screenshot" &&
      i.evidence.processing_status === "done" &&
      i.suggested_boxes > 0,
  );
  const single = proposed.filter((i) => i.suggested_boxes === 1);
  const chosen =
    single.find((i) => titles.get(i.claim_id) === PREFERRED_CLAIM) ?? single[0] ?? proposed[0];
  if (!chosen) throw new Error("no chat screenshot with a proposed zone is left to review");
  return chosen.evidence.id;
}

export const scene = defineScene({
  id: "M2",
  slug: "masking",
  title: "Masking before publication",
  target: 20,
  persona: "moderator",
  changesData: true,
  async run(s) {
    const p = s.page;
    const id = await fileToMask(s);
    const image = p.getByTestId("mask-image");
    await s.goto(`/moderation/evidence/${id}?part=mask`, { ready: image });
    const zone = p.getByTestId("box-row").first();
    await zone.waitFor({ state: "visible" });
    await s.hold(300);

    s.label(
      "Masking before anything goes public",
      "The AI proposes a zone over a name; the moderator confirms it.",
    );
    await s.scroll(230);
    await s.hover(zone, { hold: 1800 });
    if ((await zone.getAttribute("data-status")) === "confirmed")
      await s.click(zone.getByTestId("box-reject"), { after: 250 });
    const waiting = p.locator(WAITING_ZONE);
    for (let i = 0; i < 8 && (await waiting.count()) > 0; i++)
      await s.click(waiting.first().getByTestId("box-confirm"), { after: 300 });
    const adopt = p.getByTestId("masks-adopt");
    if (await adopt.isVisible().catch(() => false)) {
      await s.click(adopt, { after: 300 });
      await s.click(p.getByTestId("masks-dialog").getByRole("button", { name: /Adopter/ }), {
        after: 400,
      });
    }
    const view = p.getByTestId("mask-view");
    await s.click(view.getByText("Masquée", { exact: true }), { after: 300 });
    await p.locator('[data-box="masked"]').first().waitFor({ state: "visible" });
    await s.hold(2000);

    s.label("The original stays private", "Only the masked copy a moderator confirmed goes public.");
    await s.click(p.getByTestId("evidence-publish"), { after: 250 });
    const dialog = p.getByTestId("publish-dialog");
    await dialog.waitFor({ state: "visible", timeout: 10000 });
    await s.hold(2200);
    if (process.env.ROLES_REHEARSAL === "1") return;
    await s.click(dialog.getByRole("button", { name: /Publier la copie masquée/ }), {
      after: 300,
    });
    await dialog.waitFor({ state: "hidden", timeout: 15000 });
    await s.hold(1500);
  },
});

await runIfMain(import.meta.url, scene);
