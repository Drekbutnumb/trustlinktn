/**
 * Moderation › Comptes (src/features/mod-users), against the real backend and the demo seed, as
 * the demo moderator: the toolbar's lookup (an id opens an account; by number it is admin-only),
 * one account (facts, stores, parts kept in ?part=, a link reopens the same view), the lists
 * (recent accounts, sanction appeals waiting), a sanction given and lifted with ready reasons
 * (a missing or too short reason keeps Confirm off), the keys. Words are the app's French messages.
 * Re-runnable: the sanction is given to buyer_mehdi (no other spec uses him) and lifted again; a
 * sanction left by an interrupted run is lifted first.
 */
import type { APIRequestContext, Page } from "@playwright/test";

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

test.beforeEach(({ backend }, testInfo) => {
  test.skip(
    testInfo.project.name === "phone",
    "moderator pages: desktop first, phone version later",
  );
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

/** Lifts every sanction this moderator can lift on the open account (sanctions part). */
async function liftAll(page: Page): Promise<void> {
  const lifts = page.getByTestId("part-sanctions").getByTestId("sanction-lift");
  for (let n = await lifts.count(); n > 0; n = await lifts.count()) {
    await lifts.first().click();
    const dialog = page.getByTestId("lift-dialog");
    await dialog.getByTestId("ready-reason").first().click();
    await page.getByTestId("lift-dialog-confirm").click();
    await expect(dialog).toHaveCount(0);
    await expect(lifts).toHaveCount(n - 1);
  }
}

test("the toolbar's lookup: an id opens the account, a number is for admins", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/users");
  await expect(page.getByTestId("mod-tab-users")).toHaveAttribute("aria-current", "page");
  // one lookup only: the toolbar's; the page itself is the list
  await expect(page.getByTestId("mod-users")).toBeVisible();
  await expect(page.getByTestId("account-list")).toBeVisible();
  const lookup = page.getByTestId("mod-search-input");
  const status = page.getByTestId("mod-search-status");
  await lookup.fill("pas-un-identifiant");
  await lookup.press("Enter");
  await expect(status).toContainText("Ni un numéro ni un identifiant de compte");
  // the moderator has no phone search: one line instead of a broken form
  await lookup.fill("+216 20 123 456");
  await lookup.press("Enter");
  await expect(status).toContainText("réservé aux administrateurs");

  const id = await accountId(request, demo.personas.verifiedStoreOwner);
  await lookup.fill(id);
  await lookup.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/moderation/users/${id}$`));
  await expect(page.getByTestId("account-name")).toHaveText("chic.shop");
});

test("one account: facts, stores, parts in the address, recent list", async ({ page, request }) => {
  await requireDevTools(request);
  const id = await accountId(request, demo.personas.verifiedStoreOwner);
  await signInAs(page, demo.personas.moderator);
  await page.goto(`/moderation/users/${id}`);
  const header = page.getByTestId("account-header");
  await expect(header.getByTestId("account-role")).toHaveText("Membre");
  await expect(header.getByTestId("account-status")).toHaveText("Actif");
  // the phone is masked for a moderator
  await expect(page.getByTestId("account-phone")).toContainText("•");
  await expect(page.getByTestId("account-facts")).toContainText("Réclamations déposées");
  await expect(page.getByTestId("account-stores")).toContainText("chic.store.demo");

  await page.getByTestId("mod-sub-sanctions").click();
  await expect(page).toHaveURL(/\?part=sanctions/);
  await expect(page.getByTestId("part-sanctions")).toContainText("Historique des sanctions");
  // the address reopens the same account on the same part
  await page.reload();
  await expect(page.getByTestId("account-name")).toHaveText("chic.shop");
  await expect(page.getByTestId("part-sanctions")).toBeVisible();

  await page.getByTestId("mod-sub-access").click();
  await expect(page.getByTestId("access-role")).toContainText("Réservé aux administrateurs");
  await expect(page.getByTestId("access-freePhone")).toContainText(
    "Seulement pour un compte supprimé.",
  );
  // admin-only parts and buttons are not offered to a moderator
  await expect(page.getByTestId("mod-sub-history")).toHaveCount(0);
  await expect(page.getByTestId("bar-role")).toHaveCount(0);
  await expect(page.getByTestId("account-actions")).toContainText("Réservé aux administrateurs");

  // the recent list (this browser) holds the account, and its row opens it again
  await page.goto("/moderation/users");
  const list = page.getByTestId("account-list");
  await expect(list).toContainText("chic.shop");
  await list.getByTestId("account-row").filter({ hasText: "chic.shop" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/moderation/users/${id}`));
  await expect(page.getByTestId("account-name")).toHaveText("chic.shop");
  await expectNoLabels(page);
});

test("the appeals list leads to the account and its appealed sanction", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/users");
  const list = page.getByTestId("account-list");
  await list.getByTestId("list-filter-appeals").click();
  await expect(list.getByTestId("list-filter-appeals")).toHaveAttribute("aria-pressed", "true");
  const rows = list.getByTestId("account-row");
  // the seed has one sanction appeal waiting; another spec may decide it meanwhile
  await expect(
    rows.first().or(list.getByText("Aucun recours de sanction en attente.")),
  ).toBeVisible();
  if ((await rows.count()) === 0) return;
  await expect(rows.first()).toContainText("Recours");
  await rows.first().click();
  await expect(page).toHaveURL(/\/moderation\/users\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("account")).toBeVisible();
  const appealed = page.url();
  await page.getByTestId("mod-sub-sanctions").click();
  await expect(page.getByTestId("sanction-row").first()).toBeVisible();
  const appeal = page.getByTestId("sanction-appeal");
  if ((await appeal.count()) > 0) {
    await expect(appeal.first()).toHaveAttribute("href", /\/moderation\/appeals\//);
  }
  // the opened row is marked as the current one
  await expect(list.locator('[aria-current="page"]')).toHaveCount(1);
  expect(page.url()).toContain(appealed);
});

test("a moderator gives a filing suspension, then lifts it", async ({ page, request }) => {
  await requireDevTools(request);
  const id = await accountId(request, "buyer_mehdi");
  await signInAs(page, demo.personas.moderator);
  await page.goto(`/moderation/users/${id}?part=sanctions`);
  await expect(page.getByTestId("account")).toBeVisible();
  await expect(page.getByTestId("part-sanctions")).toBeVisible();
  await liftAll(page);
  await expect(page.getByTestId("active-sanction")).toHaveCount(0);

  await page.getByTestId("bar-sanction").click();
  const dialog = page.getByTestId("sanction-dialog");
  await expect(dialog).toBeVisible();
  // the admin-only kind is not offered to a moderator
  await expect(dialog.getByTestId("kind-account_suspended")).toHaveCount(0);
  await dialog.getByTestId("kind-filing_suspended").click();
  const confirm = page.getByTestId("sanction-dialog-confirm");
  // no written reason: Confirm stays off; a too short one says how long it must be
  await expect(confirm).toBeDisabled();
  await dialog.getByTestId("reason-text").fill("abc");
  await expect(dialog).toContainText("5 caractères au moins");
  await expect(confirm).toBeDisabled();
  await dialog.getByTestId("ready-reason").first().click();
  await expect(dialog.getByTestId("reason-text")).not.toHaveValue("");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByText(/Sanction donnée/)).toBeVisible();
  await expect(page.getByTestId("active-sanction")).toContainText("Dépôt de réclamations suspendu");
  await expect(page.getByTestId("sanction-row").first()).toHaveAttribute("data-state", "active");

  await page.getByTestId("sanction-lift").first().click();
  const lift = page.getByTestId("lift-dialog");
  await expect(lift).toBeVisible();
  await expect(page.getByTestId("lift-dialog-confirm")).toBeDisabled();
  await lift.getByTestId("ready-reason").first().click();
  await page.getByTestId("lift-dialog-confirm").click();
  await expect(page.getByText(/Sanction levée/)).toBeVisible();
  await expect(page.getByTestId("active-sanction")).toHaveCount(0);
  await expectNoLabels(page);
});

test("keys: ? lists the shortcuts and where accounts come from, a wrong id says so", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/users");
  await expect(page.getByTestId("mod-users")).toBeVisible();
  await page.keyboard.press("?");
  const help = page.getByTestId("shortcuts-dialog");
  await expect(help).toContainText("nouvelle sanction");
  await expect(help).toContainText("D'où viennent les comptes");
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);

  await page.goto("/moderation/users/00000000-0000-0000-0000-000000000000");
  await expect(page.getByTestId("account-not-found")).toContainText(
    "Aucun compte avec cet identifiant",
  );
});
