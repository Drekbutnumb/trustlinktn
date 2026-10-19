import type { Page } from "@playwright/test";

import { demo, expect, expectNoLabels, requireBackend, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(
    testInfo.project.name === "phone",
    "moderator pages: desktop first, phone version later",
  );
  requireBackend(backend);
});

function idOf(page: Page): string {
  const id = new URL(page.url()).searchParams.get("id");
  expect(id, `an id in ${page.url()}`).toBeTruthy();
  return id!;
}

test("overview: the briefing from the queues, the tiles, the parts in the address", async ({
  page,
}) => {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/ai");
  await expect(page.getByTestId("mod-tab-ai")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("ai-part-overview")).toBeVisible();
  await expect(page.getByTestId("ai-briefing")).toContainText("réclamation");
  await expect(page.getByTestId("ai-providers")).toContainText("gemini");
  await expect(page.getByTestId("ai-model-card")).toHaveCount(3);
  await expect(page.getByTestId("ai-model-card").first()).toContainText("Type de réclamation");
  await expectNoLabels(page);

  await page.getByTestId("mod-sub-router").click();
  await expect(page).toHaveURL(/\?part=router/);
  await expect(page.getByTestId("ai-router-task").first()).toBeVisible();
  await expect(page.getByTestId("ai-router-tasks")).toContainText("Rappel « des faits");
  await page.getByRole("button", { name: "30 jours" }).click();
  await expect(page).toHaveURL(/days=30/);
  await expect(page.getByTestId("ai-router-settings")).toContainText("Revérification");
});

test("answers: a seeded claim type opens, its link reopens it, the target filter", async ({
  page,
}) => {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/ai?part=predictions&task=claim_type");
  const rows = page.getByTestId("ai-prediction-row");
  const onClaim = rows.filter({ hasText: /Réclamation\s*[0-9a-f]{8}/ });
  await expect(onClaim.first()).toBeVisible();
  await onClaim.first().click();
  await expect(page).toHaveURL(/[?&]id=/);
  const id = idOf(page);
  const answer = page.getByTestId("ai-prediction");
  await expect(answer).toContainText("Ce que l'IA propose");
  await expect(answer).toContainText("L'IA informe et cite ses preuves ; elle ne décide pas.");
  await expect(page.getByTestId("ai-prediction-id")).toContainText(id.replace(/-/g, "").slice(-8));
  await expect(page.getByTestId("ai-answer")).not.toContainText("Pas de classe");

  const link = page.url();
  await page.goto("/moderation/ai");
  await page.goto(link);
  await expect(page.getByTestId("ai-prediction-id")).toContainText(id.replace(/-/g, "").slice(-8));

  await page.getByTestId("ai-target-related").click();
  await expect(page).toHaveURL(/target_type=claim/);
  await expect(page).toHaveURL(/target_id=/);
  await expect(rows.first()).toBeVisible();

  await page.goto("/moderation/ai?part=predictions&task=claim_brief");
  await expect(rows.first()).toBeVisible();
  await expect(rows.first()).toContainText(/écart|Aucun écart/);
  await rows.first().click();
  await expect(page.getByTestId("ai-answer-summary")).toContainText("question");
  await expect(page.getByTestId("ai-output-rest")).toContainText("Ce qui manque");
});

test("models: versions, the admin-only actions as one line, a try in the playground", async ({
  page,
}) => {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/ai?part=models");
  await expect(page.getByTestId("ai-model-row")).toHaveCount(3);
  await page.getByTestId("ai-model-row").filter({ hasText: "Type de réclamation" }).click();
  await expect(page).toHaveURL(/id=claim_type/);
  const model = page.getByTestId("ai-model");
  await expect(model).toContainText("Type de réclamation");
  await expect(page.getByTestId("ai-version").first()).toContainText("claim_type@v");
  await expect(page.getByTestId("ai-model-labels")).toContainText(
    "Colis perdu par la société de livraison",
  );
  await expect(page.getByTestId("ai-model-labels")).not.toContainText("Parcel lost");
  await expect(page.getByTestId("ai-admin-only")).toContainText("réservé aux administrateurs");
  await expect(page.getByTestId("ai-retrain")).toBeDisabled();

  await page.getByTestId("ai-model-tab-try").click();
  await expect(page).toHaveURL(/tab=try/);
  await page.getByTestId("ai-try-input").fill("Commandit taille M, jatni XL w couleur okhra");
  await page.getByTestId("ai-try-run").click();
  await expect(page.getByTestId("ai-try-result")).toContainText(
    "Mauvaise taille, couleur ou modèle",
  );
  await expect(page.getByTestId("ai-try-result")).toContainText("%");

  const link = page.url();
  await page.goto("/moderation/ai");
  await page.goto(link);
  await expect(page.getByTestId("ai-try-input")).toBeVisible();
  await expect(page.getByTestId("ai-model")).toContainText("Type de réclamation");
});

test("watcher: an alert opens, a resolution needs a written note, its link reopens it", async ({
  page,
}) => {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/ai?part=watcher");
  const rows = page.getByTestId("ai-alert-row");
  await expect(rows.first()).toBeVisible();
  await rows.first().click();
  await expect(page).toHaveURL(/[?&]id=/);
  const id = idOf(page);
  const alert = page.getByTestId("ai-alert");
  await expect(alert).toContainText("jamais un jugement sur quelqu'un");
  await expect(page.getByTestId("ai-alert-id")).toContainText(id.replace(/-/g, "").slice(-8));

  await page.getByTestId("ai-alert-resolve").click();
  const dialog = page.getByTestId("ai-resolve-dialog");
  await expect(dialog).toBeVisible();
  const confirm = page.getByTestId("ai-resolve-dialog-confirm");
  await expect(confirm).toBeDisabled();
  await expect(dialog).toContainText("Au moins 5 caractères.");
  await page.getByTestId("ai-resolve-note").fill("ok");
  await expect(confirm).toBeDisabled();
  await dialog.locator("[data-testid^='ai-reason-']").first().click();
  await expect(page.getByTestId("ai-resolve-note")).not.toHaveValue("");
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("ai-alert-resolve")).toBeVisible();

  const link = page.url();
  await page.goto("/moderation/ai");
  await page.goto(link);
  await expect(page.getByTestId("ai-alert-id")).toContainText(id.replace(/-/g, "").slice(-8));
});

test("glossary: a word added, then kept as a suggestion (repeatable)", async ({ page }) => {
  const word = "e2ekelmatest";
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/ai?part=glossary");
  await expect(page.getByTestId("ai-term-row").first()).toBeVisible();
  await page.getByTestId("ai-glossary-search").fill(word);
  await expect(page).toHaveURL(new RegExp(`q=${word}`));

  await page.getByTestId("ai-term-new").click();
  const form = page.getByTestId("ai-term-form");
  await expect(form).toContainText("Ajouter un mot");
  await expect(page.getByTestId("ai-term-save")).toBeDisabled();
  await page.getByTestId("ai-term-word").fill(word);
  await page.getByTestId("ai-term-normalized").fill("essai");
  await page.getByTestId("ai-term-save").click();
  await expect(page).toHaveURL(new RegExp(`id=${word}`));
  await expect(page.getByTestId("ai-term-row").filter({ hasText: word })).toBeVisible();

  await page.getByTestId("ai-term-deactivate").click();
  await expect(form).toContainText("Suggestion, pas appliquée");

  const link = page.url();
  await page.goto("/moderation/ai");
  await page.goto(link);
  await expect(page.getByTestId("ai-term-form")).toContainText(word);
});

test("a member who is not staff sees the refusal, not the AI page", async ({ page }) => {
  await signInAs(page, demo.personas.buyer);
  await page.goto("/moderation/ai");
  await expect(page.getByTestId("moderation-denied")).toBeVisible();
  await expect(page.getByTestId("ai-part-overview")).toHaveCount(0);
});
