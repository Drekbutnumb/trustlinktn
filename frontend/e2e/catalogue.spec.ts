/**
 * "Ma boutique › Produits" and the product window (docs/design/dashboard-desktop.dc.html; build map
 * section 6), against the real backend and the demo seed: a verified store fills a product step by
 * step (it saves itself), publishing needs a photo, then it is on the Marché. A buyer has no "Ma
 * boutique". Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a buyer has no 'Ma boutique'", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/dashboard/products");
  await expect(page.getByTestId("catalogue-denied")).toBeVisible();
});

test("a store fills a product, it saves itself, a photo is needed, then it is online", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/products");
  await expect(page.getByTestId("catalogue-card").first()).toBeVisible();
  await page.getByTestId("new-product").click();
  const editor = page.getByTestId("product-editor");
  await expect(editor).toBeVisible();
  const step = (name: string) => editor.getByRole("navigation").getByRole("button", { name });

  const name = `Robe en lin vert ${Date.now() % 100000}`;
  await step("L'essentiel").click();
  await editor.getByTestId("editor-name").fill(name);
  await editor.getByRole("button", { name: "Robe", exact: true }).click();
  // The draft is made at the first change: the address names it.
  await expect(page).toHaveURL(/product=[0-9a-f-]{36}/);

  await step("Options et stock").click();
  await editor.getByRole("button", { name: "Vert", exact: true }).click();
  await editor.getByRole("button", { name: "M", exact: true }).click();
  await editor.getByTestId("stock-grid").getByRole("spinbutton").first().fill("3");

  await step("Prix").click();
  await editor.getByTestId("editor-price").fill("75");
  await expect(editor.getByTestId("editor-completeness")).not.toHaveText(/^0 %/);

  // Without a photo it can't go online: the refusal names what is missing.
  await step("Publication").click();
  await editor.getByTestId("editor-publish").click();
  await expect(editor.getByTestId("editor-incomplete")).toContainText("il manque");
  await expect(editor.getByTestId("editor-incomplete")).toContainText("photo");

  await step("Photos").click();
  await editor
    .getByTestId("photo-input")
    .first()
    .setInputFiles({ name: "robe.png", mimeType: "image/png", buffer: PNG_1X1 });
  await expect(editor.getByRole("button", { name: "Retirer cette photo" })).toBeVisible();
  // complete now: the refusal is gone
  await expect(editor.getByTestId("editor-incomplete")).toBeHidden();

  await step("Publication").click();
  await editor.getByTestId("editor-publish").click();
  await expect(editor.getByTestId("editor-status")).toContainText("En ligne");
  // said at once, with the way to the product on the Marché
  const done = editor.getByTestId("editor-published");
  await expect(done).toContainText("En ligne");
  await expect(done.getByRole("link", { name: /Voir sur le Marché/ })).toHaveAttribute(
    "href",
    /\/products\/[0-9a-f-]{36}$/,
  );
});
