// Scene 14: the AI, as staff (demo-script steps 14 to 17): the claim-type model's versions, the watcher's alerts, the
// assistant answering in Derja, and the moderator's own buttons. The AI proposes and informs; a person decides.
// Persona: admin. No external AI key is needed: internal models and rules answer (the page says so).
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 14,
  slug: "ai-staff",
  title: "The AI proposes, a person decides",
  line: "Models that learn from moderators' decisions, a watcher for odd patterns, an assistant that answers in Derja.",
  persona: "admin",
  async run(s) {
    const { page } = s;
    await s.goto("/moderation/ai", { settle: 2400 });
    await s.hold(3000);
    await s.hover(page.getByTestId("ai-briefing").or(page.getByText("LE POINT").first()).first(), {
      hold: 2200,
    });
    await s.click(page.getByTestId("mod-sub-models"), { after: 1200 });
    await page.getByTestId("ai-model").waitFor({ state: "visible", timeout: 30000 });
    await s.hold(3200);
    await s.scroll(380, { at: { x: 1000, y: 560 } });
    await s.hold(3200);
    await s.click(page.getByTestId("ai-model-tab-examples"), { after: 1200 });
    await s.hold(3200);
    await s.scroll(-380, { perStep: 50 });
    await s.click(page.getByTestId("mod-sub-watcher"), { after: 1200 });
    await s.hold(2400);
    const spike = page.getByText("Pic de réclamations").nth(1);
    await s.click(page.getByText("facebook: @electro.bizerte.demo").first().or(spike), {
      after: 1500,
    });
    await s.hold(4200);

    // The assistant.
    await s.click(page.getByRole("button", { name: /Assistant/ }).first(), { after: 900 });
    await s.type(page.getByPlaceholder("Posez votre question…"), "kifech na3mel réclamation?", {
      delay: 70,
    });
    await s.hold(500);
    await s.press("Enter", { after: 300 });
    await page
      .getByText("Cette réponse vous a aidé")
      .first()
      .waitFor({ state: "visible", timeout: 30000 });
    await s.hold(5000);
    await s.press("Escape", { after: 600 });

    // The moderator's buttons: the AI's checks are information; these decide.
    await s.goto("/moderation/claims?part=final_review", { settle: 2000 });
    await page.getByTestId("mod-claims-row").first().waitFor({ state: "visible", timeout: 30000 });
    await s.click(page.getByTestId("mod-claims-row").first(), { after: 900 });
    await page.getByTestId("mod-claim-case").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1200);
    await s.reveal(page.getByTestId("mod-claim-ai"));
    await s.hold(3000);
    await s.hover(page.getByTestId("decide-final_confirm"), { hold: 2000 });
    await s.hover(page.getByTestId("decide-pull_back"), { hold: 2600 });
  },
};

await runIfMain(import.meta.url, scene);
