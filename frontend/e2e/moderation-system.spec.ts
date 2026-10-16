/**
 * Moderation › Système (src/features/mod-system), against the real backend and the demo seed.
 *
 * As the demo moderator: the lists (the claim lists and the other lists) and the carriers in
 * read-only ("Lecture seule" on the job line), no tab for the administrator's parts (settings,
 * jobs, log, tools; a link to one opens the lists), the part kept in the link.
 *
 * As the administrator of the demo seed (`--admin-phone`; a code from the dev inbox the first time,
 * then the session kept in the temp folder between runs; every admin test shares one page): the settings (areas, search, one opened and
 * reopened by its link, a value typed wrong keeps Save off, an edit undone, a change saved then put
 * back to its default through the confirmation), the lists (claim types, outcomes in words,
 * evidence kinds and what asks for them; one of the other lists: a French name saved, read again,
 * in the log, put back; a code the app needs kept on; a role's words only), the background jobs,
 * the log (the change just made, one row reopened by its link), the tools (the recompute
 * confirmation, cancelled).
 *
 * Re-runnable: the only changes are on `ai_assistant_history_turns` (not overridden by the seed, AI
 * keys are empty in the demo) and on the French name of the payment method D17, each put back in
 * the same test; a value left by an interrupted run is put back first. Sign-in codes are limited (3 per 10 min per number): when
 * the code is refused for that reason, the admin tests are skipped with the reason.
 */
import type { BrowserContext, Page } from "@playwright/test";

import { demo, expect, expectNoLabels, requireBackend, signInAs, test } from "./fixtures";

const PHONE_SKIP = "moderator pages: desktop first, phone version later";

/** The one setting the tests change (and put back). */
const SETTING = "ai_assistant_history_turns";
/** The one list word the tests change (and put back): the French name of D17 (migration 0045). */
const ORIGINAL_D17 = "D17 (La Poste)";
const EDITED_D17 = "D17 (La Poste, essai)";
const SESSION_HINT_KEY = "tl_session_hint";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(testInfo.project.name === "phone", PHONE_SKIP);
  requireBackend(backend);
});

/* ---- as the moderator ---- */

test("a moderator reads the lists and the carriers, no tab with nothing behind it", async ({
  page,
}) => {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/system");
  await expect(page.getByTestId("mod-tab-system")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("system-readonly")).toContainText("Lecture seule");
  await expect(page.getByTestId("system")).toHaveAttribute("data-part", "lists");

  // settings, jobs, the log and the tools are not offered; a link to one opens the lists
  for (const part of ["settings", "jobs", "audit", "tools"]) {
    await expect(page.getByTestId(`mod-sub-${part}`)).toHaveCount(0);
  }
  await page.goto("/moderation/system?part=settings");
  await expect(page.getByTestId("system")).toHaveAttribute("data-part", "lists");
  await expect(page.getByTestId("system-lists-readonly")).toBeVisible();

  // the lists, from the public reference: claim types, outcomes in words, evidence kinds
  await page.getByTestId("mod-sub-lists").click();
  await expect(page).toHaveURL(/part=lists/);
  const lists = page.getByTestId("system-lists-readonly");
  await expect(lists.locator("li").first()).toBeVisible();
  expect(await lists.locator("li").count()).toBeGreaterThan(3);
  await lists.getByRole("button", { name: /^Issues/ }).click();
  await expect(lists.locator("li").first()).toBeVisible();
  await expect(lists).toContainText(/résolue|contestée|écartée/);
  await lists.getByRole("button", { name: /^Types de preuve/ }).click();
  await expect(lists.locator("li").first()).toBeVisible();

  // one of the other lists: every code with its words, nothing to change
  await lists.getByRole("button", { name: /^Plateformes/ }).click();
  await expect(page).toHaveURL(/list=platforms/);
  await expect(lists).toContainText("Facebook");
  await expect(lists).toContainText("tiktok");
  await expect(page.getByTestId("system-readonly")).toContainText("Lecture seule");
  await expect(page.getByTestId("word-row-editor")).toHaveCount(0);
  await expect(page.getByTestId("word-row-save")).toHaveCount(0);

  // the link keeps the part
  await page.reload();
  await expect(page.getByTestId("system")).toHaveAttribute("data-part", "lists");
  await expect(page.getByTestId("system-lists-readonly")).toBeVisible();

  // the carriers: the public facts only
  await page.getByTestId("mod-sub-carriers").click();
  await expect(page.getByTestId("system-carriers-readonly")).toBeVisible();
  await expect(page.getByTestId("system-carriers-readonly")).toContainText("ColisExpress");
  await expectNoLabels(page);
});

/* ---- as the administrator (one sign-in, one page for every test) ---- */

test.describe.serial("as the administrator", () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser, backend }, testInfo) => {
    test.skip(testInfo.project.name === "phone", PHONE_SKIP);
    requireBackend(backend);
    const options = {
      baseURL: testInfo.project.use.baseURL,
      locale: testInfo.project.use.locale,
      viewport: testInfo.project.use.viewport,
    };
    context = await browser.newContext(options);
    // the administrator persona of the demo seed (dev login-as "admin")
    const signed = await context.request.post("/api/v1/dev/login-as", {
      data: { key: "admin" },
      headers: { "X-Client-Type": "web" },
    });
    expect(signed.status(), await signed.text()).toBe(200);
    await context.addInitScript((key) => window.localStorage.setItem(key, "1"), SESSION_HINT_KEY);
    page = await context.newPage();
  });

  test.afterAll(async () => {
    if (!context) return;
    await page?.close();
    await context.close();
  });

  test("settings: areas, search, a link that reopens, wrong value, undo", async () => {
    await page.goto("/moderation/system");
    await expect(page.getByTestId("system")).toHaveAttribute("data-part", "settings");
    await expect(page.getByTestId("system-readonly")).toHaveCount(0);
    const rows = page.getByTestId("setting-row");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(100);

    // an area narrows the list, "Tout" brings everything back
    await page.getByTestId("settings-area-ai").click();
    await expect(page).toHaveURL(/area=ai/);
    await expect(rows.first()).toContainText("ai_");
    await page.getByTestId("settings-areas").getByRole("button", { name: /^Tout/ }).click();

    // the search finds the setting by words of its key
    await page.getByTestId("settings-search").fill("history turns");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(SETTING);
    await rows.first().click();
    const editor = page.getByTestId("setting-editor");
    await expect(editor).toContainText(SETTING);
    await expect(page).toHaveURL(new RegExp(`id=${SETTING}`));

    // the link reopens the same setting
    await page.reload();
    await expect(page.getByTestId("setting-editor")).toContainText(SETTING);
    await expect(page.getByTestId("setting-compare")).toContainText("Par défaut");

    // a value that does not read keeps Save off; undo puts the value back
    const input = editor.getByTestId("setting-number");
    const before = await input.inputValue();
    await input.fill("2,5");
    await expect(editor.getByTestId("setting-save")).toBeDisabled();
    await input.fill(String(Number(before) + 1));
    await expect(editor.getByTestId("setting-diff")).toContainText(String(Number(before) + 1));
    await expect(editor.getByTestId("setting-save")).toBeEnabled();
    await editor.getByRole("button", { name: "Annuler les changements" }).click();
    await expect(editor.getByTestId("setting-diff")).toHaveCount(0);
    await expect(editor.getByTestId("setting-number")).toHaveValue(before);
  });

  test("settings: a change saved, then back to the default through the confirmation", async () => {
    await page.goto(`/moderation/system?id=${SETTING}`);
    const editor = page.getByTestId("setting-editor");
    await expect(editor).toContainText(SETTING);
    const resetButton = editor.getByTestId("setting-reset");
    const dialog = page.getByTestId("setting-reset-dialog");

    // a value left by an interrupted run goes back first
    if (await editor.getByTestId("setting-overridden").isVisible()) {
      await resetButton.click();
      await page.getByTestId("setting-reset-dialog-confirm").click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByTestId("setting-editor").getByTestId("setting-overridden"),
      ).toHaveCount(0);
    }
    await expect(page.getByTestId("setting-editor").getByTestId("setting-reset")).toBeDisabled();

    const input = page.getByTestId("setting-editor").getByTestId("setting-number");
    const original = Number(await input.inputValue());
    await input.fill(String(original + 1));
    await page.getByTestId("setting-editor").getByTestId("setting-save").click();
    await expect(
      page.getByTestId("setting-editor").getByTestId("setting-overridden"),
    ).toBeVisible();
    await expect(page.getByTestId("setting-editor").getByTestId("setting-history")).toContainText(
      String(original + 1),
    );

    // back to the default: the confirmation shows both values; cancel first, then confirm
    await page.getByTestId("setting-editor").getByTestId("setting-reset").click();
    await expect(dialog).toContainText(String(original + 1));
    await expect(dialog).toContainText(String(original));
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByTestId("setting-editor").getByTestId("setting-overridden"),
    ).toBeVisible();
    await page.getByTestId("setting-editor").getByTestId("setting-reset").click();
    await page.getByTestId("setting-reset-dialog-confirm").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("setting-editor").getByTestId("setting-overridden")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("setting-editor").getByTestId("setting-number")).toHaveValue(
      String(original),
    );
  });

  test("lists: claim types, outcomes in words, evidence kinds and what asks for them", async () => {
    await page.goto("/moderation/system?part=lists");
    const rows = page.getByTestId("list-row");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(3);

    // one claim type opened: an edit can be undone; the link reopens it
    await rows.first().click();
    const type = page.getByTestId("claim-type-editor");
    await expect(type).toBeVisible();
    await expect(page).toHaveURL(/id=/);
    const url = page.url();
    await page.reload();
    await expect(page.getByTestId("claim-type-editor")).toBeVisible();
    expect(page.url()).toBe(url);
    // its words in the three languages (from the database), Arabic right to left
    const editor = page.getByTestId("claim-type-editor");
    for (const lang of ["fr", "ar", "en"]) {
      await expect(editor.getByTestId(`list-name-${lang}`)).not.toHaveValue("");
      await expect(editor.getByTestId(`list-description-${lang}`)).not.toHaveValue("");
    }
    await expect(editor.getByTestId("list-name-ar")).toHaveAttribute("dir", "rtl");
    const description = editor.getByTestId("list-description-fr");
    const text = await description.inputValue();
    await description.fill(`${text} (essai)`);
    await expect(page.getByTestId("type-save")).toBeEnabled();
    await page.getByRole("button", { name: "Annuler les changements" }).click();
    await expect(description).toHaveValue(text);

    // outcomes: their category and who sets them, in words
    await page
      .getByTestId("system-lists")
      .getByRole("button", { name: /^Issues/ })
      .click();
    await expect(page).toHaveURL(/list=outcomes/);
    await expect(rows.first()).toBeVisible();
    await expect(page.getByTestId("lists-list")).toContainText(/résolue|contestée|écartée/);
    await rows.first().click();
    await expect(page.getByTestId("outcome-editor")).toContainText("catégorie");

    // evidence kinds: what each one is asked by
    await page
      .getByTestId("system-lists")
      .getByRole("button", { name: /^Types de preuve/ })
      .click();
    await expect(rows.first()).toBeVisible();
    await expect(page).toHaveURL(/list=evidence_kinds/);
    await expect(page.getByTestId("lists-list")).toContainText("chat_screenshot");
    await rows.first().click();
    await expect(page.getByTestId("kind-editor")).toBeVisible();
    await expect(page.getByTestId("kind-used-by")).toBeVisible();
    await expectNoLabels(page);
  });

  test("lists: the other lists, a French name saved, checked and put back", async () => {
    await page.goto("/moderation/system?part=lists&list=payment_methods");
    await expect(page.getByTestId("lists-payment_methods")).toHaveAttribute("aria-pressed", "true");
    const rows = page.getByTestId("list-row");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(3);

    // D17: a name per language, no description in this list, its state
    await page.getByTestId("lists-search").fill("d17");
    await expect(rows).toHaveCount(1);
    await rows.first().click();
    await expect(page).toHaveURL(/id=d17/);
    const editor = page.getByTestId("word-row-editor");
    await expect(editor).toHaveAttribute("data-list", "payment_methods");
    await expect(editor.getByTestId("list-description-fr")).toHaveCount(0);
    await expect(editor.getByTestId("list-name-ar")).toHaveAttribute("dir", "rtl");
    await expect(editor.getByTestId("word-row-active")).toBeEnabled();

    const name = () => page.getByTestId("word-row-editor").getByTestId("list-name-fr");
    const save = () => page.getByTestId("word-row-editor").getByTestId("word-row-save");
    const saveName = async (value: string) => {
      await name().fill(value);
      await expect(save()).toBeEnabled();
      // wait for the API's answer: the button is disabled while saving too, so a reload right
      // after could read the list before the change lands
      const saved = page.waitForResponse(
        (r) => r.request().method() === "PATCH" && /\/api\/v1\/admin\/lists\//.test(r.url()),
      );
      await save().click();
      expect((await saved).ok()).toBe(true);
      await expect(name()).toHaveValue(value);
      await expect(save()).toBeDisabled();
    };
    // a name left by an interrupted run goes back first
    if ((await name().inputValue()) !== ORIGINAL_D17) await saveName(ORIGINAL_D17);

    await saveName(EDITED_D17);
    await expect(page.getByTestId("lists-list")).toContainText(EDITED_D17);
    // the link reopens it with the saved word (read again from the API)
    await page.reload();
    await expect(name()).toHaveValue(EDITED_D17);
    // the change is in the log
    await page.goto("/moderation/system?part=audit&action=lookup.&target=d17");
    await expect(page.getByTestId("audit-list")).toContainText("lookup.update");

    // put back
    await page.goto("/moderation/system?part=lists&list=payment_methods&id=d17");
    await expect(name()).toHaveValue(EDITED_D17);
    await saveName(ORIGINAL_D17);
    await page.reload();
    await expect(name()).toHaveValue(ORIGINAL_D17);

    // cash on delivery stays on (the Marché needs it); a role has its words only
    await page.goto("/moderation/system?part=lists&list=payment_methods&id=cod");
    await expect(page.getByTestId("word-row-active")).toBeDisabled();
    await page.goto("/moderation/system?part=lists&list=roles&id=moderator");
    await expect(page.getByTestId("word-row-editor")).toHaveAttribute("data-list", "roles");
    await expect(page.getByTestId("word-row-no-flag")).toBeVisible();
    await expect(
      page.getByTestId("word-row-editor").getByTestId("list-description-fr"),
    ).not.toHaveValue("");
    await expectNoLabels(page);
  });

  test("jobs: the states, one job opened and reopened by its link", async () => {
    await page.goto("/moderation/system?part=jobs&state=all");
    await expect(page.getByTestId("system-jobs")).toBeVisible();
    await expect(page.getByTestId("jobs-state-all")).toHaveAttribute("aria-pressed", "true");
    const rows = page.getByTestId("job-row");
    const list = page.getByTestId("jobs-list");
    await expect(list).toBeVisible();
    await expect(list.locator('[data-testid="job-row"], p').first()).toBeVisible();
    if ((await rows.count()) === 0) return; // every job already went to the worker
    await rows.first().click();
    const detail = page.getByTestId("job-detail");
    await expect(detail).toBeVisible();
    await expect(page.getByTestId("job-payload")).toBeVisible();
    await expect(page).toHaveURL(/id=/);
    const url = page.url();
    await page.reload();
    await expect(page.getByTestId("job-detail")).toBeVisible();
    expect(page.url()).toBe(url);
    await expect(page.getByTestId("job-retry")).toBeVisible();
  });

  test("the log: the change just made, one row reopened by its link", async () => {
    await page.goto(`/moderation/system?part=audit&action=setting.&target=${SETTING}`);
    const rows = page.getByTestId("audit-row");
    await expect(rows.first()).toBeVisible();
    await expect(page.getByTestId("audit-list")).toContainText("setting.reset");
    await expect(page.getByTestId("audit-list")).toContainText("setting.set");
    await rows.first().click();
    await expect(page.getByTestId("audit-detail")).toContainText(SETTING);
    const url = page.url();
    await page.reload();
    await expect(page.getByTestId("audit-detail")).toContainText(SETTING);
    expect(page.url()).toBe(url);

    // the prefix chips filter the whole log
    await page.goto("/moderation/system?part=audit");
    await expect(rows.first()).toBeVisible();
    await page.getByTestId("audit-prefixes").getByRole("button", { name: "setting." }).click();
    await expect(page).toHaveURL(/action=setting\./);
    await expect(rows.first()).toContainText("setting.");
  });

  test("tools: the queues' state, the recompute confirmation cancelled", async () => {
    await page.goto("/moderation/system?part=tools");
    await expect(page.getByTestId("tools-state")).toContainText("Tâches en échec");
    await expect(page.getByTestId("tools-whatsapp")).toBeVisible();
    await page.getByTestId("tools-recompute-open").click();
    const dialog = page.getByTestId("tools-recompute-dialog");
    await expect(dialog).toContainText("Recalculer le score de toutes les cibles");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toHaveCount(0);
    await expectNoLabels(page);
  });
});
