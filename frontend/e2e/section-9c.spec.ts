import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("Commandes is a board of five steps, with packing mode and an off-Marché order", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/orders");
  for (const col of ["to_confirm", "to_prepare", "with_carrier", "awaiting_buyer", "done"])
    await expect(page.getByTestId(`board-col-${col}`)).toBeVisible();
  await page.getByTestId("board-source-market").click();
  await expect(page.getByTestId("board-source-market")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("pack-open").click();
  await expect(page.getByTestId("pack-mode")).toContainText("Mode préparation");
  await page.getByRole("button", { name: "Fermer" }).click();
  await page.getByTestId("dashboard-new-order").click();
  const drawer = page.getByTestId("new-order");
  await expect(drawer).toContainText("Commande hors Marché");
  await expect(page.getByTestId("new-order-send")).toBeDisabled();
  await page.getByTestId("new-order-phone").fill("+216 20 000 777");
  await expect(drawer).toContainText("un lien pour confirmer");
  await expect(drawer).not.toContainText("Répondez OUI");
});

test("Marché › Prix compares the store with its category, without naming anyone", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/market");
  const bench = page.getByTestId("market-bench");
  await expect(bench).toContainText("Vous et votre catégorie");
  await expect(bench).toContainText("Temps de réponse");
  const text = (await bench.innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude/);
});

test("a store shares a product in a community: the composer shows its card", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/products");
  const share = page.getByTestId("share-community").first();
  await expect(share).toBeVisible();
  await share.click();
  await expect(page).toHaveURL(/\/home\?feed=community&share=/);
  await expect(page.getByTestId("share-preview").getByTestId("shared-product")).toBeVisible();
  await page.getByTestId("share-shape-mini").click();
  await expect(page.getByTestId("share-preview").getByTestId("shared-product")).toHaveAttribute(
    "data-shape",
    "mini",
  );
});

test("the Marché has a photo search and, signed in, the stores I follow", async ({
  page,
  request,
}, testInfo) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/market");
  await expect(page.getByTestId("market-photo")).toBeVisible();
  await page.getByRole("button", { name: "Suivies" }).click();
  await expect(page.getByTestId("market")).toBeVisible();
  if (testInfo.project.name === "chromium")
    await expect(page.getByTestId("market-side")).toBeVisible();
});

test("Mes litiges lists the disputes I follow", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes");
  await page.getByRole("tab", { name: "Suivis" }).click();
  await expect(
    page.getByTestId("followed-disputes").or(page.getByText("Vous ne suivez aucun litige")),
  ).toBeVisible();
});

test("an order shows the store's facts kept by TrustLinkTN", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/orders");
  await page
    .getByTestId("order-row")
    .first()
    .getByRole("link", { name: /Ouvrir la commande/ })
    .click();
  await expect(page.locator('[data-testid="store-facts"]:visible')).toContainText("Répond en");
});

test("questions asked three times become a proposal for the store's FAQ", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/settings?sub=replies");
  await expect(page.getByTestId("faq-proposals")).toContainText("Questions qui reviennent");
});

test("the board shows the order taken on Facebook, waiting for the buyer's WhatsApp", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/orders");
  await expect(page.getByTestId("board-col-to_confirm")).toContainText("Facebook");
  await expect(page.getByTestId("board-whatsapp").first()).toBeVisible();
});

test("the store page's reviews: as drawn, filtered, with their useful votes", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/stores/chic-store");
  await page.getByTestId("store-tab-buyers").click();
  await expect(page.getByTestId("review-filters")).toBeVisible();
  await page.getByRole("button", { name: /^Pas tout à fait comme annoncé/ }).click();
  await expect(page.getByTestId("store-buyers")).toContainText("pas comme annoncé");
  await expect(page.getByTestId("review-useful").first()).toBeVisible();
});

test("Ma boutique › Messages: one inbox, a thread, a proposed answer", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/inbox");
  await expect(page.getByTestId("store-inbox")).toBeVisible();
  await page.getByTestId("inbox-filter-question").click();
  await page.getByTestId("inbox-item").first().click();
  await expect(page.getByTestId("inbox-thread")).toContainText(/public|privé/);
  await page.getByTestId("inbox-draft").click();
  await expect(
    page.getByTestId("inbox-answer").or(page.getByText("Pas de proposition")),
  ).toBeVisible();
  const text = (await page.getByTestId("store-inbox").innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|\+216 ?\d{2}/);
});
