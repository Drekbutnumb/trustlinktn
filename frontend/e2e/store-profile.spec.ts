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
  // two buyers answered "comme sur la photo": the two counts, never a score out of ten
  await expect(facts).toContainText("sur 2");
  await expect(facts).toContainText("2 acheteurs ont répondu");
  await expect(facts).not.toContainText("sur 10");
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
  await panel.getByRole("radiogroup", { name: "La teinte" }).getByRole("radio").nth(3).click();
  await expect(panel.getByRole("status").first()).toHaveText("Enregistré.");
});

test("the store's disputes show their masked story, their state and 'Lire le fil'", async ({
  page,
}) => {
  await page.goto(`/stores/${CHIC}`);
  await page.getByTestId("store-tab-disputes").click();
  const tab = page.getByTestId("store-disputes-tab");
  await expect(tab).toContainText("tenu par TrustLinkTN");
  await expect(tab).toContainText("Résolus avec l'acheteur");
  const cards = page.getByTestId("store-dispute");
  const none = tab.getByText("Aucun litige public sur cette boutique.");
  // the list loads after the facts: wait for cards or the empty line before choosing
  await expect(cards.first().or(none)).toBeVisible();
  if ((await cards.count()) === 0) {
    await expect(tab).toContainText("Aucun litige public sur cette boutique.");
    return;
  }
  const first = cards.first();
  await expect(first).toContainText("Lire le fil");
  await expect(first.getByTestId("store-dispute-state")).toHaveText(
    /Non vérifié|Revue finale|Vérifié par un modérateur/,
  );
  // the title is never empty: the masked public text, not "[object Object]"
  expect((await first.locator("strong").first().innerText()).trim().length).toBeGreaterThan(2);
  expect(await tab.innerText()).not.toContain("[object Object]");
  await expectNoLabels(page);
});

test("the products show as a grid, a timeline, a list or a lookbook, and the choice stays", async ({
  page,
}) => {
  await page.goto(`/stores/${CHIC}`);
  await page.getByTestId("store-tab-products").click();
  await expect(page.getByTestId("store-products-grid")).toBeVisible();
  await page.getByTestId("store-size-small").click();
  await page.getByTestId("store-view-time").click();
  await expect(page.getByTestId("store-products-time")).toBeVisible();
  await page.getByTestId("store-view-list").click();
  await expect(page.getByTestId("store-products-list")).toBeVisible();
  // the reader's choice is kept on this device
  await page.reload();
  await page.getByTestId("store-tab-products").click();
  await expect(page.getByTestId("store-products-list")).toBeVisible();
  await page.getByTestId("store-view-look").click();
  await expect(page.getByTestId("store-products-look")).toBeVisible();
  await page.getByTestId("store-view-grid").click();
});

test("Infos: the shop, delivery by region, when it answers, the business contact", async ({
  page,
}) => {
  await page.goto(`/stores/${CHIC}`);
  await page.getByTestId("store-tab-infos").click();
  const infos = page.getByTestId("store-infos");
  await expect(infos.getByTestId("store-delivery")).toContainText("Livraison");
  await expect(infos.getByTestId("store-reply-week")).toContainText("Quand elle répond");
  await expect(infos.getByTestId("store-contact")).toContainText("Contact");
  await expect(infos).toContainText("Le magasin");
  await expectNoLabels(page);
});

test("the owner edits in place and sees her page as a buyer", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto(`/stores/${CHIC}`);
  await page.getByTestId("store-mode-edit").click();
  await expect(page.getByTestId("store-cover-tools")).toContainText("Changer l'image");
  await expect(page.getByTestId("store-edit-tagline")).toBeVisible();
  await page.getByTestId("store-tab-infos").click();
  await expect(page.getByTestId("store-edit-description")).toBeVisible();
  // "Vue acheteur": no owner tool, and the way back
  await page.getByTestId("store-mode-buyer").click();
  await expect(page.getByTestId("store-buyer-view")).toContainText(
    "Vous voyez votre page comme un acheteur",
  );
  await expect(page.getByTestId("store-cover-tools")).toHaveCount(0);
  await expect(page.getByTestId("store-owner-add")).toHaveCount(0);
  await page.getByTestId("store-back-to-mine").click();
  await expect(page.getByTestId("store-buyer-view")).toHaveCount(0);
  await expect(page.getByTestId("store-owner-add")).toBeVisible();
  // her products carry her tools
  await page.getByTestId("store-tab-products").click();
  await expect(page.getByTestId("store-product-tools").first()).toContainText("Modifier");
});

test("the owner picks a layout: 'Journal' opens on the posts", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "changes the demo store once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto(`/stores/${CHIC}`);
  await page.getByTestId("store-display-toggle").click();
  await page.getByTestId("store-layout-journal").click();
  await expect(page.getByTestId("store-tab-posts")).toHaveText(/Journal/);
  await expect(page.getByTestId("store-tab-showcase")).toHaveCount(0);
  // back to the demo's layout
  await page.getByTestId("store-layout-vitrine").click();
  await expect(page.getByTestId("store-tab-showcase")).toBeVisible();
});

test("a reader can report the store page from its menu", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_youssef");
  await page.goto(`/stores/${CHIC}`);
  await page.getByRole("button", { name: "Plus", exact: true }).click();
  await page.getByTestId("store-report").click();
  await expect(page.getByRole("dialog")).toBeVisible();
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

test("her own profile: her posts and comments with their status, the nickname, the guide", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/profile/amira");
  await page.getByTestId("profile-tab-myPosts").click();
  await expect(page.getByTestId("profile-tabs")).toContainText(
    "Cette liste n'est visible que par vous",
  );
  await page.getByTestId("profile-tab-myComments").click();
  await expect(page.getByTestId("profile-tabs")).toContainText(
    "Cette liste n'est visible que par vous",
  );
  // the public's eyes do not see her own lists
  await page.getByTestId("eye-public").click();
  await expect(page.getByTestId("profile-tab-myPosts")).toHaveCount(0);
  await page.getByTestId("eye-me").click();
  await expect(page.getByTestId("profile-guide")).toContainText("Guide de démarrage");
  // the nickname field, with the 30-day rule
  await page.getByTestId("profile-edit").click();
  await expect(page.getByTestId("profile-nick")).toHaveValue("amira");
  await expect(page.getByTestId("profile-nick-note")).toContainText(/30 jours|changer à nouveau/);
  if (await page.getByTestId("profile-nick").isEnabled()) {
    await page.getByTestId("profile-nick").fill("am");
    await expect(page.getByTestId("profile-nick-note")).toContainText("Trois lettres au moins.");
  }
});

test("another member's profile has a menu: report it, stop seeing her posts", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_youssef");
  await page.goto("/profile/amira");
  await page.getByTestId("profile-menu").click();
  await expect(page.getByTestId("profile-report")).toHaveText("Signaler ce profil");
  await expect(page.getByTestId("profile-hide")).toHaveText("Ne plus voir ses publications");
  await page.getByTestId("profile-report").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
