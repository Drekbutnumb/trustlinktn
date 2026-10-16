/**
 * The footer pages of the drawings home, orders and post ("Règles des litiges", "Confidentialité",
 * "Aide"; decisions "The holes' product decisions"), against the real backend and the demo seed:
 * the dispute rules read their deadlines from `GET /reference` (settings), privacy says who sees
 * what, help shows the help topics; the footer lines lead there. Words are the app's French messages.
 */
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

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("'Règles des litiges': the turns, the three public states, outcomes and appeals, numbers from the settings", async ({
  page,
  request,
}) => {
  const ref = await (await request.get(`${API_ORIGIN}/api/v1/reference`)).json();
  const limits = ref.limits as Record<string, number>;

  await page.goto("/rules");
  const rules = page.getByTestId("info-rules");
  await expect(page.getByRole("heading", { level: 1, name: "Règles des litiges" })).toBeVisible();
  await expect(page.getByTestId("info-demo")).toContainText("Projet de fin d'études");

  const states = page.getByTestId("rules-states");
  await expect(states.locator("[data-state]")).toHaveCount(3);
  await expect(states).toContainText("Non vérifié");
  await expect(states).toContainText("Revue finale");
  await expect(states).toContainText("Vérifié par un modérateur");

  // every number is the platform's setting, never the page's own
  if (typeof limits.appeal_window_days === "number")
    await expect(rules).toContainText(`faire appel pendant ${limits.appeal_window_days} jour`);
  if (typeof limits.thread_turn_window_days === "number")
    await expect(rules).toContainText(`qui a ${limits.thread_turn_window_days} jour`);
  if (typeof limits.thread_max_rounds_per_side === "number")
    await expect(rules).toContainText(`au plus ${limits.thread_max_rounds_per_side} réponse`);

  // the outcomes are the reference's, grouped by who sets them
  await expect(page.getByTestId("rules-outcomes")).toContainText("D'un commun accord");
  await expect(page.getByTestId("rules-outcomes")).toContainText("Par un modérateur");
  await expectNoLabels(page);
});

test("'Confidentialité': who sees what, row by row", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Confidentialité" })).toBeVisible();
  const rows = page.getByTestId("privacy-rows");
  await expect(rows.locator('[data-row="originals"]')).toContainText("Personne d'autre, jamais.");
  await expect(rows.locator('[data-row="phone"]')).toContainText("avec votre accord");
  await expect(rows.locator('[data-row="buyerReport"]')).toContainText("filigrané");
  await expect(rows.locator('[data-row="storeFacts"]')).toContainText(
    "La boutique ne peut ni la modifier",
  );
  await expectNoLabels(page);
});

test("'Aide' is public: the help topics, and how to reach a moderator", async ({ page }) => {
  await page.goto("/help");
  await expect(page.getByRole("heading", { level: 1, name: "Aide" })).toBeVisible();
  await expect(page.getByTestId("help-section")).toBeVisible();
  // the page's own way to a moderator (the header has its own "Se connecter" too)
  await expect(page.getByRole("main").getByRole("link", { name: "Se connecter" })).toBeVisible();
});

test("the footer lines lead to the pages; signed in, 'Aide' opens Paramètres › Aide", async ({
  page,
  request,
}, testInfo) => {
  // the landing's footer (the public site)
  await page.goto("/");
  await page.getByTestId("footer-links").getByRole("link", { name: "Règles des litiges" }).click();
  await expect(page).toHaveURL(/\/rules$/);
  await expect(page.getByTestId("info-rules")).toBeVisible();

  // the right column of the app pages (hidden below 1181px)
  test.skip(testInfo.project.name !== "chromium", "the right column is a desktop column");
  await page.getByRole("link", { name: "Confidentialité ›" }).click();
  await expect(page).toHaveURL(/\/privacy$/);

  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/home");
  const line = page.getByTestId("fact-links").first();
  await expect(line.getByRole("link", { name: "Aide" })).toHaveAttribute("href", "/settings/help");
  await line.getByRole("link", { name: "Confidentialité" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
});
