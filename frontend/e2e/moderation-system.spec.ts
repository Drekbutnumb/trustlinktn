import type { BrowserContext, Page } from "@playwright/test";

import { demo, expect, expectNoLabels, requireBackend, signInAs, test } from "./fixtures";

const PHONE_SKIP = "moderator pages: desktop first, phone version later";

const SETTING = "ai_assistant_history_turns";
const ORIGINAL_D17 = "D17 (La Poste)";
const EDITED_D17 = "D17 (La Poste, essai)";
const SESSION_HINT_KEY = "tl_session_hint";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(testInfo.project.name === "phone", PHONE_SKIP);
  requireBackend(backend);
});

test("a moderator reads the lists and the carriers, no tab with nothing behind it", async ({
  page,
}) => {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/system");
  await expect(page.getByTestId("mod-tab-system")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("system-readonly")).toContainText("Lecture seule");
  await expect(page.getByTestId("system")).toHaveAttribute("data-part", "lists");

  for (const part of ["settings", "jobs", "audit", "tools"]) {
    await expect(page.getByTestId(`mod-sub-${part}`)).toHaveCount(0);
  }
  await page.goto("/moderation/system?part=settings");
  await expect(page.getByTestId("system")).toHaveAttribute("data-part", "lists");
  await expect(page.getByTestId("system-lists-readonly")).toBeVisible();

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

  await lists.getByRole("button", { name: /^Plateformes/ }).click();
  await expect(page).toHaveURL(/list=platforms/);
  await expect(lists).toContainText("Facebook");
  await expect(lists).toContainText("tiktok");
  await expect(page.getByTestId("system-readonly")).toContainText("Lecture seule");
  await expect(page.getByTestId("word-row-editor")).toHaveCount(0);
  await expect(page.getByTestId("word-row-save")).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("system")).toHaveAttribute("data-part", "lists");
  await expect(page.getByTestId("system-lists-readonly")).toBeVisible();

  await page.getByTestId("mod-sub-carriers").click();
  await expect(page.getByTestId("system-carriers-readonly")).toBeVisible();
  await expect(page.getByTestId("system-carriers-readonly")).toContainText("ColisExpress");
  await expectNoLabels(page);
});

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

    await page.getByTestId("settings-area-ai").click();
    await expect(page).toHaveURL(/area=ai/);
    await expect(rows.first()).toContainText("ai_");
    await page.getByTestId("settings-areas").getByRole("button", { name: /^Tout/ }).click();

    await page.getByTestId("settings-search").fill("history turns");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(SETTING);
    await rows.first().click();
    const editor = page.getByTestId("setting-editor");
    await expect(editor).toContainText(SETTING);
    await expect(page).toHaveURL(new RegExp(`id=${SETTING}`));

    await page.reload();
    await expect(page.getByTestId("setting-editor")).toContainText(SETTING);
    await expect(page.getByTestId("setting-compare")).toContainText("Par défaut");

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

    await rows.first().click();
    const type = page.getByTestId("claim-type-editor");
    await expect(type).toBeVisible();
    await expect(page).toHaveURL(/id=/);
    const url = page.url();
    await page.reload();
    await expect(page.getByTestId("claim-type-editor")).toBeVisible();
    expect(page.url()).toBe(url);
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

    await page
      .getByTestId("system-lists")
      .getByRole("button", { name: /^Issues/ })
      .click();
    await expect(page).toHaveURL(/list=outcomes/);
    await expect(rows.first()).toBeVisible();
    await expect(page.getByTestId("lists-list")).toContainText(/résolue|contestée|écartée/);
    await rows.first().click();
    await expect(page.getByTestId("outcome-editor")).toContainText("catégorie");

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
      const saved = page.waitForResponse(
        (r) => r.request().method() === "PATCH" && /\/api\/v1\/admin\/lists\//.test(r.url()),
      );
      await save().click();
      expect((await saved).ok()).toBe(true);
      await expect(name()).toHaveValue(value);
      await expect(save()).toBeDisabled();
    };
    if ((await name().inputValue()) !== ORIGINAL_D17) await saveName(ORIGINAL_D17);

    await saveName(EDITED_D17);
    await expect(page.getByTestId("lists-list")).toContainText(EDITED_D17);
    await page.reload();
    await expect(name()).toHaveValue(EDITED_D17);
    await page.goto("/moderation/system?part=audit&action=lookup.&target=d17");
    await expect(page.getByTestId("audit-list")).toContainText("lookup.update");

    await page.goto("/moderation/system?part=lists&list=payment_methods&id=d17");
    await expect(name()).toHaveValue(EDITED_D17);
    await saveName(ORIGINAL_D17);
    await page.reload();
    await expect(name()).toHaveValue(ORIGINAL_D17);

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
    if ((await rows.count()) === 0) return;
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
