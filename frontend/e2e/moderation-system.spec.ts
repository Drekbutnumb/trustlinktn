/**
 * Moderation › Système (src/features/mod-system), against the real backend and the demo seed.
 *
 * As the demo moderator: the lists and the carriers in read-only, one line on every
 * administrator's part (settings, jobs, log, tools), the part kept in the link.
 *
 * As the administrator of the demo seed (`--admin-phone`; a code from the dev inbox the first time,
 * then the session kept in the temp folder between runs; every admin test shares one page): the settings (areas, search, one opened and
 * reopened by its link, a value typed wrong keeps Save off, an edit undone, a change saved then put
 * back to its default through the confirmation), the lists (claim types, outcomes in words,
 * evidence kinds and what asks for them), the background jobs, the log (the change just made, one
 * row reopened by its link), the tools (the recompute confirmation, cancelled).
 *
 * Re-runnable: the only change is on `ai_assistant_history_turns` (not overridden by the seed, AI
 * keys are empty in the demo) and it is put back to its default in the same test; a value left by
 * an interrupted run is put back first. Sign-in codes are limited (3 per 10 min per number): when
 * the code is refused for that reason, the admin tests are skipped with the reason.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type {
  APIRequestContext,
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from "@playwright/test";

import {
  API_ORIGIN,
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  signInAs,
  test,
} from "./fixtures";

const PHONE_SKIP = "moderator pages: desktop first, phone version later";

/** The demo seed's administrator (`uv run python -m app.demo.seed --admin-phone`). */
const ADMIN_DIGITS = "20000999";
/** The one setting the tests change (and put back). */
const SETTING = "ai_assistant_history_turns";
const SESSION_HINT_KEY = "tl_session_hint";

test.beforeEach(({ backend }, testInfo) => {
  test.skip(testInfo.project.name === "phone", PHONE_SKIP);
  requireBackend(backend);
});

/* ---- as the moderator ---- */

test("a moderator reads the lists and the carriers, one line on the admin parts", async ({
  page,
}) => {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/system");
  await expect(page.getByTestId("mod-tab-system")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("system-readonly")).toContainText("Lecture seule");

  // settings, jobs, the log and the tools: one line instead of a broken page
  for (const part of ["settings", "jobs", "audit", "tools"]) {
    await page.getByTestId(`mod-sub-${part}`).click();
    await expect(page.getByTestId("system")).toHaveAttribute("data-part", part);
    await expect(page.getByTestId("system-denied")).toContainText("Réservé aux administrateurs");
  }

  // the lists, from the public reference: claim types, outcomes in words, evidence kinds
  await page.getByTestId("mod-sub-lists").click();
  await expect(page).toHaveURL(/part=lists/);
  const lists = page.getByTestId("system-lists-readonly");
  await expect(lists.locator("li").first()).toBeVisible();
  await expect(page.getByTestId("system-readonly-note")).toContainText("Lecture seule");
  expect(await lists.locator("li").count()).toBeGreaterThan(3);
  await lists.getByRole("button", { name: /^Issues/ }).click();
  await expect(lists.locator("li").first()).toBeVisible();
  await expect(lists).toContainText(/résolue|contestée|écartée/);
  await lists.getByRole("button", { name: /^Types de preuve/ }).click();
  await expect(lists.locator("li").first()).toBeVisible();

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

/** The newest SMS code sent to `digits` after `since` (dev inbox). */
async function codeSentAfter(
  request: APIRequestContext,
  digits: string,
  since: number,
): Promise<string> {
  for (let i = 0; i < 40; i += 1) {
    let items: { to: string; text: string; channel: string; at: string }[] = [];
    try {
      items = (await (
        await request.get(`${API_ORIGIN}/api/v1/dev/inbox?limit=50`)
      ).json()) as typeof items;
    } catch {
      // a dropped connection on a busy machine: try again
    }
    const sms = items.find(
      (m) =>
        m.channel === "sms" && m.to.endsWith(digits) && new Date(m.at).getTime() >= since - 5_000,
    );
    const code = sms?.text.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no new SMS code for +216${digits} in the dev inbox`);
}

/** Where the administrator's session is kept between runs (a code is needed only the first time). */
const ADMIN_STATE = path.join(os.tmpdir(), "trustlink-e2e-admin-state.json");

/** A context with the session kept by the last run, when there is one. */
async function adminContext(browser: Browser, options: BrowserContextOptions) {
  if (fs.existsSync(ADMIN_STATE)) {
    try {
      return await browser.newContext({ ...options, storageState: ADMIN_STATE });
    } catch {
      // an unreadable file: start without it
    }
  }
  return browser.newContext(options);
}

/** Is the context signed in as an administrator (refreshes its session cookie)? */
async function isAdmin(request: APIRequestContext): Promise<boolean> {
  const res = await request.post("/api/v1/auth/refresh", { headers: { "X-Client-Type": "web" } });
  if (!res.ok()) return false;
  const { access_token } = (await res.json()) as { access_token: string };
  const me = await request.get("/api/v1/me", {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  return me.ok() && ((await me.json()) as { role?: string }).role === "admin";
}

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
    context = await adminContext(browser, options);
    if (!(await isAdmin(context.request))) {
      const request = context.request;
      const since = Date.now();
      const asked = await request.post("/api/v1/auth/otp/request", {
        data: { phone: ADMIN_DIGITS },
        headers: { "X-Client-Type": "web" },
      });
      test.skip(
        asked.status() === 429,
        "the administrator's sign-in codes are used up for now (3 per 10 min): run again later",
      );
      expect(asked.status(), await asked.text()).toBe(202);
      const verified = await request.post("/api/v1/auth/otp/verify", {
        data: { phone: ADMIN_DIGITS, code: await codeSentAfter(request, ADMIN_DIGITS, since) },
        headers: { "X-Client-Type": "web" },
      });
      expect(verified.status(), await verified.text()).toBe(200);
      test.skip(
        !(await isAdmin(request)),
        `+216${ADMIN_DIGITS} is not an administrator (seed --admin-phone)`,
      );
    }
    await context.addInitScript((key) => window.localStorage.setItem(key, "1"), SESSION_HINT_KEY);
    page = await context.newPage();
  });

  test.afterAll(async () => {
    if (!context) return;
    // keep the session (its refresh cookie rotates) for the next run, then close
    await page?.close();
    await context.storageState({ path: ADMIN_STATE }).catch(() => undefined);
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
    const description = page.getByTestId("claim-type-editor").getByTestId("list-description");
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
