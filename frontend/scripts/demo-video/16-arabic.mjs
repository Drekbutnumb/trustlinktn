// Scene 16: Arabic on the website: /ar/home, right to left (demo-script P1 "Switch ... to Arabic").
// Persona: buyer_amira. About 20 s: the home, a slow scroll, then Vérifier in Arabic.
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 16,
  slug: "arabic",
  title: "Arabic, right to left",
  line: "The whole website turns around: layout, numbers and handles keep their own direction.",
  persona: "buyer_amira",
  locale: "ar-TN",
  async run(s) {
    const { page } = s;
    await s.goto("/ar/home", { settle: 2200, ready: page.locator("main") });
    await s.hold(3200);
    await s.scroll(460, { at: { x: 720, y: 560 }, perStep: 35 });
    await s.hold(2600);
    await s.scroll(460, { perStep: 35 });
    await s.hold(2400);
    await s.scroll(-920, { perStep: 55 });
    await s.hold(800);
    await s.goto("/ar/check", { settle: 1800 });
    await s.hold(3600);
    await s.hover(page.getByRole("combobox").first(), { hold: 2400 });
  },
};

await runIfMain(import.meta.url, scene);
