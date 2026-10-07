/**
 * Moderation › Comptes (src/features/mod-users), against the real backend and the demo seed, as
 * the demo moderator: the search page (the phone search is admin-only, the id opens an account),
 * one account (facts, stores, parts kept in ?part=), the recent list, a sanction given and lifted
 * with ready reasons, the keys. Words are the app's French messages.
 */
import type { APIRequestContext } from "@playwright/test";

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

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

/** The account id of a demo persona (GET /dev/personas). */
async function accountId(request: APIRequestContext, key: string): Promise<string> {
  const res = await request.get(`${API_ORIGIN}/api/v1/dev/personas`);
  const personas = (await res.json()) as { key: string; account: { user_id: string } | null }[];
  const id = personas.find((p) => p.key === key)?.account?.user_id;
  expect(id, `persona ${key} has an account`).toBeTruthy();
  return id!;
}

test("the search page: phone search for admins only, open by id", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/users");
  await expect(page.getByTestId("mod-tab-users")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("account-search")).toContainText("Trouver un compte");
  // the moderator has no phone search here: one line instead of a broken form
  await expect(page.getByTestId("account-search").getByTestId("admin-only")).toContainText(
    "Réservé aux administrateurs",
  );
  await page.getByTestId("id-open-input").fill("pas-un-identifiant");
  await page.getByTestId("id-open").getByRole("button", { name: "Ouvrir" }).click();
  await expect(page.getByTestId("id-open")).toContainText("Ce n'est pas un identifiant de compte.");

  const id = await accountId(request, demo.personas.verifiedStoreOwner);
  await page.getByTestId("id-open-input").fill(id);
  await page.getByTestId("id-open").getByRole("button", { name: "Ouvrir" }).click();
  await expect(page).toHaveURL(new RegExp(`/moderation/users/${id}$`));
  await expect(page.getByTestId("account-name")).toHaveText("chic.shop");
});

test("one account: facts, stores, parts in the address, recent list", async ({ page, request }) => {
  await requireDevTools(request);
  const id = await accountId(request, demo.personas.verifiedStoreOwner);
  await signInAs(page, demo.personas.moderator);
  await page.goto(`/moderation/users/${id}`);
  await expect(page.getByTestId("account-role")).toHaveText("Membre");
  await expect(page.getByTestId("account-status").first()).toHaveText("Actif");
  // the phone is masked for a moderator
  await expect(page.getByTestId("account-phone")).toContainText("•");
  await expect(page.getByTestId("account-facts")).toContainText("Réclamations déposées");
  await expect(page.getByTestId("account-stores")).toContainText("chic.store.demo");

  await page.getByTestId("mod-sub-sanctions").click();
  await expect(page).toHaveURL(/\?part=sanctions/);
  await expect(page.getByTestId("part-sanctions")).toContainText("Historique des sanctions");

  await page.getByTestId("mod-sub-access").click();
  await expect(page.getByTestId("access-role")).toContainText("Réservé aux administrateurs");
  await expect(page.getByTestId("access-freePhone")).toContainText(
    "Seulement pour un compte supprimé.",
  );
  // admin-only parts and buttons are not offered to a moderator
  await expect(page.getByTestId("mod-sub-history")).toHaveCount(0);
  await expect(page.getByTestId("bar-role")).toHaveCount(0);

  await page.goto("/moderation/users");
  await expect(page.getByTestId("account-list")).toContainText("chic.shop");
  await expectNoLabels(page);
});

test("a moderator gives a filing suspension, then lifts it", async ({ page, request }) => {
  await requireDevTools(request);
  const id = await accountId(request, "buyer_mehdi");
  await signInAs(page, demo.personas.moderator);
  await page.goto(`/moderation/users/${id}?part=sanctions`);
  await expect(page.getByTestId("account")).toBeVisible();

  await page.getByTestId("bar-sanction").click();
  const dialog = page.getByTestId("sanction-dialog");
  await expect(dialog).toBeVisible();
  // the admin-only kind is not offered to a moderator
  await expect(dialog.getByTestId("kind-account_suspended")).toHaveCount(0);
  await dialog.getByTestId("kind-filing_suspended").click();
  await dialog.getByTestId("ready-reason").first().click();
  await expect(dialog.getByTestId("reason-text")).not.toHaveValue("");
  await page.getByTestId("sanction-dialog-confirm").click();
  await expect(page.getByText(/Sanction donnée/)).toBeVisible();
  await expect(page.getByTestId("active-sanction")).toContainText("Dépôt de réclamations suspendu");

  await page.getByTestId("sanction-lift").first().click();
  const lift = page.getByTestId("lift-dialog");
  await lift.getByTestId("ready-reason").first().click();
  await page.getByTestId("lift-dialog-confirm").click();
  await expect(page.getByText(/Sanction levée/)).toBeVisible();
  await expect(page.getByTestId("active-sanction")).toHaveCount(0);
});

test("keys: ? lists the shortcuts, a wrong id says so", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/users");
  await expect(page.getByTestId("account-search")).toBeVisible();
  await page.keyboard.press("?");
  await expect(page.getByTestId("shortcuts-dialog")).toContainText("nouvelle sanction");
  await page.keyboard.press("Escape");

  await page.goto("/moderation/users/00000000-0000-0000-0000-000000000000");
  await expect(page.getByTestId("account-not-found")).toContainText(
    "Aucun compte avec cet identifiant",
  );
});
