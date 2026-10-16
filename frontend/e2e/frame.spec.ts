/**
 * The app frame (docs/design/home-desktop.dc.html: left menu, account menu, bell, phone bottom
 * bar) on `/home`, against the real backend and the demo seed: a guest, a buyer, a store. The
 * menu's numbers come from `GET /me/counters`, compared here with the API's own answer.
 */
import type { Page } from "@playwright/test";

import { API_ORIGIN, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 640;

function menu(page: Page) {
  return page.getByRole("navigation", { name: "Menu principal" });
}

test("a guest gets the open places and the two ways in, no bell", async ({ page }) => {
  await page.goto("/home");
  await expect(page.getByRole("heading", { level: 1, name: "Accueil" })).toBeVisible();
  if (isPhone(page)) {
    const bar = page.getByRole("navigation", { name: "Navigation" });
    await expect(bar.getByRole("link")).toHaveText(["Accueil", "Vérifier", "Communautés"]);
    await expect(menu(page)).toBeHidden();
  } else {
    const nav = menu(page);
    await expect(nav.getByRole("link", { name: "Accueil", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    for (const name of ["Vérifier", "Communautés", "Créer un compte", "Se connecter"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: "Mes litiges" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/sign-up",
    );
  }
  await expect(page.getByRole("button", { name: /^Notifications/ })).toHaveCount(0);
});

test("a buyer: the eight places, the claim button, the account menu and signing out", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  test.skip(isPhone(page), "the left menu is a desktop element (phones: the bottom bar)");
  await signInAs(page, "buyer_amira");
  await page.goto("/home");

  const nav = menu(page);
  const names = [
    "Accueil",
    "Vérifier",
    "Mes litiges",
    "Mes commandes",
    "Messages",
    "Communautés",
    "Enregistrés",
    "Profil",
  ];
  // A badge adds its words to the name ("Mes litiges 1 réponse attendue"): match the start.
  for (const name of names) {
    await expect(nav.getByRole("link", { name: new RegExp(`^${name}(\\s|$)`) })).toBeVisible();
  }
  await expect(nav.getByRole("link", { name: "Ma boutique" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Déposer une réclamation" })).toHaveAttribute(
    "href",
    "/disputes/new",
  );

  const account = nav.getByRole("button", { name: /^Menu du compte/ });
  await expect(account).toContainText("Compte acheteur");
  await account.click();
  const accountMenu = page.getByRole("menu", { name: "Votre compte" });
  await expect(accountMenu.getByRole("menuitem")).toHaveText([
    // the guide "Premiers pas" (features/guide) opens from the account menu
    "Guide de démarrage",
    "Paramètres",
    "Contacter un modérateur",
    "Se déconnecter",
  ]);
  await page.keyboard.press("Escape");
  await expect(accountMenu).toBeHidden();
  await expect(account).toBeFocused();

  await account.click();
  await accountMenu.getByRole("menuitem", { name: "Se déconnecter" }).click();
  await expect(nav.getByRole("link", { name: "Créer un compte" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Mes litiges" })).toHaveCount(0);
});

test("the badges are the numbers of GET /me/counters", async ({ page, request }) => {
  await requireDevTools(request);
  test.skip(isPhone(page), "the badges sit in the left menu");
  await signInAs(page, "buyer_amira");
  const answer = page.waitForResponse((r) => r.url().endsWith("/api/v1/me/counters"));
  await page.goto("/home");
  const counters = (await (await answer).json()) as Record<string, number | null>;

  const nav = menu(page);
  const disputes = nav.getByRole("link", { name: /^Mes litiges/ });
  if ((counters.disputes_to_answer ?? 0) > 0) {
    await expect(disputes).toContainText(String(counters.disputes_to_answer));
  } else {
    await expect(disputes).toHaveText("Mes litiges");
  }
  const bell = page.getByRole("button", { name: /^Notifications/ });
  const unread = counters.notifications_unread ?? 0;
  await expect(bell).toHaveAccessibleName(
    unread > 0 ? new RegExp(`Notifications, ${unread} non lues?`) : "Notifications",
  );
});

test("a store: 'Ma boutique' and 'Signaler' instead of the buyer's orders", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  test.skip(isPhone(page), "the left menu is a desktop element");
  await signInAs(page, "chic_owner");
  await page.goto("/home");
  const nav = menu(page);
  await expect(nav.getByRole("link", { name: /^Ma boutique/ })).toHaveAttribute(
    "href",
    "/dashboard",
  );
  await expect(nav.getByRole("link", { name: "Mes commandes" })).toHaveCount(0);
  await expect(
    nav.getByRole("link", { name: "Signaler un acheteur ou une société de livraison" }),
  ).toBeVisible();
  await expect(nav.getByRole("button", { name: /^Menu du compte/ })).toContainText(
    "Boutique vérifiée",
  );
});

test("the bell opens its list, closes on Escape and on a click outside", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_amira");
  await page.goto("/home");
  const bell = page.getByRole("button", { name: /^Notifications/ }).first();
  await bell.click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: "Voir toutes les notifications" })).toBeVisible();
  // The list is loaded (rows, or the empty line), never stuck on the spinner.
  await expect(panel.locator("svg.tl-spin")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await bell.click();
  await expect(panel).toBeVisible();
  await page.getByRole("heading", { level: 1, name: "Accueil" }).click();
  await expect(panel).toBeHidden();
});

test("phones: the bottom bar replaces the left menu", async ({ page, request }) => {
  await requireDevTools(request);
  test.skip(!isPhone(page), "phone layout only");
  await signInAs(page, "buyer_amira");
  await page.goto("/home");
  const bar = page.getByRole("navigation", { name: "Navigation" });
  await expect(bar.getByRole("link")).toHaveText([
    "Accueil",
    "Vérifier",
    "Réclamer",
    "Communautés",
    "Profil",
  ]);
  await expect(bar.getByRole("link", { name: "Accueil" })).toHaveAttribute("aria-current", "page");
  await expect(menu(page)).toBeHidden();
});

test("the frame's counters answer 401 without a session", async ({ request }) => {
  const res = await request.get(`${API_ORIGIN}/api/v1/me/counters`);
  expect(res.status()).toBe(401);
});
