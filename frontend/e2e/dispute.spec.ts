/**
 * The dispute page (docs/design/dispute-desktop.dc.html, build map section 2), against the real
 * backend and the demo seed (step 19: public disputes in every state). Case numbers come from a
 * sequence, so each test finds its dispute through the public feed, never a hard-coded number.
 */
import type { APIRequestContext } from "@playwright/test";

import { API_ORIGIN, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

interface Card {
  case_number: string;
  status: string;
  public_state: string;
  respondent: { name: string; kind: string };
}

/** The public dispute of a store or company with this status (the seed's own facts). */
async function findCase(request: APIRequestContext, name: string, status: string): Promise<Card> {
  const res = await request.get(`${API_ORIGIN}/api/v1/public/disputes`, {
    params: { tab: "latest", limit: 50 },
  });
  expect(res.status()).toBe(200);
  const items = ((await res.json()) as { items: Card[] }).items;
  const card = items.find((c) => c.respondent.name.includes(name) && c.status === status);
  expect(card, `a public dispute of ${name} with status ${status} in the demo seed`).toBeTruthy();
  return card!;
}

/** A Tunisian number in visible text (8 digits, optional +216 and separators). */
const PHONE = /(?:\+?216[\s.-]?)?\b[2-9]\d[\s.-]?\d{3}[\s.-]?\d{3}\b/;

test("a guest reads a decided public dispute: masked, no composer, the store's other disputes", async ({
  page,
  request,
}) => {
  const card = await findCase(request, "Mode Sfax", "closed_by_moderation");
  await page.goto(`/disputes/${card.case_number}`);

  await expect(page.getByRole("heading", { level: 1, name: "Litige" })).toBeVisible();
  await expect(page.getByTestId("dispute-state")).toHaveText("Vérifié par un modérateur");
  const thread = page.getByTestId("dispute-thread");
  await expect(thread).toContainText("Vérifiée par un modérateur.");
  await expect(thread).toContainText(/PREUVES? · P1/);
  await expect(page.getByTestId("dispute-composer")).toHaveCount(0);

  const ending = page.getByTestId("dispute-ending");
  await expect(ending).toContainText("DÉCISION DU MODÉRATEUR");
  await expect(ending).toContainText("Raison écrite :");
  await expect(ending.getByRole("button", { name: "Faire appel" })).toHaveCount(0);

  await expect(page.getByTestId("dispute-outside")).toContainText("Déposer ma réclamation");
  await expect(page.getByText(`${card.case_number} · version publique, masquée`)).toBeVisible();
  // Facts only, and no phone number anywhere on a public page.
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(PHONE);
  expect(text.toLowerCase()).not.toMatch(/arnaqu|escroc|fraude|voleur/);
});

test("a proof opens in the viewer, P by P", async ({ page, request }) => {
  const card = await findCase(request, "Mode Sfax", "closed_by_moderation");
  await page.goto(`/disputes/${card.case_number}`);
  await page
    .getByRole("button", { name: /Ouvrir la preuve P1/ })
    .first()
    .click();
  const viewer = page.getByRole("dialog");
  await expect(viewer).toContainText("PREUVE · P1");
  await viewer.getByRole("button", { name: "Preuve suivante" }).click();
  await expect(viewer).toContainText("PREUVE · P2");
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
});

test("the store reads its own dispute: originals, the public view, the appeal", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const card = await findCase(request, "Mode Sfax", "closed_by_moderation");
  await signInAs(page, "mode_owner");
  await page.goto(`/disputes/${card.case_number}`);

  await expect(page.getByText("Réclamations sur votre boutique")).toBeVisible();
  await expect(page.getByText(`${card.case_number} · originaux`)).toBeVisible();
  const appeal = page.getByTestId("dispute-ending").getByRole("button", { name: "Faire appel" });
  await expect(appeal).toBeVisible();
  await appeal.click();
  await expect(page.getByRole("dialog", { name: "Faire appel" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).first().click();

  // The public view: masked, as everyone sees it.
  await page.getByRole("button", { name: "Vue publique" }).first().click();
  await expect(page.getByText(`${card.case_number} · version publique, masquée`)).toBeVisible();
});

test("an unknown case says the dispute is not public", async ({ page }) => {
  await page.goto("/disputes/TL-2000-0001");
  await expect(page.getByText("Ce litige n'est pas public")).toBeVisible();
});

/* ---- website holes 2026-10-16: the thread menu, sharing, the outside card, translating ---- */

test("a guest's thread menu: copy the link, how we verify, and a sign-in to report", async ({
  page,
  request,
}) => {
  const card = await findCase(request, "Mode Sfax", "closed_by_moderation");
  await page.goto(`/disputes/${card.case_number}`);
  await page.getByRole("button", { name: "Plus d'options" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Copier le lien" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Comment on vérifie" })).toHaveAttribute(
    "href",
    /#verif$/,
  );
  await menu.getByRole("menuitem", { name: "Signaler une info personnelle visible" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("a signed-in reader reports a visible personal detail: the ticket window names the dispute", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const card = await findCase(request, "Mode Sfax", "closed_by_moderation");
  await signInAs(page, "chic_owner"); // not a party of Mode Sfax's dispute
  await page.goto(`/disputes/${card.case_number}`);
  await page.getByRole("button", { name: "Plus d'options" }).click();
  await page.getByTestId("dispute-report-personal").click();
  const window = page.getByTestId("ticket-window");
  await expect(window).toBeVisible();
  // straight to "why": the dispute is already named, by its public link
  await expect(page.getByTestId("ticket-slip")).toContainText(`Litige ${card.case_number}`);
  await expect(window.getByTestId("ticket-reason").first()).toBeVisible();
  await expect(window.getByText("Un numéro de téléphone")).toBeVisible();
});

test("the share menu offers the community composer, the outside card the store's page", async ({
  page,
  request,
}) => {
  const card = await findCase(request, "Mode Sfax", "closed_by_moderation");
  await page.goto(`/disputes/${card.case_number}`);
  await page.getByRole("button", { name: "Partager le lien du litige" }).click();
  await expect(page.getByTestId("dispute-share-community")).toHaveAttribute(
    "href",
    new RegExp(`share_dispute(=|%3D)${card.case_number}`),
  );
  const store = page.getByTestId("dispute-outside-store");
  if ((await store.count()) > 0) await expect(store).toHaveAttribute("href", /\/stores\//);
});

test("Traduire shows a reading under the entry when the AI module is on", async ({
  page,
  request,
}) => {
  const card = await findCase(request, "Mode Sfax", "closed_by_moderation");
  await page.goto(`/disputes/${card.case_number}`);
  const translate = page.getByTestId("entry-translate").first();
  await expect(translate).toBeVisible();
  await translate.click();
  // a reading (or "nothing could be translated") under the original; a 404 (module off) takes
  // the button away instead
  const boxes = page.getByTestId("entry-translation");
  await expect
    .poll(
      async () =>
        (await boxes.count()) > 0 || (await page.getByTestId("entry-translate").count()) === 0,
    )
    .toBe(true);
  if ((await boxes.count()) > 0) {
    await expect(boxes.first()).not.toContainText("Traduction en cours", { timeout: 15_000 });
  } else {
    await expect(page.getByTestId("entry-translate")).toHaveCount(0);
  }
});
