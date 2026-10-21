import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "X2",
  slug: "example-phone",
  title: "Example: the phone app",
  target: 12,
  mode: "phone",
  async run(s) {
    const tap = (id) => s.page.getByTestId(id);
    await s.goto("/check", { ready: tap("verify-input") });
    s.label(
      "The same rules on the phone",
      "One API, one record: the app checks a store with the same facts.",
    );
    await s.type(tap("verify-input"), "instagram.com/chic.store.demo");
    await s.click(tap("verify-run"));
    await s.waitFor(tap("store-report"));
    await s.hold(2500);
    await s.click(tap("report-why"));
    await s.hold(1500);
  },
});

await runIfMain(import.meta.url, scene);
