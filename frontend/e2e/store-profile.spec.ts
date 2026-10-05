/**
 * The store page and the buyer profile (docs/design/store-desktop, profile-desktop; build map section
 * 8a), against the real backend and the demo seed: a store's page is public with its facts record
 * kept by TrustLinkTN; its owner arranges the showcase; a buyer's record is hers, and a store sees it
 * only inside a confirmed order, watermarked. Words are the app's French messages.
 */
import {
  API_ORIGIN,
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

const CHIC = "chic-store";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a store's page is public: facts kept by TrustLinkTN, showcase, products, no score", async ({
  page,
}) => {
  await page.goto(`/stores/${CHIC}`);
  await expect(page.getByTestId("store-page")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Chic Store" })).toBeVisible();
  await expect(page.getByTestId("store-verified")).toContainText("Vérifiée");
  const facts = page.getByTestId("store-facts");
  await expect(facts).toContainText("Fiche de faits");
  await expect(facts).toContainText("La boutique ne peut ni modifier ni cacher cette fiche.");
  await expect(page.getByTestId("showcase")).toBeVisible();
  await page.getByTestId("store-tab-products").click();
  await expect(page.getByTestId("store-product").first()).toBeVisible();
  const text = (await page.getByTestId("store-page").innerText()).toLowerCase();
  expect(text).not.toMatch(/score|confiance/);
  await expectNoLabels(page);
});

test("a buyer who follows it sees 'Suivie' and her own orders with it", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto(`/stores/${CHIC}`);
  await expect(page.getByTestId("store-follow")).toHaveText("Suivie");
  await expect(page.getByTestId("store-side")).toContainText("Vous et cette boutique");
});

test("the owner arranges the showcase from 'Affichage'", async ({ page, request }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo store once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto(`/stores/${CHIC}`);
  await page.getByTestId("store-display-toggle").click();
  const panel = page.getByTestId("store-display");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("La fiche de faits n'est pas ici");
  await expect(panel.getByTestId("store-pin").first()).toBeVisible();
  // a tint is one click, saved at once
  await panel.getByRole("radio").nth(3).click();
  await expect(panel.getByRole("status")).toHaveText("Enregistré.");
});

test("her profile shows her record; the public's eyes do not", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/profile/amira");
  await expect(page.getByTestId("record")).toContainText("Fiche de fiabilité");
  await expect(page.getByTestId("who-looked")).toBeVisible();
  await page.getByTestId("eye-public").click();
  await expect(page.getByTestId("record")).toBeHidden();
  await expect(page.getByTestId("public-strip")).toBeVisible();
  await expect(page.getByTestId("eye-note")).toContainText("comme tout le monde le voit");
});

test("another buyer sees the public profile only", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_youssef");
  await page.goto("/profile/amira");
  await expect(page.getByTestId("public-strip")).toBeVisible();
  await expect(page.getByTestId("record")).toHaveCount(0);
  await expectNoLabels(page);
});

test("a store sees her record inside its confirmed order, watermarked", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  // the store's confirmed order with Amira (the seed's)
  const login = await request.post(`${API_ORIGIN}/api/v1/dev/login-as`, {
    data: { key: demo.personas.verifiedStoreOwner },
  });
  const token = ((await login.json()) as { access_token: string }).access_token;
  const list = await request.get(`${API_ORIGIN}/api/v1/me/store/orders?tab=all&limit=50`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const items = (
    (await list.json()) as {
      items: { id: string; status: string; buyer?: { nickname?: string } | null }[];
    }
  ).items;
  const order = items.find((o) => o.buyer?.nickname === "amira" && o.status === "confirmed");
  test.skip(!order, "no confirmed order of Amira at Chic Store in this seed");

  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto(`/profile/amira?order=${order!.id}`);
  const record = page.getByTestId("record");
  await expect(record).toBeVisible();
  await expect(record).toContainText("Vue pour cette commande seulement");
  await expect(page.getByTestId("profile-side")).toContainText("Votre commande avec cet acheteur");
});
