/**
 * Moderation › Communautés (src/features/mod-community), against the real backend and the demo
 * seed, as the demo moderator: the reported content queue (the AI flag on Promo Nabeul's post and
 * the member report on a TikTok comment), one case opened by the keyboard (the content as shown,
 * the rules check, the reports, the author, the decision bar), a decision dialog opened and
 * cancelled (nothing is decided: the seed stays as it is), the proposals and animateurs parts
 * (admin only: one line for a moderator) and the communities list. Words are the app's French
 * messages.
 */
import {
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("the reported content queue: filters with counts, oldest first", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  await expect(page.getByTestId("mod-tab-community")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("mod-sub-content")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("modc-status-open")).toHaveAttribute("aria-pressed", "true");
  const rows = page.getByTestId("modc-row");
  await expect(rows.first()).toBeVisible();
  await expect(page.getByTestId("modc-list")).toContainText("NIKE AIR 42");
  // the AI chip filters the AI flags only
  await page.getByTestId("modc-source-ai").click();
  await expect(page.getByTestId("modc-list")).toContainText("NIKE AIR 42");
  await expect(page.getByTestId("modc-list")).not.toContainText("Ziyarou page");
  await page.getByTestId("modc-source-all").click();
  await page.getByTestId("modc-type-comment").click();
  await expect(page.getByTestId("modc-list")).toContainText("Ziyarou page");
  await expectNoLabels(page);
});

test("J and Enter open a case: content, check, reports, author, decisions", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  await expect(page.getByTestId("modc-row").first()).toBeVisible();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("j");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?&]id=(post|comment)%3A|[?&]id=(post|comment):/);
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
});

test("a decision asks first, with ready reasons and a required reason", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  await page.getByTestId("modc-row").first().click();
  await expect(page.getByTestId("modc-case")).toBeVisible();
  await page.getByTestId("modc-decide-hide").click();
  const dialog = page.getByTestId("modc-dialog");
  await expect(dialog).toContainText("Masquer ce contenu ?");
  await expect(page.getByTestId("modc-confirm")).toBeDisabled();
  await page.getByTestId("modc-ready-spam").click();
  await expect(page.getByTestId("modc-reason")).toHaveValue(/Publicité/);
  await expect(page.getByTestId("modc-confirm")).toBeEnabled();
  // cancelled: the seed stays as it is
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(dialog).toBeHidden();
});

test("history: the decided content with its reason", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/community");
  await page.getByTestId("modc-status-actioned").click();
  await expect(page.getByTestId("modc-list")).toContainText("WhatsApp");
  await page.getByTestId("modc-row").first().click();
  await expect(page.getByTestId("modc-shown")).toContainText("Raison donnée");
  await expect(page.getByTestId("modc-history")).toContainText("Décidé le");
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
  await expect(page.getByTestId("modc-animateurs-denied")).toContainText(
    "Réservé aux administrateurs",
  );
});

test("a buyer cannot open the community moderation", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/moderation/community");
  await expect(page.getByTestId("moderation-denied")).toBeVisible();
});
