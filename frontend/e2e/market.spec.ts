/**
 * The Marché and a product's window (docs/design/home-desktop.dc.html, feed = market; build map
 * section 6), against the real backend and the demo seed: public listing, totals for a governorate,
 * the search that understands words, the window with its thread. Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a guest browses the Marché: cards, totals for a governorate, the product window", async ({
  page,
}) => {
  await page.goto("/market");
  const market = page.getByTestId("market");
  await expect(market.getByTestId("market-card").first()).toBeVisible();
  // the count is never a page size passed for a total: while "Voir plus" has more, it says so
  if (await market.getByTestId("market-more").isVisible())
    await expect(market.getByTestId("market-count")).toContainText("plus de");
  const text = (await market.innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|recommandé|sponsoris/);

  await page.getByTestId("market-governorate").selectOption("sfax");
  await expect(market.getByTestId("card-total").first()).toContainText("au livreur");

  await market
    .getByRole("button", { name: /^Ouvrir / })
    .first()
    .click();
  const win = page.getByTestId("product-window");
  await expect(win).toBeVisible();
  await expect(win.getByTestId("product-delivery")).toContainText("À donner au livreur");
  await expect(win.getByTestId("product-thread")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(win).toBeHidden();
});

test("the search understands Derja words and hashtags", async ({ page }) => {
  await page.goto("/market");
  const box = page.getByTestId("market-search");
  await box.fill("kattan");
  await box.press("Enter");
  await expect(page.getByTestId("understood-chip").first()).toBeVisible();
  await expect(page.getByTestId("market-card").first()).toBeVisible();
});

test("a card says what buyers received, links its store and has its menu", async ({ page }) => {
  await page.goto("/market");
  const card = page.getByTestId("market").getByTestId("market-card").first();
  await expect(card).toBeVisible();
  // "reçu comme sur la photo": a number from 3 answers, else "pas encore assez de commandes"
  await expect(card.getByTestId("as-pictured")).toContainText(
    /Reçu comme sur la photo|Pas encore assez de commandes/,
  );
  await card.getByRole("button", { name: "D'où vient ce chiffre ?" }).click();
  await expect(card.getByTestId("pictured-why")).toContainText("à partir de");
  await expect(card.getByTestId("store-link").first()).toHaveAttribute("href", /\/stores\//);
  await card.getByTestId("card-menu").click();
  await expect(
    card.getByRole("menuitem", { name: "En parler dans une communauté" }),
  ).toHaveAttribute("href", /feed=community&share=/);
  await expect(card.getByRole("menuitem", { name: "Copier le lien" })).toBeVisible();
});

test("the window walks the shown products, shares and shows the store", async ({ page }) => {
  await page.goto("/market");
  const market = page.getByTestId("market");
  await expect(market.getByTestId("market-card").nth(1)).toBeVisible();
  await market
    .getByRole("button", { name: /^Ouvrir / })
    .first()
    .click();
  const win = page.getByTestId("product-window");
  await expect(win).toBeVisible();
  // the window is named after its product once it has loaded
  await expect(win).not.toHaveAttribute("aria-label", "Chargement…");
  const first = await win.getAttribute("aria-label");
  // → is the next product of the list (decision "Marché v2"), ← comes back
  await page.keyboard.press("ArrowRight");
  await expect(win).not.toHaveAttribute("aria-label", first ?? "");
  await page.keyboard.press("ArrowLeft");
  await expect(win).toHaveAttribute("aria-label", first ?? "");
  await win.getByTestId("product-next").click();
  await expect(win).not.toHaveAttribute("aria-label", first ?? "");
  await win.getByTestId("product-share").click();
  await expect(win.getByRole("menuitem", { name: "En parler dans une communauté" })).toBeVisible();
  await expect(win.getByTestId("window-store").getByTestId("store-link")).toHaveAttribute(
    "href",
    /\/stores\//,
  );
  await expect(win.getByTestId("as-pictured")).toBeVisible();
  await win.getByTestId("gallery-buyers").click();
  await expect(win.getByTestId("gallery-buyers")).toHaveAttribute("aria-pressed", "true");
  const text = (await win.innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|recommandé/);
});

test("the filter panel grows, its chips can be removed, the search answers while typing", async ({
  page,
}) => {
  await page.goto("/market");
  await page.getByTestId("filters-button").click();
  const panel = page.getByTestId("market-filters");
  await expect(panel).toBeVisible();
  // delivery filters need "Livré à"
  await expect(panel.getByRole("button", { name: "en 48 h ou moins" })).toBeDisabled();
  await page.getByTestId("market-governorate").selectOption("sfax");
  await panel.getByRole("button", { name: "en 48 h ou moins" }).click();
  const active = page.getByTestId("active-filters");
  await expect(active).toContainText("livraison en 48 h");
  await active.getByTestId("active-filter").first().click();
  await expect(active).toBeHidden();

  const box = page.getByTestId("market-search");
  await box.click();
  await box.fill("robe");
  await expect(page.getByTestId("search-panel")).toBeVisible();
  await box.press("Escape");
  await expect(page.getByTestId("search-panel")).toBeHidden();
});

test("Comparer: up to three products side by side, nothing ranked", async ({ page }) => {
  await page.goto("/market");
  await page
    .getByRole("group", { name: "Affichage" })
    .getByRole("button", { name: "Grille" })
    .click();
  const toggles = page.getByTestId("compare-toggle");
  await expect(toggles.nth(1)).toBeAttached();
  await toggles.nth(0).click({ force: true });
  await toggles.nth(1).click({ force: true });
  const tray = page.getByTestId("compare-tray");
  await expect(tray).toBeVisible();
  await tray.getByTestId("compare-open").click();
  const table = page.getByTestId("compare-table");
  await expect(table).toContainText("Comme sur la photo");
  await expect(table).toContainText("Rien n'est classé");
  await page.keyboard.press("Escape");
  await expect(table).toBeHidden();
});

test("a buyer edits and deletes her own comment, and the basket has − / +", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one demo buyer, one basket: desktop only");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/market");
  await page
    .getByTestId("market")
    .getByRole("button", { name: /^Ouvrir / })
    .first()
    .click();
  const thread = page.getByTestId("product-thread");
  const words = `Elle existe en bleu ? (${Date.now() % 100000})`;
  await thread.getByTestId("thread-input").fill(words);
  await thread.getByRole("button", { name: "Envoyer" }).click();
  const mine = thread.getByTestId("thread-message").filter({ hasText: words });
  await expect(mine).toBeVisible();
  await mine.getByTestId("thread-edit").click();
  await mine.getByTestId("thread-edit-input").fill(`${words} En M ?`);
  await mine.getByRole("button", { name: "Enregistrer" }).click();
  await expect(thread.getByText(`${words} En M ?`)).toBeVisible();
  const edited = thread.getByTestId("thread-message").filter({ hasText: `${words} En M ?` });
  await edited.getByTestId("thread-delete").click();
  await edited.getByTestId("thread-delete-confirm").click();
  await expect(thread.getByText(`${words} En M ?`)).toBeHidden();
  await page.keyboard.press("Escape");

  await page.getByTestId("basket-button").click();
  const panel = page.getByTestId("basket-panel");
  await expect(panel).toBeVisible();
  const more = panel.getByTestId("basket-more").first();
  if (await more.isVisible()) {
    await more.click();
    await expect(panel.getByTestId("basket-less").first()).toBeEnabled();
    await panel.getByTestId("basket-less").first().click();
  }
});

test("a signed-in buyer asks a question under a product", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/market");
  await page
    .getByTestId("market")
    .getByRole("button", { name: /^Ouvrir / })
    .first()
    .click();
  const thread = page.getByTestId("product-thread");
  await expect(thread).toBeVisible();
  const words = `Elle taille comment en M ? (${Date.now() % 100000})`;
  await thread.getByTestId("thread-input").fill(words);
  await thread.getByRole("button", { name: "Envoyer" }).click();
  await expect(thread.getByText(words)).toBeVisible();
});

test("the search examples are in the reader's language and find something", async ({ page }) => {
  await page.goto("/ar/market");
  const box = page.getByTestId("market-search");
  await expect(box).toHaveAttribute("placeholder", "فستان كتان أقل من 100 مقاس M");
  await page.getByRole("button", { name: "عطر" }).click();
  await expect(page.getByTestId("market-card").first()).toBeVisible();
  await page.goto("/en/market");
  await expect(page.getByTestId("market-search")).toHaveAttribute(
    "placeholder",
    "linen dress under 100 size M",
  );
});
