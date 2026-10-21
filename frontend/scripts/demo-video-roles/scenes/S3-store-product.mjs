import { PHOTOS, defineScene, runIfMain } from "../roles-lib.mjs";
import { join } from "node:path";

export const scene = defineScene({
  id: "S3",
  slug: "store-product",
  title: "Post a product",
  target: 25,
  account: "freshStore",
  changesData: true,
  after: ["S2"],
  async run(s) {
    const p = s.page;
    await s.goto("/dashboard/products", { ready: p.getByTestId("new-product") });
    await s.hold(600);
    await s.click(p.getByTestId("new-product"));
    const editor = p.getByTestId("product-editor");
    await editor.waitFor({ state: "visible", timeout: 15000 });
    const step = (name) => editor.getByRole("navigation").getByRole("button", { name });

    const opened = s.label(
      "A product in eight steps",
      "The draft saves itself; publishing needs a photo and a price.",
    );
    await s.click(step("Photos"));
    const add = editor
      .locator("label")
      .filter({ has: p.getByTestId("photo-input") })
      .first();
    await s.chooseFile(add, join(PHOTOS, "robe.jpg"));
    await editor
      .getByRole("button", { name: "Retirer cette photo" })
      .waitFor({ state: "visible", timeout: 20000 });
    const left = 5600 - (s.clipTime() - opened) * 1000;
    await s.hold(Math.max(900, left));
    s.label(
      "Photos are checked for reuse",
      "Each photo is compared with known ones; a reused picture is flagged, never blocked.",
    );
    await s.hold(1200);

    await s.click(step("L'essentiel"));
    await s.type(editor.getByTestId("editor-name"), "Robe en lin beige");
    await s.click(editor.getByRole("button", { name: "Robe", exact: true }));
    await p.waitForURL(/product=[0-9a-f-]{36}/, { timeout: 15000 });
    await s.hold(500);

    await s.click(step("Options et stock"));
    await s.click(editor.getByRole("button", { name: "Beige", exact: true }));
    await s.click(editor.getByRole("button", { name: "M", exact: true }));
    await s.type(editor.getByTestId("stock-grid").getByRole("spinbutton").first(), "3");
    await s.hold(500);

    await s.click(step("Prix"));
    await s.type(editor.getByTestId("editor-price"), "75");
    await s.hold(600);

    await s.click(step("Publication"));
    await s.hold(500);
    await s.click(editor.getByTestId("editor-publish"));
    await editor
      .getByTestId("editor-status")
      .filter({ hasText: "En ligne" })
      .waitFor({ state: "visible", timeout: 20000 });
    s.label(
      "On the Marché at once",
      "No fee, no ranking: the product sits next to every other store's.",
    );
    await s.hold(3000);
  },
});

await runIfMain(import.meta.url, scene);
