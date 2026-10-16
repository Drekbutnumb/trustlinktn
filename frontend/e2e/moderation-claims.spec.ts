/**
 * Moderation › Réclamations (src/features/mod-claims), against the real backend and the demo seed
 * ("Moderator scenes" of docs/demo-script.md), as the demo moderator: the four queues with their
 * badges, one case (the facts in one line, the files with what the automatic check read, story,
 * the reasoning brief, entries with evidence thumbnails, the AI checks as information), the link
 * that reopens the same case, each decision up to its confirmation (approve needs the target
 * confirmation, in the bar then in the window; request evidence / outcome / pull back need a
 * written reason),
 * and one real decision safe to repeat: an internal note. Nothing irreversible is sent: no
 * approval, no outcome, no request. Other agents use the same database: every test picks its case
 * from the list the page shows. Words are the app's French messages.
 */
import type { Page } from "@playwright/test";

import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(
    testInfo.project.name === "phone",
    "moderator pages: desktop first, phone version later",
  );
  requireBackend(backend);
});

/** The claims page on one queue, with its rows loaded (the first visit compiles the page). */
async function openQueue(page: Page, stage: string) {
  await page.goto(`/moderation/claims?part=${stage}`);
  await expect(page.getByTestId("mod-claims")).toHaveAttribute("data-stage", stage, {
    timeout: 30_000,
  });
  await expect(page.getByTestId("mod-claims-row").first()).toBeVisible();
}

/**
 * Opens the first row of the queue no other moderator holds (opening a new claim assigns it to
 * the one who opens it) and returns its id from the address.
 */
async function openFreeCase(page: Page, stage: string): Promise<string> {
  await openQueue(page, stage);
  const free = page
    .getByTestId("mod-claims-row")
    .filter({ hasNot: page.getByTestId("badge-assigned_other") });
  test.skip((await free.count()) === 0, `no free claim in the ${stage} queue of this seed`);
  await free.first().click();
  await expect(page).toHaveURL(/\/moderation\/claims\/[0-9a-f-]{36}/);
  const id = page.url().match(/\/moderation\/claims\/([0-9a-f-]{36})/)![1]!;
  await expect(page.getByTestId("mod-claim-case")).toHaveAttribute("data-claim-id", id);
  return id;
}

test("the queues show the seeded claims with their badges and counts", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await openQueue(page, "submitted");
  await expect(page.getByTestId("mod-tab-claims")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("mod-sub-submitted")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("mod-sub-submitted")).toContainText(/À revoir\s*\d+/);
  // badges are what the API says about a row (reused file, other claims on the target...)
  await expect(
    page.getByTestId("mod-claims-badges").locator('[data-testid^="badge-"]').first(),
  ).toBeVisible();
  const shown = await page.getByTestId("mod-claims-row").count();
  await expect(page.getByTestId("mod-claims-count")).toContainText(`${shown} sur`);
  // nothing open yet: the right side says how to start
  await expect(page.getByTestId("mod-claims-pick")).toContainText("Ouvrez une réclamation");

  // the other queues, kept in the address
  await page.getByTestId("mod-sub-final_review").click();
  await expect(page).toHaveURL(/part=final_review/);
  await expect(page.getByTestId("mod-claims")).toHaveAttribute("data-stage", "final_review");
  await expect(page.getByTestId("mod-sub-disputed")).toContainText("Litiges");
  await expect(page.getByTestId("mod-sub-evidence_requested")).toContainText("Preuve demandée");

  // the search filters the loaded queue
  const rows = page.getByTestId("mod-claims-row");
  if ((await rows.count()) > 0) {
    await page.getByTestId("mod-claims-search").fill("zzz-aucune-reclamation");
    await expect(page.getByTestId("mod-claims-empty")).toBeVisible();
    await page.getByTestId("mod-claims-search").fill("");
    await expect(rows.first()).toBeVisible();
  }
});

test("one case: story, brief, entries with thumbnails, AI checks as information, a link that reopens it", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  // fast-tracked claims carry the checks and a brief built from them
  const id = await openFreeCase(page, "final_review");
  const caseView = page.getByTestId("mod-claim-case");

  await expect(page.getByTestId("mod-claim-header")).toContainText("Revue finale");
  await expect(page.getByTestId("case-part-story")).toBeVisible();

  // the facts of the filing in one line, then every file with what the automatic check read in it
  await expect(page.getByTestId("mod-claim-meta")).toContainText("déposée");
  const strip = page.getByTestId("mod-claim-strip-file");
  await expect(strip.first()).toContainText("P1");
  await expect(strip.first()).toHaveAttribute(
    "data-check",
    /^(found|not_found|no_text|pending|unchecked|reply)$/,
  );
  await expect(page.getByTestId("mod-claim-strip")).not.toContainText(
    /coupable|arnaque|escroc|fraude/i,
  );

  // entries in order, each file with its thumbnail through the staff view
  await expect(page.getByTestId("mod-claim-entry").first()).toBeVisible();
  const tile = page.getByTestId("mod-claim-evidence").first();
  await expect(tile).toContainText("P1");
  await expect(tile.locator("img")).toBeVisible({ timeout: 15_000 });

  // the automatic checks: facts citing files, never a verdict
  const ai = page.getByTestId("mod-claim-ai");
  await expect(ai).toContainText("Elle ne décide pas ; vous décidez.");
  await expect(page.getByTestId("mod-claim-ai-check").first()).toBeVisible();
  await expect(ai).not.toContainText(/coupable|arnaque|escroc|fraude/i);

  // the reasoning brief: each side, each file, what is missing, every fact with its citations
  const brief = page.getByTestId("mod-claim-brief");
  await expect(brief).toContainText("Jamais une décision : vous décidez.");
  await expect(page.getByTestId("mod-claim-brief-claimant")).toContainText("Ce que dit l'auteur");
  await expect(page.getByTestId("mod-claim-brief-file").first()).toContainText("P1");
  await expect(brief.getByTestId("mod-claim-cite").first()).toHaveAttribute(
    "href",
    /^#(ev|entry)-/,
  );
  await expect(brief).not.toContainText(/coupable|arnaque|escroc|fraude/i);
  // the brief's parts are worded in French (the API's English stays out)
  await expect(brief).not.toContainText(/Facts given|Amounts read|The reported/);

  // the header's part links lead to the parts
  await page.getByRole("link", { name: "Synthèse des faits" }).click();
  await expect(page).toHaveURL(/#case-brief$/);

  // the address reopens the same case
  await page.goto(`/moderation/claims/${id}`);
  await expect(caseView).toHaveAttribute("data-claim-id", id, { timeout: 30_000 });
  await expect(page.getByTestId("mod-claims-row").first()).toBeVisible();
});

test("final review: confirm with an optional reason, pull back needs one", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await openFreeCase(page, "final_review");
  const dialog = page.getByTestId("mod-claim-dialog");
  const confirm = page.getByTestId("mod-claim-dialog-confirm");

  await page.getByTestId("decide-final_confirm").click();
  await expect(dialog).toHaveAttribute("data-kind", "final_confirm");
  await expect(dialog).toContainText("Confirmer la revue finale");
  await expect(dialog.getByTestId("mod-claim-reason")).toContainText("facultatif");
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toHaveCount(0);

  // the key opens the same window
  await page.keyboard.press("p");
  await expect(dialog).toHaveAttribute("data-kind", "pull_back");
  await expect(dialog.getByTestId("mod-claim-reason")).toContainText("obligatoire");
  await expect(confirm).toBeDisabled();
  await dialog.getByTestId("mod-claim-reason-input").fill("court");
  await expect(dialog.getByTestId("mod-claim-reason-input")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(dialog.getByTestId("mod-claim-reason")).toContainText("au moins 10");
  await expect(confirm).toBeDisabled();
  await dialog.locator('[data-testid^="ready-"]').first().click();
  await expect(dialog.getByTestId("mod-claim-reason-input")).not.toHaveValue("");
  await expect(confirm).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("a new claim: approve needs the target confirmation, evidence request and outcome need a reason", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await openFreeCase(page, "submitted");
  const dialog = page.getByTestId("mod-claim-dialog");
  const confirm = page.getByTestId("mod-claim-dialog-confirm");

  // approve: the moderator first confirms the reported target appears in the evidence (the box
  // right before "Approuver", pre-ticked when the automatic check read it); the key leads to it
  const inline = page.getByTestId("mod-claim-target-inline").locator("input");
  const approve = page.getByTestId("decide-approve");
  await inline.uncheck();
  await expect(approve).toBeDisabled();
  await page.locator("#case-title").click();
  await page.keyboard.press("a");
  await expect(inline).toBeFocused();
  await expect(dialog).toHaveCount(0);
  await inline.check();
  await expect(approve).toBeEnabled();

  // the window asks again (the same confirmation: unticking it closes the way)
  await approve.click();
  await expect(dialog).toHaveAttribute("data-kind", "approve");
  await expect(dialog).toContainText("Approuver la réclamation");
  const target = dialog.getByTestId("mod-claim-target-confirm").locator("input");
  await target.uncheck();
  await expect(confirm).toBeDisabled();
  await target.check();
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toHaveCount(0);

  // request evidence: a written note to the claimant, from a ready reason
  await page.getByTestId("decide-request_evidence").click();
  await expect(dialog).toHaveAttribute("data-kind", "request_evidence");
  await expect(confirm).toBeDisabled();
  await dialog.getByTestId("ready-target").click();
  await expect(dialog.getByTestId("ready-target")).toHaveAttribute("aria-pressed", "true");
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Annuler" }).click();

  // an outcome: the choice, then a written reason (a missing reason keeps it closed)
  await page.getByTestId("decide-outcome").click();
  await expect(dialog).toHaveAttribute("data-kind", "outcome");
  await expect(dialog).toContainText("Enregistrer une issue");
  const allowed = dialog.locator('[data-testid^="outcome-"]:has(input:not([disabled]))');
  await allowed.first().click();
  await expect(confirm).toBeDisabled();
  const reason = dialog.getByTestId("mod-claim-reason-input");
  await reason.fill("court");
  await expect(reason).toHaveAttribute("aria-invalid", "true");
  await expect(confirm).toBeDisabled();
  await reason.press("Control+Enter");
  await expect(dialog).toBeVisible();
  await reason.fill("Les deux parties ont montré des preuves qui se contredisent.");
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toHaveCount(0);
});

test("an internal note is added to the case and stays private", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await openFreeCase(page, "disputed");
  const text = `Note e2e ${Date.now()} : les deux captures montrent la même date.`;
  const input = page.getByTestId("mod-claim-note-input");
  // the key puts the cursor in the note
  await page.keyboard.press("n");
  await expect(input).toBeFocused();
  await expect(page.getByTestId("mod-claim-note-add")).toBeDisabled();
  await input.fill(text);
  await page.getByTestId("mod-claim-note-add").click();
  await expect(page.getByTestId("mod-claim-notes")).toContainText(text);
  await expect(page.getByTestId("mod-claim-notes")).toContainText(
    "Privées : jamais montrées aux parties.",
  );
  await expect(input).toHaveValue("");
});
