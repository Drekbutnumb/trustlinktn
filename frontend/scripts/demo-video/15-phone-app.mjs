import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 15,
  slug: "phone-app",
  mode: "phone",
  title: "The phone app",
  line: "The same accounts, data and rules on a phone: home, Marché, proofs, and Arabic right to left.",
  persona: "buyer_amira",
  async run(s) {
    const { page } = s;
    const tap = (id) => page.getByTestId(id);
    await s.goto("/", { ready: tap("home-screen"), settle: 1800 });
    await s.hold(2800);
    await s.scroll(420, { at: { x: 187, y: 520 }, perStep: 35 });
    await s.hold(2400);
    await s.scroll(-420, { perStep: 50 });
    await s.hold(800);
    await s.click(tap("home-views-market"), { after: 1200 });
    await tap("market-card").first().waitFor({ state: "visible", timeout: 30000 });
    await s.settled(900);
    await s.hold(2400);
    await s.scroll(560, { at: { x: 187, y: 520 }, perStep: 35 });
    await s.hold(2600);
    await s.scroll(-560, { perStep: 50 });
    await s.hold(500);

    await s.click(tap("tab-check"), { after: 1200 });
    await s.hold(2400);

    await s.click(tap("tab-profile"), { after: 1200 });
    await s.hold(1400);
    await s.click(tap("menu-orders"), { after: 1200 });
    await tap("orders-facts").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(900);
    await s.hold(2600);
    await s.click(tap("proofs-link"), { after: 1200 });
    await tap("proofs-list").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(900);
    await s.hold(4200);
    await s.scroll(300, { at: { x: 187, y: 520 }, perStep: 35 });
    await s.hold(2600);

    await s.click(tap("back").last(), { after: 900 });
    await s.click(tap("back").last(), { after: 1200 });
    await tap("profile-tab").waitFor({ state: "visible", timeout: 30000 });
    const sw = tap("locale-switch");
    await s.reveal(sw, { top: 120, bottom: 120 });
    await s.hold(1400);
    await s.click(tap("locale-switch-ar"), { after: 1500 });
    await s.hold(2600);
    await s.click(tap("tab-home"), { after: 1200 });
    await tap("home-screen").waitFor({ state: "visible", timeout: 30000 });
    await s.settled(900);
    await s.hold(3200);
    await s.scroll(460, { at: { x: 187, y: 520 }, perStep: 35 });
    await s.hold(2800);
    await s.scroll(-460, { perStep: 50 });
    await s.click(tap("home-views-market"), { after: 1200 });
    await s.hold(3000);
  },
};

await runIfMain(import.meta.url, scene);
