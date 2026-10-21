import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "B7",
  slug: "phone-app",
  title: "The phone app",
  target: 15,
  mode: "phone",
  persona: null,
  async run(s) {
    const page = s.page;
    const tap = (id) => page.getByTestId(id);
    await s.goto("/check", { ready: tap("verify-input") });
    await s.type(tap("verify-input"), "instagram.com/chic.store.demo");
    s.label(
      "The same rules on the phone",
      "One API, one record: the app checks a store with the same facts.",
    );
    await s.click(tap("verify-run"), { after: 200 });
    await s.waitFor(tap("store-report"), { factor: 4 });
    await s.hold(2500);
    await s.click(tap("report-why"), { after: 300 });
    await s.waitFor(page.getByText("RÈGLE", { exact: true }), { factor: 2 });
    await s.hold(2000);
    const rows = tap("report-row").first();
    if (await rows.count()) {
      await s.glide(187, 560);
      await s.reveal(rows, { top: 110, bottom: 200 });
      await s.hold(1800);
    }
  },
});

await runIfMain(import.meta.url, scene);
