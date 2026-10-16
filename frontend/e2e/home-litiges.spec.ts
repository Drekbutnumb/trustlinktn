/**
 * The home's Litiges view, the holes of 2026-10-16 (docs/design/home-desktop.dc.html), against the
 * real backend and the demo seed: J / K / O on the feed, the small scan box that follows it, the
 * card menu ("Dans une communauté", "Signaler", the follow as the home knows it), the guided tour,
 * and the agenda's lines. Words are the app's French messages.
 */
import type { Page } from "@playwright/test";

import { expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

const isWide = (page: Page) => (page.viewportSize()?.width ?? 1440) > 900;

test("J / K walk the disputes, O opens the one in the viewfinder, Esc lets go", async ({
  page,
}) => {
  test.skip(!isWide(page), "keyboard walk: a desktop with a keyboard");
  await page.goto("/home");
  const feed = page.getByTestId("disputes-feed");
  await expect(feed.getByTestId("feed-card").first()).toBeVisible();

  await page.keyboard.press("j");
  const first = feed.getByTestId("feed-card").first();
  await expect(first).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("j");
  await expect(first).not.toHaveAttribute("aria-current", "true");
  await expect(feed.getByTestId("feed-card").nth(1)).toHaveAttribute("aria-current", "true");

  await page.keyboard.press("o");
  await expect(feed.getByTestId("feed-card").nth(1).getByTestId("thread-in-short")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(feed.locator('[aria-current="true"]')).toHaveCount(0);
});

test("the small scan box follows the feed and takes you back to the big one", async ({ page }) => {
  test.skip(!isWide(page), "the small box is drawn for the desktop");
  await page.goto("/home");
  await expect(page.getByTestId("disputes-feed")).toBeVisible();
  await expect(page.getByTestId("mini-scan")).toHaveCount(0);
  await page.getByTestId("feed-card").nth(2).scrollIntoViewIfNeeded();
  const mini = page.getByTestId("mini-scan");
  await expect(mini).toBeVisible();
  await mini.getByRole("button", { name: /Vérifier une boutique/ }).click();
  await expect(page.locator('[data-tour="hub"] input')).toBeFocused();
  await expect(page.getByTestId("mini-scan")).toHaveCount(0);
});

test("a signed-in reader's card menu: community, report, follow", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_amira");
  await page.goto("/home");
  const card = page.getByTestId("feed-card").first();
  await expect(card).toBeVisible();

  await card.getByRole("button", { name: "Plus d'options" }).click();
  const share = card.getByRole("menuitem", { name: /Dans une communauté/ });
  await expect(share).toHaveAttribute("href", /\/home\?feed=community&share_dispute=TL-/);
  await expect(
    card.getByRole("menuitem", { name: /Suivre la boutique|Ne plus suivre/ }),
  ).toBeVisible();

  await card.getByRole("menuitem", { name: "Signaler" }).click();
  const ticket = page.getByRole("dialog");
  await expect(ticket).toBeVisible();
  await expect(ticket).toContainText(/Le litige TL-/);
  await page.keyboard.press("Escape");

  // "Dans une communauté" opens the communities view
  await card.getByRole("button", { name: "Plus d'options" }).click();
  await card.getByRole("menuitem", { name: /Dans une communauté/ }).click();
  await expect(page).toHaveURL(/feed=community&share_dispute=TL-/);
  await expect(page.getByTestId("community-feed")).toBeVisible();
});

test("the claim menu offers the newest draft when there is one", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_amira");
  await page.goto("/home");
  await page.getByRole("button", { name: "Réclamation" }).click();
  const menu = page.getByRole("menu", { name: "Déposer une réclamation" });
  await expect(menu.getByRole("menuitem", { name: "Une boutique" })).toBeVisible();
  const draft = menu.getByTestId("claim-draft");
  if (await draft.count()) {
    await expect(draft).toHaveText(/Reprendre le brouillon/);
    await expect(draft).toHaveAttribute("href", /\/disputes\/new\?draft=/);
  }
});

test("the guided tour walks the page and ends on 'Compris'", async ({ page, request }) => {
  await requireDevTools(request);
  test.skip(!isWide(page), "the tour's parts are the desktop's");
  await signInAs(page, "buyer_amira");
  await page.goto("/home?tour=home");
  const tour = page.getByTestId("home-tour");
  await expect(tour).toBeVisible();
  await expect(tour).toContainText("Vérifier avant de payer");
  for (let i = 0; i < 8; i += 1) {
    const next = tour.getByTestId("home-tour-next");
    if ((await next.innerText()).trim() === "Compris") {
      await next.click();
      break;
    }
    await next.click();
  }
  await expect(page.getByTestId("home-tour")).toHaveCount(0);
  // seen: the welcome card does not come back
  await page.reload();
  await expect(page.getByTestId("first-visit")).toHaveCount(0);
});

test("the agenda's lines open where they are done", async ({ page, request }) => {
  await requireDevTools(request);
  test.skip((page.viewportSize()?.width ?? 1440) <= 1180, "the right column is the desktop's");
  await signInAs(page, "chic_owner");
  await page.goto("/home");
  const agenda = page.locator('section[aria-labelledby="side-agenda"]');
  await expect(agenda).toBeVisible();
  const items = agenda.getByTestId("agenda-item");
  const n = await items.count();
  for (let i = 0; i < n; i += 1) {
    const href = (await items.nth(i).getAttribute("href")) ?? "";
    expect(href).toMatch(/\/(disputes|orders|dashboard)\//);
  }
});
