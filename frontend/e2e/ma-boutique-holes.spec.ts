/**
 * "Ma boutique" holes (2026-10-16, package "ma-boutique-products-and-tabs"), against the real
 * backend and the demo seed, as Chic Store's owner: the catalogue's tick and bulk bar, "Dupliquer"
 * then "Supprimer" (asked first), the product window's history, Aujourd'hui's side boxes and keys,
 * Réglages' opening card and the Monday summary preview, the trust card block, the cash export,
 * "Suivre une boutique". Nothing here changes the seed's trust card or the store's state for good.
 * Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("the catalogue ticks products for the bulk bar, duplicates one and deletes the copy", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/products");
  const first = page.getByTestId("catalogue-card").first();
  await expect(first).toBeVisible();

  await first.getByTestId("catalogue-tick").click();
  const bulk = page.getByTestId("catalogue-bulk");
  await expect(bulk).toContainText("1 produit sélectionné");
  await bulk.getByRole("button", { name: "Tout désélectionner" }).click();
  await expect(bulk).toBeHidden();

  await first.getByTestId("product-duplicate").click();
  const editor = page.getByTestId("product-editor");
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(/product=[0-9a-f-]{36}/);
  await expect(editor).toContainText("(copie)");
  await editor.getByRole("button", { name: "Fermer" }).last().click();

  const copy = page.getByTestId("catalogue-card").filter({ hasText: "(copie)" }).first();
  await expect(copy).toBeVisible();
  await copy.getByTestId("product-remove").click();
  await expect(copy.getByTestId("remove-ask")).toContainText("les commandes en cours le gardent");
  await copy.getByTestId("remove-yes").click();
  await expect(page.getByTestId("catalogue-card").filter({ hasText: "(copie)" })).toHaveCount(0);
});

test("the product window shows a product's history; the original photos have their block", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/products");
  await expect(page.getByTestId("originals")).toContainText("MES PHOTOS D'ORIGINE");
  await page
    .getByTestId("catalogue-card")
    .first()
    .getByRole("button", { name: "Modifier" })
    .click();
  const editor = page.getByTestId("product-editor");
  await expect(editor).toBeVisible();
  await editor.getByTestId("editor-history").click();
  await expect(editor.getByTestId("product-history")).toContainText(
    "CE QUI EST ARRIVÉ À CE PRODUIT",
  );
  await editor.getByRole("button", { name: "Description et fiche" }).click();
  await expect(editor.getByTestId("draft-write")).toBeVisible();
});

test("Aujourd'hui has the drawn side boxes and walks the queue with J", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/today");
  await expect(page.getByTestId("today-public")).toContainText("CE QUE LE PUBLIC VOIT");
  await expect(page.getByTestId("today-watch")).toContainText("CHEZ LES BOUTIQUES SUIVIES");
  await expect(page.getByTestId("today-task").first()).toBeVisible();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("j");
  const first = page.getByTestId("today-task").first();
  await expect(first).toHaveAttribute("data-current", "true");
  // Enter takes the task's first button in hand: nothing is done until it is pressed itself
  const kind = await first.getAttribute("data-kind");
  await page.keyboard.press("Enter");
  await expect(first.locator("button, a[href]").first()).toBeFocused();
  await expect(page).toHaveURL(/\/dashboard\/today/);
  await expect(page.getByTestId("today-task").first()).toHaveAttribute("data-kind", kind!);
});

test("Réglages shows the opening card and the Monday summary as it reads now", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/settings?sub=rules");
  const opening = page.getByTestId("settings-opening");
  await expect(opening).toContainText("CONGÉS PRÉVUS");
  await expect(opening.getByRole("switch", { name: "Réponse automatique la nuit" })).toBeVisible();
  await page.getByTestId("dashboard-sub-alerts").click();
  await expect(page.getByTestId("monday-preview")).toContainText(
    "CE QUE VOUS RECEVREZ LUNDI À 9 H",
  );
});

test("Réputation › Carte: the preview in three formats, and removing asks first", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/reputation?sub=card");
  const block = page.getByTestId("reputation-cards");
  await expect(block).toContainText("VOTRE CARTE DE CONFIANCE");
  await block.getByTestId("card-format-post").click();
  await expect(block.getByTestId("card-preview")).toHaveAttribute("data-format", "post");
  // the seed's card stays: the question is asked, then cancelled
  const revoke = block.getByTestId("card-revoke");
  // the card loads after the block: wait for one of its two states before choosing
  await expect(revoke.or(block.getByTestId("card-create"))).toBeVisible();
  if (await revoke.isVisible()) {
    await revoke.click();
    await expect(block.getByTestId("card-revoke-ask")).toContainText("Retirer la carte ?");
    await block.getByRole("button", { name: "Annuler" }).click();
    await expect(block.getByTestId("card-copy")).toBeVisible();
  } else {
    await expect(block.getByTestId("card-create")).toBeVisible();
  }
});

test("Livraison exports the cash list; Marché › Veille can look for a store to follow", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/delivery?sub=cash");
  const exportButton = page.getByTestId("cash-export");
  if (await exportButton.isVisible()) {
    const download = page.waitForEvent("download");
    await exportButton.click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  }
  await page.goto("/dashboard/market?sub=watch");
  await expect(page.getByTestId("watch-follow")).toContainText("Suivre une boutique");
});

test("Réglages › La boutique: the returns are the set-up's editor, its rule shown, its words saved", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/settings");
  const editor = page.getByTestId("returns-editor");
  const text = editor.getByRole("textbox", { name: "Votre politique de retour" });
  const saved = () =>
    page.waitForResponse(
      (r) => r.url().includes("/api/v1/me/store/details") && r.request().method() === "PATCH",
    );
  // the ready rule the store picked in its set-up shows picked (the old box was empty)
  const picked = editor.locator('input[type="radio"]:checked');
  await expect(picked).toHaveCount(1);
  const rule = (await picked.getAttribute("value"))!;
  // its own words while a rule is picked: the rule is let go, saved without a conflict
  let answer = saved();
  await text.fill("Échange sous 5 jours, l'article non porté, dans son emballage.");
  expect((await answer).status()).toBe(200);
  await expect(editor.getByRole("status")).toHaveText("Enregistré");
  await expect(editor.locator('input[type="radio"]:checked')).toHaveCount(0);
  // back as it was: the rule again (its words go)
  answer = saved();
  await editor.locator(`label[data-rule="${rule}"]`).click();
  expect((await answer).status()).toBe(200);
  await expect(editor.locator('input[type="radio"]:checked')).toHaveAttribute("value", rule);
  await expect(text).toHaveValue("");
});
