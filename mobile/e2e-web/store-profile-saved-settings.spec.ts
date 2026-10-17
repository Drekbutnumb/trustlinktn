/**
 * The public and personal pages (store-desktop, profile-desktop, saved-desktop, settings-desktop): a
 * store page is public, with the facts record kept by TrustLinkTN and never a score; a buyer's profile
 * shows her own record to her and only the public strip to anyone else; Enregistrés lists her saved
 * things by kind; every Paramètres section opens. Read-only.
 */
import { API, demo, expectNoLabels, requireDevTools, signInAs } from "./helpers";
import { expect, test } from "./pw";

const CHIC = "chic-store";

test("a store page is public: the facts kept by TrustLinkTN, the products, no score", async ({
  page,
  request,
}) => {
  await page.goto(`/stores/${CHIC}`);
  const store = page.getByTestId("store-page");
  await expect(store).toBeVisible();
  await expect(store).toContainText("Chic Store");
  await expect(page.getByTestId("store-verified")).toContainText("Vérifiée");
  const facts = page.getByTestId("store-facts");
  await expect(facts).toContainText(/fiche de faits/i);
  await expect(facts).toContainText("La boutique ne peut ni modifier ni cacher cette fiche.");
  await expect(page.getByTestId("store-evidence-state")).toBeVisible();
  // "Comme sur la photo": a score out of ten only from the setting's minimum of answers, the two
  // counts below it ("1 sur 2", never "5 sur 10" made of two answers)
  const res = await request.get(`${API}/api/v1/public/stores/${CHIC}`);
  expect(res.ok()).toBe(true);
  const pictured = ((await res.json()) as {
    facts: { as_pictured: { yes: number; answered: number; min_answers: number } };
  }).facts.as_pictured;
  const shown = page.getByTestId("store-as-pictured");
  if (!pictured.answered) await expect(shown).toHaveText("—");
  else if (pictured.answered < Math.max(1, pictured.min_answers))
    await expect(shown).toHaveText(`${pictured.yes} sur ${pictured.answered}`);
  else
    await expect(shown).toHaveText(
      `${Math.round((pictured.yes / pictured.answered) * 10)} sur 10`,
    );
  // the evidence state is a tier's words, never a number out of something
  const text = (await store.innerText()).toLowerCase();
  expect(text).not.toMatch(/score|confiance|\/\s*100\b/);
  await expect(page.getByTestId("showcase")).toBeVisible();
  await page.getByTestId("store-tab-products").click();
  await expect(page.getByTestId("store-product").first()).toBeVisible();
  // a guest gets the store's practical side, never "Vous et cette boutique"
  await expect(page.getByTestId("store-side")).toBeVisible();
  await expect(page.getByTestId("store-side")).not.toContainText(/vous et cette boutique/i);
  await expectNoLabels(page);
});

test("a buyer's profile: her record for her, the public strip for another buyer", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/profile/amira");
  const profile = page.getByTestId("profile");
  await expect(profile).toBeVisible();
  await expect(page.getByTestId("record")).toContainText(/fiche de fiabilité/i);
  await expect(page.getByTestId("who-looked")).toBeVisible();
  // "Le public": the record is hidden, the public strip shows
  await page
    .getByTestId("eye-switch")
    .getByRole("button", { name: "Le public", exact: true })
    .click();
  await expect(page.getByTestId("record")).toHaveCount(0);
  await expect(page.getByTestId("public-strip")).toBeVisible();
  await expect(page.getByTestId("eye-note")).toBeVisible();

  // another buyer: the public view only
  await signInAs(page, demo.personas.buyer2);
  await page.goto("/profile/amira");
  await expect(page.getByTestId("profile")).toBeVisible();
  await expect(page.getByTestId("public-strip")).toBeVisible();
  await expect(page.getByTestId("record")).toHaveCount(0);
  await expect(page.getByTestId("who-looked")).toHaveCount(0);
  await expect(page.getByTestId("eye-switch")).toHaveCount(0);
  await expectNoLabels(page);
});

test("Enregistrés: her saved things, by kind", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/profile");
  await page.getByTestId("menu-saved").click();
  await expect(page).toHaveURL(/\/saved$/);
  const saved = page.getByTestId("saved");
  await expect(saved).toBeVisible();
  await expect(saved).toContainText("vous seul les voyez");
  await expect(page.getByTestId("saved-card").first()).toBeVisible();
  // the "Produits" tab keeps the products
  const productsTab = page.getByTestId("saved-tab-product");
  const n = Number((await productsTab.innerText()).match(/\d+/)?.[0] ?? "0");
  expect(n, "the seed saved products for her").toBeGreaterThan(0);
  await productsTab.click();
  const cards = page.getByTestId("saved-card");
  await expect(cards).toHaveCount(n);
  for (const card of await cards.all()) await expect(card).toContainText(/produit/i);
  await page.getByTestId("saved-tab-all").click();
  await expect(cards.first()).toBeVisible();
});

test("Paramètres: every section opens", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/profile");
  await page.getByTestId("menu-settings").click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByTestId("settings")).toBeVisible();
  await expect(page.getByTestId("identity-card")).toContainText("@amira");

  const sections = {
    account: "account-section",
    privacy: "privacy-section",
    notifications: "notifications-section",
    delivery: "delivery-section",
    security: "security-section",
    tickets: "tickets-section",
    help: "help-section",
  } as const;
  for (const [key, inside] of Object.entries(sections)) {
    await page.getByTestId(`settings-nav-${key}`).click();
    await expect(page).toHaveURL(new RegExp(`/settings/${key}$`));
    const screen = page.getByTestId(`settings-${key}`).filter({ visible: true });
    await expect(screen).toBeVisible();
    await expect(screen.getByTestId(inside).first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByTestId("settings").filter({ visible: true })).toBeVisible();
  }
});
