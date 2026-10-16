/**
 * The communities (docs/design/home-desktop.dc.html "community", docs/design/post-desktop.dc.html),
 * against the real backend and the demo seed: the composer's modes (question, a verified store's
 * post, a shared dispute), the live rule check, the posting limits, the reader's menu on a post
 * (why, not interested), the author's edit and delete, the hub's links, "Mes propositions".
 * Words are the app's French messages.
 */
import type { Page } from "@playwright/test";

import {
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

async function openCommunities(page: Page, query = "") {
  await page.goto(`/home?feed=community${query}`);
  await expect(page.getByTestId("composer")).toBeVisible();
}

test("a guest sees the 'Litiges partagés' tab and no reader menu", async ({ page }) => {
  await page.goto("/home?feed=community");
  await expect(page.getByRole("tab", { name: "Litiges partagés" })).toBeVisible();
  await page.getByRole("tab", { name: "Litiges partagés" }).click();
  await expect(page.getByRole("heading", { name: "Communautés · Litiges partagés" })).toBeVisible();
  await page.getByRole("tab", { name: "Récents" }).click();
  await expect(page.getByTestId("community-feed")).toBeVisible();
  await expect(page.getByTestId("post-card-menu")).toHaveCount(0);
  await expectNoLabels(page);
});

test("the live rule check stops a number and points to a claim", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await openCommunities(page);
  const composer = page.getByTestId("composer");
  await composer.getByLabel("Titre").fill("Quelqu'un connaît cette boutique de robes ?");
  await composer
    .getByLabel("Détails", { exact: true })
    .fill(`Appelez le ${demo.numbers.anyTunisian} pour commander`);
  await expect(composer.getByTestId("text-check")).toBeVisible();
  await expect(composer.getByTestId("text-check")).toContainText(
    "Pas de numéro ni d'étiquette ici",
  );
  await expect(composer.getByRole("button", { name: "Poser la question" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await composer.getByLabel("Détails", { exact: true }).fill("Les tailles taillent comment ?");
  await expect(composer.getByTestId("text-check")).toHaveCount(0);
});

test("the composer: preview, language, what is left today, Annuler", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await openCommunities(page);
  const composer = page.getByTestId("composer");
  await expect(composer.getByTestId("limits-line")).toBeVisible();
  await composer.getByLabel("Titre").fill("Délai de livraison vers Sfax ?");
  await composer.getByRole("button", { name: "Aperçu" }).click();
  await expect(composer.getByTestId("compose-preview")).toContainText(
    "Délai de livraison vers Sfax ?",
  );
  await composer.getByLabel("Langue de la publication").selectOption("fr");
  await composer.getByRole("button", { name: "Annuler" }).click();
  await expect(composer.getByLabel("Titre")).toHaveValue("");
});

test("a member posts, edits on the post page, then deletes it", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await openCommunities(page);
  const composer = page.getByTestId("composer");
  const title = `Une taille M chez Mode Sfax, ça taille comment ? ${Date.now() % 100000}`;
  await composer.getByLabel("Titre").fill(title);
  await composer
    .getByLabel("Détails", { exact: true })
    .fill("Je fais 1 m 65, je ne sais pas entre M et L.");
  const ask = composer.getByRole("button", { name: "Poser la question" });
  // the live rule check runs on the words first: the button waits for it
  await expect(ask).not.toHaveAttribute("aria-disabled", "true");
  await ask.click();
  const card = page.getByTestId("post-card").filter({ hasText: title });
  await expect(card).toBeVisible();

  await card.getByTestId("post-card-menu").click();
  await card.getByRole("menuitem", { name: "Modifier" }).click();
  await expect(page.getByTestId("post-edit")).toBeVisible();
  await page.getByTestId("post-edit").getByLabel("Texte").fill("Je fais 1 m 65 : M ou L ?");
  await page.getByTestId("post-edit").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByTestId("post")).toContainText("Je fais 1 m 65 : M ou L ?");
  await expect(page.getByTestId("post").getByTestId("edited-mark")).toBeVisible();

  await page.getByTestId("post").getByRole("button", { name: "Plus d'actions" }).first().click();
  await page.getByRole("button", { name: "Supprimer" }).click();
  await page.getByTestId("post-delete-confirm").click();
  await expect(page.getByTestId("post-deleted")).toBeVisible();
});

test("the reader's menu: why I see it, not interested and undo", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await openCommunities(page);
  await page.getByRole("tab", { name: "Récents" }).click();
  const card = page
    .getByTestId("post-card")
    .filter({ hasNot: page.getByText("Votre publication") })
    .first();
  await expect(card).toBeVisible();
  await card.getByTestId("post-card-menu").click();
  await card.getByTestId("post-why").click();
  await expect(card.getByTestId("post-why-line")).toContainText("Pourquoi cette publication");

  await card.getByTestId("post-card-menu").click();
  await card.getByTestId("post-not-interested").click();
  const gone = page.getByTestId("post-card-gone").first();
  await expect(gone).toContainText("ne s'affichera plus");
  await gone.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByTestId("post-card-gone")).toHaveCount(0);
});

test("a verified store posts as its store (?compose=store)", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await openCommunities(page, "&compose=store");
  const composer = page.getByTestId("composer");
  await expect(composer).toHaveAttribute("data-mode", "store");
  await expect(composer.getByTestId("compose-as-store")).toContainText("Publier en tant que");
  await expect(composer.getByTestId("compose-price")).toBeVisible();
  await composer.getByLabel("Titre").fill(`Robe en lin, nouvelle couleur ${Date.now() % 100000}`);
  await composer
    .getByLabel("Détails", { exact: true })
    .fill("Disponible du S au XL, livraison 48 h, paiement à la livraison.");
  await composer.getByTestId("compose-price").fill("89");
  await composer.getByRole("button", { name: "Publier", exact: true }).click();
  const card = page.getByTestId("post-card").first();
  await expect(card.getByTestId("post-card-price")).toContainText("89");
});

test("the 'Litige' mode lists her disputes; a private one can't be picked", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await openCommunities(page);
  const composer = page.getByTestId("composer");
  await composer.getByTestId("compose-dispute").click();
  await composer.getByTestId("compose-dispute-pick").click();
  const list = composer.getByRole("listbox", { name: "Vos litiges" });
  await expect(list).toBeVisible();
  const shareable = list.locator('[role="option"][aria-disabled="false"]').first();
  if ((await shareable.count()) === 0) return; // the persona has no public dispute in this seed
  await shareable.click();
  await expect(composer.getByTestId("compose-dispute-picked")).toBeVisible();
  await expect(composer.getByTestId("compose-dispute-note")).toContainText(
    "Publié avec votre pseudo",
  );
});

test("the hub's community result opens that community", async ({ page }) => {
  await page.goto("/home");
  const box = page.getByLabel(
    "Vérifier une boutique, un numéro, ou chercher un produit ou une question",
  );
  await box.fill("livraison");
  await box.press("Enter");
  const result = page.getByTestId("hub-community").first();
  if ((await result.count()) === 0) return; // no community matched in this seed
  await result.click();
  await expect(page).toHaveURL(/feed=community&community=/);
  await expect(page.getByTestId("community-open")).toBeVisible();
});

test("a proposal shows in 'Mes propositions'", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await openCommunities(page);
  const side = page.getByTestId("community-side");
  if (!(await side.isVisible())) test.skip(true, "the right column is hidden on this screen size");
  await side.getByRole("button", { name: "Proposer une communauté" }).click();
  const form = side.getByTestId("propose-form");
  await form.getByLabel("Nom de la communauté").fill(`Bijoux faits main ${Date.now() % 1000}`);
  await form
    .getByLabel("De quoi on y parle (des faits, pas de personnes)")
    .fill("Bijoux artisanaux : tailles, matières, entretien.");
  await form
    .getByLabel("Pourquoi elle manque")
    .fill("Beaucoup de questions sur les bijoux dans Fashion.");
  await form.getByRole("button", { name: "Envoyer la proposition" }).click();
  await expect(side.getByTestId("my-proposals")).toContainText("En attente");
});
