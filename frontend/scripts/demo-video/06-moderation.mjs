// Scene 6: moderation of the claim filed in scene 5 (demo-script steps 5 and 14, moderator scene M18).
// Persona: moderator. The claim is found by its title in the "Revue finale" queue (a claim whose automatic checks all
// passed but one is public as "Non vérifié" and waits there); the masking tool opens on the files that wait for a decision.
import { runIfMain } from "./lib.mjs";

import { CLAIM_TITLE } from "./05-file-claim.mjs";

export const scene = {
  num: 6,
  slug: "moderation",
  title: "A moderator reviews the claim",
  line: "The automatic checks are facts with their sources. A person decides, and masks what must stay private.",
  persona: "moderator",
  async run(s) {
    const { page } = s;
    await s.goto("/moderation/claims?part=final_review", { settle: 2000 });
    const rows = page.getByTestId("mod-claims-row");
    await rows.first().waitFor({ state: "visible", timeout: 30000 });
    await s.hold(2200);
    let row = rows.filter({ hasText: CLAIM_TITLE.slice(0, 20) }).first();
    if (!(await row.isVisible().catch(() => false))) row = rows.first();
    await s.click(row, { after: 800 });
    const view = page.getByTestId("mod-claim-case");
    await view.waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1200);
    await s.hold(2600);
    await s.hover(page.getByTestId("mod-claim-strip-file").first(), { hold: 1800 });
    await s.hover(page.getByTestId("mod-claim-strip-file").nth(1), { hold: 1800 });
    const ai = page.getByTestId("mod-claim-ai");
    await s.reveal(ai);
    await s.hold(3200);
    await s.hover(page.getByTestId("mod-claim-ai-check").first(), { hold: 2200 });
    await s.hover(page.getByTestId("mod-claim-ai-check").nth(2), { hold: 2200 });
    // The decision: confirm the final review (the AI's fast track publishes with weight 0; only this counts).
    await s.click(page.getByTestId("decide-final_confirm"), { after: 900 });
    const dialog = page.getByTestId("mod-claim-dialog");
    await dialog.waitFor({ state: "visible", timeout: 10000 });
    await s.hold(1800);
    await s.click(dialog.getByRole("button", { name: "Preuves relues" }), { after: 500 });
    await s.click(dialog.getByRole("button", { name: "Cible vue" }), { after: 900 });
    await s.hold(1200);
    await s.click(page.getByTestId("mod-claim-dialog-confirm"), { after: 1500 });
    await s.hold(2000);
    // The masking tool: files that wait for a decision.
    await s.goto("/moderation/evidence", { settle: 1800 });
    await page.getByTestId("evidence-row").first().waitFor({ state: "visible", timeout: 30000 });
    await s.hold(1800);
    await s.click(page.getByTestId("queue-filter-toDecide"), { after: 1200 });
    await s.click(page.getByTestId("evidence-row").first(), { after: 1200 });
    await page.getByTestId("evidence-case").waitFor({ state: "visible", timeout: 20000 });
    await s.settled(1000);
    await s.hold(2600);
    const box = page.getByTestId("box-row").first();
    await s.hover(box, { hold: 2200 });
    await s.click(box.getByTestId("box-confirm"), { after: 1200 });
    await s.hold(1800);
    await s.click(page.getByRole("button", { name: "Masquée" }).first(), { after: 1800 });
    await s.hold(1800);
    await s.click(page.getByTestId("evidence-publish"), { after: 900 });
    await s.hold(2000);
    const ask = page
      .locator('[role="dialog"], [role="alertdialog"]')
      .filter({ hasText: "Publier" })
      .last();
    await s.click(ask.getByRole("button", { name: /Publier la copie masquée/ }), { after: 1200 });
    await s.hold(2500);
  },
};

await runIfMain(import.meta.url, scene);
