/**
 * Moderation › Communautés (src/features/mod-community), against the real backend and the demo
 * seed, as the demo moderator: the reported content queue (counts and order read from the API at
 * test time, so the spec does not depend on one exact pending item), one case opened by the
 * keyboard and reopened by its link, every decision up to its confirmation (the written reason is
 * required for hide / remove), one real decision that is safe to repeat (a removed comment of the
 * history put back, then removed again with a ready reason: the seed ends as it started), the
 * proposals and animateurs parts (admin only: one line for a moderator) and the communities list.
 * Words are the app's French messages.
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

type QueueItem = { target_type: string; target_id: string; first_reported_at: string | null };
type Stats = { open_items: number; open_user_items: number; open_ai_items: number };

/** The moderator's API, read directly (mobile token): what the page must show. */
async function moderatorApi(request: APIRequestContext) {
  const res = await request.post(`${API_ORIGIN}/api/v1/dev/login-as`, {
    data: { key: demo.personas.moderator },
    headers: { "X-Client-Type": "mobile" },
  });
  expect(res.status()).toBe(200);
  const { access_token } = (await res.json()) as { access_token: string };
  const get = async <T>(path: string): Promise<T> => {
    const r = await request.get(`${API_ORIGIN}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    expect(r.status(), path).toBe(200);
    return (await r.json()) as T;
  };
  return {
    stats: () => get<Stats>("/moderation/content/stats"),
    keys: async (query: string) => {
      const out = await get<{ items: QueueItem[] }>(`/moderation/content?limit=30&${query}`);
      return out.items.map((it) => `${it.target_type}:${it.target_id}`);
    },
    items: async (query: string) =>
      (await get<{ items: QueueItem[] }>(`/moderation/content?limit=30&${query}`)).items,
  };
}

/** The keys of the rows the page lists, in order. */
async function rowKeys(page: Page): Promise<string[]> {
  return page
    .getByTestId("modc-row")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-key") ?? ""));
}

test("the reported content queue: filters with counts, oldest first", async ({ page, request }) => {
  await requireDevTools(request);
  const api = await moderatorApi(request);
  const stats = await api.stats();
  const open = await api.items("status=open");
  expect(open.length, "the demo seed has reported content waiting").toBeGreaterThan(0);
  // the API's open queue is oldest report first
  const firsts = open.map((it) => Date.parse(it.first_reported_at ?? ""));
  expect(firsts).toEqual([...firsts].sort((a, b) => a - b));

  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  await expect(page.getByTestId("mod-tab-community")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("mod-sub-content")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("modc-status-open")).toHaveAttribute("aria-pressed", "true");
  // the counts are the API's
  await expect(page.getByTestId("modc-status-open")).toContainText(String(stats.open_items));
  await expect(page.getByTestId("modc-source-user")).toContainText(String(stats.open_user_items));
  await expect(page.getByTestId("modc-source-ai")).toContainText(String(stats.open_ai_items));
  // the rows are the API's queue, in its order (oldest report first)
  await expect(page.getByTestId("modc-row")).toHaveCount(open.length);
  expect(await rowKeys(page)).toEqual(open.map((it) => `${it.target_type}:${it.target_id}`));
  await expect(page.getByTestId("modc-split")).toContainText("le plus ancien d'abord");

  // the AI chip lists the AI flags only
  const ai = await api.keys("status=open&source=ai");
  await page.getByTestId("modc-source-ai").click();
  await expect(page.getByTestId("modc-source-ai")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("modc-row")).toHaveCount(ai.length);
  expect(await rowKeys(page)).toEqual(ai);
  // comments only
  const comments = await api.keys("status=open&target_type=comment");
  await page.getByTestId("modc-source-all").click();
  await page.getByTestId("modc-type-comment").click();
  await expect(page.getByTestId("modc-row")).toHaveCount(comments.length);
  expect(await rowKeys(page)).toEqual(comments);
  await expectNoLabels(page);
});

test("J and Enter open a case; its link opens the same case again", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  const first = page.getByTestId("modc-row").first();
  await expect(first).toBeVisible();
  const key = await first.getAttribute("data-key");
  await page.getByRole("heading", { name: "Modération", exact: true }).click();
  await page.keyboard.press("j");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?&]id=(post|comment)(%3A|:)/);
  await expect(first).toHaveAttribute("aria-current", "true");
  const kase = page.getByTestId("modc-case");
  await expect(kase).toBeVisible();
  await expect(page.getByTestId("modc-shown")).toBeVisible();
  await expect(page.getByTestId("modc-open-post")).toHaveAttribute("href", /\/posts\//);
  await expect(page.getByTestId("modc-check")).toContainText(
    "Ce que les règles de publication trouvent",
  );
  await expect(page.getByTestId("modc-reports")).toContainText("Qui a signalé n'est jamais montré");
  await expect(page.getByTestId("modc-author-account")).toHaveAttribute(
    "href",
    /\/moderation\/users\//,
  );
  await expect(page.getByTestId("modc-decide")).toContainText("Garder visible");
  await expect(page.getByTestId("modc-shortcuts")).toContainText("suivant");
  await expectNoLabels(page);

  // the link opens the same case
  const link = page.url();
  await page.goto("/moderation/community");
  await expect(page.getByTestId("modc-case")).toBeHidden();
  await page.goto(link);
  await expect(page.getByTestId("modc-case")).toBeVisible();
  await expect(page.locator(`[data-testid="modc-row"][data-key="${key}"]`)).toHaveAttribute(
    "aria-current",
    "true",
  );
  // Esc goes back to the list
  await page.getByRole("heading", { name: "Modération", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("modc-case")).toBeHidden();
  await expect(page).not.toHaveURL(/[?&]id=/);
});

test("every decision asks first; hide and remove need a written reason", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  await page.getByTestId("modc-row").first().click();
  await expect(page.getByTestId("modc-case")).toBeVisible();
  const dialog = page.getByTestId("modc-dialog");
  const confirm = page.getByTestId("modc-confirm");
  const cancel = () => dialog.getByRole("button", { name: "Annuler" }).click();

  // keep visible: no reason needed
  await page.getByTestId("modc-decide-dismiss").click();
  await expect(dialog).toContainText("Garder ce contenu visible ?");
  await expect(confirm).toBeEnabled();
  await cancel();
  await expect(dialog).toBeHidden();

  // hide, by its key: the reason is required (too short = still refused)
  await page.getByRole("heading", { name: "Modération", exact: true }).click();
  await page.keyboard.press("h");
  await expect(dialog).toContainText("Masquer ce contenu ?");
  await expect(dialog).toContainText("Raison écrite (obligatoire)");
  await expect(confirm).toBeDisabled();
  await page.getByTestId("modc-reason").fill("abc");
  await expect(confirm).toBeDisabled();
  await expect(dialog).toContainText("5 caractères au moins");
  await page.getByTestId("modc-ready-spam").click();
  await expect(page.getByTestId("modc-reason")).toHaveValue(/Publicité/);
  await expect(confirm).toBeEnabled();
  await cancel();
  await expect(dialog).toBeHidden();

  // remove: counts toward the author's posting pause, so it is an alert dialog
  await page.getByTestId("modc-decide-remove").click();
  await expect(page.getByRole("alertdialog")).toContainText("Retirer ce contenu ?");
  await expect(dialog).toContainText("pause de publication");
  await expect(confirm).toBeDisabled();
  await page.getByTestId("modc-ready-photo").click();
  await expect(confirm).toBeEnabled();
  await cancel();
  await expect(dialog).toBeHidden();
  // nothing was decided: the case is still waiting
  await expect(page.getByTestId("modc-decide-dismiss")).toBeVisible();
});

test("history: a removed comment put back, then removed again with its reason", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  await page.getByTestId("modc-status-actioned").click();
  await expect(page.getByTestId("modc-list")).toContainText("WhatsApp");
  await page.getByTestId("modc-row").filter({ hasText: "WhatsApp" }).first().click();
  await expect(page.getByTestId("modc-history")).toContainText("Décidé le");
  const decide = page.getByTestId("modc-decide");
  await expect(decide).toBeVisible();
  const dialog = page.getByTestId("modc-dialog");
  const confirm = page.getByTestId("modc-confirm");

  // put back (a run stopped half-way leaves it visible: then this step is already done)
  const restore = page.getByTestId("modc-decide-restore");
  if (await restore.isVisible()) {
    await restore.click();
    await expect(dialog).toContainText("Remettre ce contenu visible ?");
    await expect(dialog).toContainText("Raison écrite (facultative)");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog).toBeHidden();
  }
  await expect(page.getByTestId("modc-history")).toContainText("Visible");
  await expect(page.getByTestId("modc-decide-restore")).toBeHidden();

  // removed again, with a ready reason: the seed ends as it started
  await page.getByTestId("modc-decide-remove").click();
  await expect(confirm).toBeDisabled();
  await page.getByTestId("modc-ready-phone").click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("modc-history")).toContainText("Retiré");
  await expect(page.getByTestId("modc-shown")).toContainText("Raison donnée");
  await expect(page.getByTestId("modc-shown")).toContainText(
    "Numéro de téléphone dans un contenu public.",
  );
  await expect(page.getByTestId("modc-decide-restore")).toBeVisible();
  await expectNoLabels(page);
});

test("proposals and animateurs are admin decisions: one line for a moderator", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community?part=proposals");
  await expect(page.getByTestId("mod-sub-proposals")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("modc-proposals-denied")).toContainText(
    "Réservé aux administrateurs",
  );
  await page.getByTestId("mod-sub-animateurs").click();
  await expect(page).toHaveURL(/part=animateurs/);
  await expect(page.getByTestId("modc-crow").first()).toBeVisible();
  await expect(page.getByTestId("modc-clist")).toContainText("Mode");
  await page.getByTestId("modc-crow").first().click();
  await expect(page.getByTestId("modc-community")).toBeVisible();
  await expect(page.getByTestId("modc-community")).toContainText("Identifiant");
  await expect(page.getByTestId("modc-animateurs-denied")).toContainText(
    "Réservé aux administrateurs",
  );
  // the community's link opens it again
  const link = page.url();
  await page.goto("/moderation/community");
  await page.goto(link);
  await expect(page.getByTestId("modc-community")).toBeVisible();
});

test("a buyer cannot open the community moderation", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/moderation/community");
  await expect(page.getByTestId("moderation-denied")).toBeVisible();
});
