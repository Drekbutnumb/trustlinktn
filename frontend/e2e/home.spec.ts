/**
 * The home (docs/design/home-desktop.dc.html, build map section 3), against the real backend and the
 * demo seed: the public disputes feed, the hub, the communities view, and what a signed-in reader
 * gets (what is due, the agenda). Words are the app's French messages.
 */
import type { Page } from "@playwright/test";

import { expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 640;

test("a guest reads the public disputes, grouped by day, masked", async ({ page }) => {
  await page.goto("/home");
  await expect(page.getByRole("heading", { level: 1, name: "Accueil" })).toBeVisible();
  const feed = page.getByTestId("disputes-feed");
  await expect(feed).toBeVisible();
  await expect(feed.getByTestId("feed-card").first()).toBeVisible();
  await expect(feed.getByText("AUJOURD'HUI")).toBeVisible();
  // Every card carries one of the three public states, never a label.
  const states = await feed.getByTestId("feed-card-state").allInnerTexts();
  expect(states.length).toBeGreaterThan(0);
  for (const s of states) expect(["Non vérifié", "Revue finale", "Vérifié"]).toContain(s.trim());
  const text = (await page.locator("main").innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|voleur/);
});

test("the platform chips and the tabs filter the feed", async ({ page }) => {
  await page.goto("/home");
  await expect(page.getByTestId("disputes-feed")).toBeVisible();
  await page.getByRole("button", { name: "Sociétés de livraison" }).click();
  await expect(page.getByTestId("feed-card").first()).toContainText("ColisExpress");
  await page.getByRole("tab", { name: "Résolus" }).click();
  await expect(page.getByRole("heading", { name: "Litiges publics · Résolus" })).toBeVisible();
});

test("'Voir plus' opens the thread in short; 'Ouvrir' opens the dispute page", async ({ page }) => {
  await page.goto("/home");
  const first = page.getByTestId("feed-card").first();
  await first.getByRole("button", { name: "Voir plus" }).click();
  await expect(first.getByTestId("thread-in-short")).toBeVisible();
  await first.getByRole("link", { name: /Ouvrir/ }).click();
  await expect(page).toHaveURL(/\/disputes\/TL-/);
});

test("the hub: a number never answers in place", async ({ page }) => {
  await page.goto("/home");
  await page.getByRole("button", { name: "un numéro" }).click();
  await page.getByRole("button", { name: "Vérifier", exact: true }).click();
  await expect(page.getByText(/Un numéro ne répond jamais ici/)).toBeVisible();
});

test("the communities view: posts for a guest, the composer asks to sign in", async ({ page }) => {
  await page.goto("/home");
  await page
    .getByRole("group", { name: "Que voir" })
    .filter({ visible: true })
    .getByRole("button", { name: "Communautés" })
    .click();
  await expect(page.getByTestId("community-feed")).toBeVisible();
  await expect(page.getByText("Se connecter pour poser une question")).toBeVisible();
});

test("a signed-in buyer gets the composer", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_amira");
  await page.goto("/home");
  if (!isPhone(page)) await expect(page.getByTestId("litiges-side")).toBeVisible();
  await page
    .getByRole("group", { name: "Que voir" })
    .filter({ visible: true })
    .getByRole("button", { name: "Communautés" })
    .click();
  await expect(page.getByTestId("composer")).toBeVisible();
});
