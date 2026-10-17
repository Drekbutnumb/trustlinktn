// Scene 3: a buyer's home, then the guide "Premiers pas" opened from the account menu (demo-script steps 20 and 0).
// Persona: buyer_amira. The guide ends with "Ne plus afficher" so it does not come back in the next scenes.
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 3,
  slug: "home-and-guide",
  title: "A buyer's home, and the guide",
  line: "Her disputes, her agenda, the stores she follows. Then the guide lights real parts of the pages.",
  persona: "buyer_amira",
  async run(s) {
    const { page } = s;
    await s.goto("/home", { settle: 1800 });
    await s.hold(2500);
    await s.hover(page.getByText("Pour info").first(), { hold: 1500 });
    await s.hover(page.getByText("Vos échéances").first(), { hold: 1800 });
    await s.hover(page.getByText("Mes litiges").first(), { hold: 1500 });
    await s.scroll(520, { at: { x: 680, y: 560 } });
    await s.hold(2200);
    await s.scroll(520);
    await s.hold(2000);
    await s.scroll(-1040, { perStep: 70 });
    await s.hold(1200);
    // The guide, from the account menu.
    await s.click(page.locator('[data-slot="account-button"]'), { after: 900 });
    await s.hold(900);
    await s.click(page.getByTestId("account-guide"), { after: 900 });
    const welcome = page.getByTestId("guide-welcome");
    await welcome.waitFor({ state: "visible", timeout: 15000 });
    await s.hold(3500);
    await s.click(welcome.getByTestId("guide-start"), { after: 600 });
    // Step 1: the check box lit on /check.
    const pop = page.getByTestId("guide-popover");
    await pop
      .getByText("Vérifier avant de payer")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await page
      .getByTestId("guide-tour")
      .and(page.locator('[data-settled="true"]'))
      .waitFor({ timeout: 15000 });
    await s.hold(3800);
    await s.click(pop.getByTestId("guide-next"), { after: 600 });
    // Step 2: the public feed lit on /home.
    await pop
      .getByText("Les litiges publics")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await page
      .getByTestId("guide-tour")
      .and(page.locator('[data-settled="true"]'))
      .waitFor({ timeout: 15000 });
    await s.hold(3800);
    await s.click(page.getByTestId("guide-quit"), { after: 900 });
    await s.hold(1800);
    await s.click(page.getByTestId("guide-quit-dismiss"), { after: 1200 });
    await s.hold(1500);
  },
};

await runIfMain(import.meta.url, scene);
