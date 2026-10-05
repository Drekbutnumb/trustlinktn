/**
 * Vérifier (docs/design/verify-desktop.dc.html, build map section 4), against the real backend and the
 * demo seed: a store's report (public, `?q=` opens it), a number's report (private: an account), and
 * the reader's own checks. Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a guest checks a store: the report, its state, facts only", async ({ page }) => {
  await page.goto("/check");
  await expect(page.getByRole("heading", { level: 1, name: "Vérifier" })).toBeVisible();
  await page.getByRole("button", { name: "une boutique", exact: true }).click();
  const report = page.getByTestId("store-report");
  await expect(report).toBeVisible();
  await expect(report.getByText("EN BREF")).toBeVisible();
  await expect(report.getByTestId("report-tier")).toBeVisible();
  const text = (await report.innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|voleur/);
});

test("a store link in the address opens its report; 'Pourquoi ce niveau' shows the rule", async ({
  page,
}) => {
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.resolved)}`);
  const report = page.getByTestId("store-report");
  await expect(report).toBeVisible();
  await report.getByRole("button", { name: "Pourquoi ce niveau" }).click();
  await expect(report.getByText("RÈGLE")).toBeVisible();
});

test("a number needs an account and never travels in the address", async ({ page }) => {
  await page.goto("/check");
  await page.getByRole("button", { name: "un numéro", exact: true }).click();
  await expect(page.getByTestId("phone-gate")).toBeVisible();
  expect(page.url()).not.toMatch(/216|\d{8}/);
});

test("a signed-in buyer checks a number privately", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_amira");
  await page.goto("/check");
  await page.getByRole("button", { name: "un numéro", exact: true }).click();
  await expect(page.getByTestId("phone-report")).toContainText("Rapport privé");
});
