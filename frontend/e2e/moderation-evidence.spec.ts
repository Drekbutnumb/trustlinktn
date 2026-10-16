/**
 * Modération › Preuves à masquer (src/features/mod-evidence), against the real backend and the
 * demo seed, as the demo moderator: the queue of files the other party can't see yet (filters,
 * search), one file opened beside it and its link that opens it again at the same part, the
 * masking tool (the proposed zones with their labels, the reporter's own zones, publishing blocked
 * while something waits), a zone drawn by the moderator (a name) masked then left visible, and the
 * publish confirmation. Other agents use the same database: every test picks its file from the
 * list the page shows, and nothing irreversible is sent (the seeded proposals stay undecided, the
 * reporter's zones are neither adopted nor dismissed, nothing is published; the zone a test draws
 * ends "left visible", which changes nothing in the published copy). Words are the app's French
 * messages.
 */
import type { Locator, Page } from "@playwright/test";

import {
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

/** What a zone hides (boxKinds) and who proposed it (sources), as the rows spell them. */
const BOX_WORDS = /Visage|Numéro|Nom|Adresse|RIB|Plaque|Autre|E-mail|Identifiant @/;
const SOURCE_WORDS = /détecteur de visages|texte lu|IA|modérateur/;

/** Opens the queue and waits for its rows (the dev server compiles the page on first visit). */
async function openQueue(page: Page): Promise<Locator> {
  await page.goto("/moderation/evidence");
  const rows = page.getByTestId("evidence-row");
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  return rows;
}

/** Opens a row by click and waits for its file; returns the file's id. */
async function openRow(page: Page, row: Locator): Promise<string> {
  const id = (await row.getAttribute("data-id"))!;
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/moderation/evidence/${id}`));
  await expect(page.getByTestId("evidence-case")).toHaveAttribute("data-id", id);
  return id;
}

test("the queue shows the seeded files with filters and a search", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  const rows = await openQueue(page);
  await expect(page.getByTestId("mod-tab-evidence")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("evidence-queue")).toContainText("File");
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  await expect(page.getByTestId("queue-total")).toHaveText(String(count));
  await expect(page.getByTestId("queue-filter-all")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("queue-filter-all")).toContainText(String(count));

  // on a wide screen the oldest file opens beside the queue, without changing the address
  const first = (await rows.first().getAttribute("data-id"))!;
  await expect(page.getByTestId("evidence-case")).toHaveAttribute("data-id", first);
  await expect(page).toHaveURL(/\/moderation\/evidence$/);
  await expect(page.getByTestId("evidence-head")).toContainText("Réclamation");
  // where it stands: a processing chip, a publication chip; the bar says what publishing waits for
  await expect(page.getByTestId("evidence-state")).toBeVisible();
  await expect(page.getByTestId("evidence-publication")).toContainText("publiée");
  await expect(page.getByTestId("evidence-bar")).toBeVisible();
  await expect(page.getByTestId("evidence-publish-state")).toHaveAttribute(
    "data-state",
    /^(published|blocked|ready)$/,
  );

  // a search in the loaded list (the first block of an id finds that file)
  await page.getByTestId("queue-search").fill(first.slice(0, 8));
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-id", first);
  await page.getByTestId("queue-search").fill("zzzz-nothing");
  await expect(page.getByTestId("evidence-queue")).toContainText(
    "Aucun fichier ne correspond à ce filtre.",
  );
  await page.getByTestId("queue-search").fill("");
  await expect(rows).toHaveCount(count);

  // a filter shows its count and keeps only its files
  await page.getByTestId("queue-filter-images").click();
  await expect(page.getByTestId("queue-filter-images")).toHaveAttribute("aria-pressed", "true");
  const images = Number(
    (await page.getByTestId("queue-filter-images").innerText()).match(/\d+/)?.[0] ?? -1,
  );
  await expect(rows).toHaveCount(images);
  await expectNoLabels(page);
});

test("a file opens from the queue and its link opens it again at the same part", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  const rows = await openQueue(page);
  const id = await openRow(page, rows.nth((await rows.count()) > 1 ? 1 : 0));
  await expect(
    page.getByTestId("evidence-row").and(page.locator(`[data-id="${id}"]`)),
  ).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("evidence-claim-link")).toHaveAttribute(
    "href",
    /\/moderation\/claims\/[0-9a-f-]{36}/,
  );

  // the parts of the file: in the address, and the digits pick them too
  await page.getByTestId("mod-sub-reading").click();
  await expect(page).toHaveURL(/\?part=reading/);
  await expect(page.getByTestId("evidence-part-reading")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("evidence-case")).toHaveAttribute("data-id", id, {
    timeout: 30_000,
  });
  await expect(page.getByTestId("evidence-part-reading")).toBeVisible();
  await page.keyboard.press("1");
  await expect(page.getByTestId("evidence-part-mask")).toBeVisible();
  await expect(page).toHaveURL(/\?part=mask/);

  // the link alone opens the same file
  await page.goto(`/moderation/evidence/${id}`);
  await expect(page.getByTestId("evidence-case")).toHaveAttribute("data-id", id, {
    timeout: 30_000,
  });
  await expect(page.getByTestId("mask-tool")).toBeVisible();

  // the keys: ? lists them
  await page.keyboard.press("?");
  const keys = page.getByRole("dialog", { name: "Raccourcis clavier" });
  await expect(keys).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(keys).toBeHidden();

  // a file that isn't (or no longer is) in review says so, with a way back
  await page.goto("/moderation/evidence/00000000-0000-4000-8000-000000000000");
  await expect(page.getByTestId("evidence-case-error")).toContainText(
    "Ce fichier n'existe pas ou n'est plus à revoir.",
    { timeout: 30_000 },
  );
});

test("the proposed zones carry their labels; publishing waits until they are decided", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  const rows = await openQueue(page);
  const toDecide = page.getByTestId("queue-filter-toDecide");
  test.skip(
    (await toDecide.count()) === 0,
    "no file with proposed zones left in the queue (the seed has one; another run decided it)",
  );
  await toDecide.click();
  await expect(toDecide).toHaveAttribute("aria-pressed", "true");
  await openRow(page, rows.first());
  await expect(page.getByTestId("mask-image")).toBeVisible();

  // each zone: what it hides, who proposed it, its state; drawn on the image with the same words
  const boxRows = page.getByTestId("box-row");
  const waiting = page.locator('[data-testid="box-row"][data-status="suggested"]');
  const reporter = page.getByTestId("reporter-masks");
  const hasMasks = (await reporter.count()) > 0;
  expect((await waiting.count()) + (hasMasks ? 1 : 0)).toBeGreaterThan(0);
  const n = await boxRows.count();
  for (let i = 0; i < n; i++) {
    await expect(boxRows.nth(i)).toContainText(BOX_WORDS);
    await expect(boxRows.nth(i)).toContainText(SOURCE_WORDS);
    // a person's name is proposed from the parties' names (AI) or drawn by a moderator
    if (/\bNom\b/.test(await boxRows.nth(i).innerText()))
      await expect(boxRows.nth(i)).toContainText(/IA|modérateur/);
  }
  await expect(page.getByTestId("mask-box")).toHaveCount(n);
  if ((await waiting.count()) > 0) {
    await expect(waiting.first()).toContainText("à décider");
    await expect(page.getByTestId("blocker-boxes")).toContainText("à décider");
    // the zone is chosen on the image too (no decision is sent)
    await waiting.first().locator("button[aria-pressed]").click();
    await expect(waiting.first().locator("button[aria-pressed]")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }

  // the reporter's own zones: a proposal, adopted or dismissed after a confirmation
  if (hasMasks && (await page.getByTestId("masks-adopt").count()) > 0) {
    await expect(page.getByTestId("blocker-masks")).toBeVisible();
    await page.getByTestId("masks-adopt").click();
    const dialog = page.getByTestId("masks-dialog");
    await expect(dialog).toContainText("Adopter les zones de l'expéditeur ?");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await page.getByTestId("masks-dismiss").click();
    await expect(dialog).toContainText("Écarter les zones de l'expéditeur ?");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("masks-adopt")).toBeVisible();
  }

  // nothing is published while a decision waits: the button says why
  await expect(page.getByTestId("evidence-publish")).toBeDisabled();
  await expect(page.getByTestId("evidence-publish")).toHaveAttribute(
    "title",
    "Décidez d'abord ce qui attend.",
  );
  await expect(page.getByTestId("publish-ready")).toHaveCount(0);
});

test("a name drawn by the moderator is masked, then left visible; publishing asks first", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  const rows = await openQueue(page);
  await page.getByTestId("queue-filter-images").click();
  // the newest seeded picture (from the end of the list): a file the other tests don't decide on.
  // A file another spec just uploaded is "En traitement", or, once a worker processed it, a tiny
  // test picture nothing can be drawn on: go back until a real picture opens.
  const ready = rows.filter({ hasNotText: "En traitement" });
  for (let i = (await ready.count()) - 1; i >= 0; i -= 1) {
    await openRow(page, ready.nth(i));
    await expect(page.getByTestId("mask-image")).toBeVisible();
    const width = await page
      .getByTestId("mask-image")
      .evaluate((img) => (img as HTMLImageElement).naturalWidth);
    if (width >= 200) break;
  }
  const area = page.getByTestId("mask-area");
  await expect(page.getByTestId("mask-image")).toBeVisible();

  // draw a zone (draw mode: the other zones let the drag through)
  await page.getByTestId("mask-draw").click();
  await expect(page.getByTestId("mask-draw")).toHaveAttribute("aria-pressed", "true");
  await area.scrollIntoViewIfNeeded();
  const box = (await area.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.08, box.y + box.height * 0.03);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.05, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.42, box.y + box.height * 0.09, { steps: 4 });
  await page.mouse.up();
  const strip = page.getByTestId("draft-strip");
  await expect(strip).toContainText("Nouvelle zone :");
  await expect(page.getByTestId("mask-draft")).toBeVisible();
  await page.getByTestId("draft-kind-name").click();
  await expect(page.getByTestId("draft-kind-name")).toHaveAttribute("aria-pressed", "true");
  const before = await page.getByTestId("box-row").count();
  await page.getByTestId("draft-add").click();
  await expect(page.getByText("Zone ajoutée et masquée : Nom")).toBeVisible();
  await expect(strip).toBeHidden();
  await expect(page.getByTestId("box-row")).toHaveCount(before + 1);

  // the new zone is the chosen one: a name, drawn by a moderator, masked at once
  const drawn = page
    .getByTestId("box-row")
    .filter({ has: page.locator('button[aria-pressed="true"]') });
  await expect(drawn).toHaveCount(1);
  await expect(drawn).toContainText("Nom");
  await expect(drawn).toContainText("modérateur");
  await expect(drawn).toHaveAttribute("data-status", "confirmed");
  await expect(drawn).toContainText("masquée");

  // the masked preview shows it solid; back to the original
  await page.getByTestId("mask-view").getByText("Masquée", { exact: true }).click();
  await expect(page.locator('[data-box="masked"]').first()).toBeVisible();
  await page.getByTestId("mask-view").getByText("Original", { exact: true }).click();

  // a real decision, safe to repeat: the zone is left visible (the published copy shows it)
  await drawn.getByTestId("box-reject").click();
  await expect(page.getByText("Zone laissée visible : Nom")).toBeVisible();
  await expect(drawn).toHaveAttribute("data-status", "rejected");
  await expect(drawn).toContainText("laissée visible");

  // publishing asks first and says what the copy hides; cancelled here (nothing is published)
  const publish = page.getByTestId("evidence-publish");
  await expect(page.getByTestId("publish-ready")).toBeVisible();
  await expect(publish).toBeEnabled();
  await publish.click();
  const dialog = page.getByTestId("publish-dialog");
  await expect(dialog).toContainText("Publier ce fichier ?");
  await expect(dialog).toContainText("l'original reste privé");
  await expect(dialog).toContainText(/laissées? visibles?/);
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("evidence-case")).toBeVisible();
  await expectNoLabels(page);
});
