/**
 * Moderation › Marché (src/features/mod-market), against the real backend and the demo seed, as
 * the demo moderator: the report queue with the seeded products and comments, one case with its
 * reports, the link that reopens it; the decisions open on a reported product up to their
 * confirmation (nothing sent); one real decision safe to repeat: a comment this test writes and
 * reports itself is hidden with a written reason, then restored, then deleted by its author; the
 * products of a sensitive category to check, each decision up to its confirmation. Words are the
 * app's French messages.
 */
import type { APIRequestContext } from "@playwright/test";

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

/** An access token of a demo persona (the API's own sign-in for tests, no password typed). */
async function tokenOf(request: APIRequestContext, key: string): Promise<string> {
  const res = await request.post(`${API_ORIGIN}/api/v1/dev/login-as`, {
    data: { key },
    headers: { "X-Client-Type": "mobile" },
  });
  expect(res.status(), `login-as ${key}`).toBe(200);
  return ((await res.json()) as { access_token: string }).access_token;
}

/**
 * A comment of its own for this run: written by one buyer under a product of the Marché, reported
 * by another, so the moderator's decision touches nothing the demo shows. Returns its id and the
 * words to find it in the queue.
 */
async function reportedComment(
  request: APIRequestContext,
): Promise<{ id: string; mark: string; author: string }> {
  const author = await tokenOf(request, "buyer_ines");
  const reporter = await tokenOf(request, "buyer_youssef");
  const list = await request.get(`${API_ORIGIN}/api/v1/market/products?limit=5`);
  expect(list.ok()).toBeTruthy();
  const products = ((await list.json()) as { items: { id: string }[] }).items;
  expect(products.length, "the demo Marché has products").toBeGreaterThan(0);
  const mark = `essai-${Date.now().toString(36)}`;
  const posted = await request.post(
    `${API_ORIGIN}/api/v1/market/products/${products[0]!.id}/comments`,
    {
      headers: { Authorization: `Bearer ${author}` },
      data: {
        body: `La couleur reçue est plus foncée que sur la photo (${mark}).`,
        kind: "comment",
      },
    },
  );
  expect(posted.status(), await posted.text()).toBe(201);
  const id = ((await posted.json()) as { id: string }).id;
  const report = await request.post(`${API_ORIGIN}/api/v1/content-reports`, {
    headers: { Authorization: `Bearer ${reporter}` },
    data: { target_type: "pcomment", target_id: id, reason: "spam" },
  });
  expect(report.status(), await report.text()).toBe(201);
  return { id, mark, author };
}

test("the report queue: seeded items, one case with its reports, a link reopens it", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/market");
  await expect(page.getByTestId("mod-tab-market")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("mod-sub-reports")).toContainText("Signalements");
  const rows = page.getByTestId("report-row");
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("report-type-all")).toContainText(/\d/);

  // a reported comment: the comment, the thread around it, every report
  await page.getByTestId("report-type-pcomment").click();
  await expect(page).toHaveURL(/[?&]type=pcomment/);
  const comment = page.getByTestId("report-row").first();
  await expect(comment).toContainText(/Commentaire|Question/);
  await comment.click();
  await expect(page).toHaveURL(/[?&]t=pcomment&id=[0-9a-f-]{36}/);
  const kase = page.getByTestId("report-case");
  await expect(kase).toBeVisible();
  await expect(page.getByTestId("case-body")).toBeVisible();
  await expect(page.getByTestId("case-reports")).toContainText("Signalements");
  await expect(page.getByTestId("case-report").first()).toBeVisible();
  await expect(page.getByTestId("case-thread")).toBeVisible();
  const title = await kase.locator("#case-title").innerText();

  // the link opens the same case
  const url = page.url();
  await page.goto("/moderation/market");
  await page.goto(url);
  await expect(page.getByTestId("report-case").locator("#case-title")).toHaveText(title);

  // a reported product: the product as the Marché shows it, the store's account
  await page.getByTestId("report-type-product").click();
  await expect(page).toHaveURL(/[?&]type=product/);
  const product = page.getByTestId("report-row").first();
  await expect(product).toContainText("Produit");
  await product.click();
  await expect(page).toHaveURL(/[?&]t=product&id=/);
  await expect(page.getByTestId("case-product")).toBeVisible();
  await expect(page.getByTestId("store-card")).toBeVisible();
  await expectNoLabels(page);
});

test("a reported product: each decision opens to its confirmation, a reason is required", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/market?type=product");
  const row = page.getByTestId("report-row").first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.click();
  await expect(page.getByTestId("report-case")).toBeVisible();
  const bar = page.getByTestId("decision-bar");
  await expect(bar.getByTestId("decide-dismiss")).toBeVisible();
  // a product's reports: no hide, no comment removal
  await expect(bar.getByTestId("decide-hide")).toHaveCount(0);

  // taking the product down cannot be undone: said, and a written reason is required
  await bar.getByTestId("decide-takeDown").click();
  const dialog = page.getByTestId("decision-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("role", "alertdialog");
  await expect(dialog).toContainText("ne peut pas être annulée");
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  await page.getByTestId("decision-reason").fill("ab");
  await expect(dialog).toContainText("Au moins 3 caractères.");
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  await page.getByTestId("ready-reason").first().click();
  await expect(page.getByTestId("decision-reason")).not.toHaveValue("");
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await dialog.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toHaveCount(0);

  // dismissing: the reason is optional
  await bar.getByTestId("decide-dismiss").click();
  await expect(page.getByTestId("decision-dialog")).toContainText("Raison écrite (facultative)");
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("decision-dialog")).toHaveCount(0);
  await expect(page.getByTestId("report-case")).toBeVisible();
});

test("a comment is hidden with a written reason, then restored", async ({ page, request }) => {
  await requireDevTools(request);
  const { id, mark, author } = await reportedComment(request);
  try {
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/market?type=pcomment");
    await expect(page.getByTestId("report-row").first()).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("queue-filter").fill(mark);
    const row = page.getByTestId("report-row").filter({ hasText: mark });
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(page).toHaveURL(new RegExp(`[?&]t=pcomment&id=${id}`));
    await expect(page.getByTestId("case-body")).toContainText(mark);

    // hiding needs a written reason: empty or too short, nothing can be sent
    await page.getByTestId("decide-hide").click();
    const dialog = page.getByTestId("decision-dialog");
    await expect(dialog).toContainText("Raison écrite (obligatoire)");
    await expect(page.getByTestId("decision-confirm")).toBeDisabled();
    await page.getByTestId("decision-reason").fill("abc");
    await expect(dialog).toContainText("Au moins 5 caractères.");
    await expect(page.getByTestId("decision-confirm")).toBeDisabled();
    await page.getByTestId("ready-reason").last().click();
    await page.getByTestId("decision-confirm").click();
    await expect(page.getByText("Commentaire masqué").first()).toBeVisible();
    await expect(dialog).toHaveCount(0);

    // the decision is in the history; restoring it there
    await page.goto(`/moderation/market?status=actioned&type=pcomment&t=pcomment&id=${id}`);
    const kase = page.getByTestId("report-case");
    await expect(kase).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("case-body")).toContainText(mark);
    await expect(kase).toContainText("Masqué");
    await expect(page.getByTestId("decide-hide")).toHaveCount(0);
    await page.getByTestId("decide-restore").click();
    await expect(page.getByTestId("decision-dialog")).toContainText("Raison écrite (facultative)");
    await page.getByTestId("decision-confirm").click();
    await expect(page.getByText("Commentaire rétabli").first()).toBeVisible();
  } finally {
    // the author takes the test comment away again (idempotent)
    await request.delete(`${API_ORIGIN}/api/v1/market/comments/${id}`, {
      headers: { Authorization: `Bearer ${author}` },
    });
  }
});

test("products to check: the queue, one product, each decision to its confirmation", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/market");
  await page.getByTestId("mod-sub-products").click();
  await expect(page).toHaveURL(/[?&]part=products/);
  const row = page.getByTestId("review-row").first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("review-total")).toContainText(/en attente|affichés/);
  await row.click();
  await expect(page).toHaveURL(/[?&]part=products&id=[0-9a-f-]{36}/);
  const kase = page.getByTestId("review-case");
  await expect(kase).toBeVisible();
  await expect(page.getByTestId("review-sheet")).toBeVisible();
  await expect(page.getByTestId("review-store")).toBeVisible();
  const name = await kase.locator("h2").first().innerText();

  // approving: the note is optional
  await page.getByTestId("decide-approve").click();
  await expect(page.getByTestId("decision-dialog")).toContainText("Approuver ce produit");
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await page.getByTestId("decision-dialog").getByRole("button", { name: "Annuler" }).click();

  // refusing: the store reads the reason, so it is required
  await page.getByTestId("decide-refuse").click();
  const dialog = page.getByTestId("decision-dialog");
  await expect(dialog).toContainText("Raison écrite (obligatoire)");
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  await page.getByTestId("decision-reason").fill("ok");
  await expect(dialog).toContainText("Au moins 3 caractères.");
  await page.getByTestId("ready-reason").first().click();
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await dialog.getByRole("button", { name: "Annuler" }).click();

  // taking it down: cannot be undone, said before anything is sent
  await page.getByTestId("decide-takeDown").click();
  await expect(page.getByTestId("decision-dialog")).toContainText("ne peut pas être annulée");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("decision-dialog")).toHaveCount(0);

  // the link opens the same product
  await page.reload();
  await expect(page.getByTestId("review-case").locator("h2").first()).toHaveText(name);
  await expectNoLabels(page);
});

test("keys: ? lists the shortcuts, J and Enter open a case", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/market");
  await expect(page.getByTestId("report-row").first()).toBeVisible({ timeout: 20_000 });
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("?");
  await expect(page.getByTestId("shortcuts-dialog")).toContainText("Raccourcis clavier");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("shortcuts-dialog")).toHaveCount(0);
  await page.keyboard.press("j");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?&]t=(product|pcomment)&id=/);
  await expect(page.getByTestId("report-case")).toBeVisible();
});
