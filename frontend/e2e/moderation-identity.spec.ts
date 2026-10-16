/**
 * "Modération › Identités" and "Modération › Rapports acheteurs", against the real backend and the
 * demo seed (app/demo/moderation.py: three links read in Ines's Bijoux Lina chat wait next to the
 * photo matches; Vitrine Express, sami.v, is flagged for 28 buyer checks without an order). Other
 * specs share the database: every test reads what the page lists instead of expecting one exact
 * item, and the seeded suggestions and flags only open their dialogs, which are cancelled. The
 * only real decisions are taken on what the test makes itself: a link from a seeded store to a
 * new invented number (then removed again), and the trace of a buyer report the test's own check
 * shows. Words are the app's French messages.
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

/** A bearer for a persona, through the dev tools. */
async function bearer(request: APIRequestContext, key: string): Promise<Record<string, string>> {
  const login = await request.post(`${API_ORIGIN}/api/v1/dev/login-as`, { data: { key } });
  expect(login.status(), await login.text()).toBe(200);
  const { access_token } = (await login.json()) as { access_token: string };
  return { Authorization: `Bearer ${access_token}` };
}

/** A new invented number for this run (never a persona's). */
function inventedNumber(): string {
  const tail = String(Date.now() % 1_000_000).padStart(6, "0");
  return `+216 28 ${tail.slice(0, 3)} ${tail.slice(3)}`;
}

test.describe("Identités", () => {
  test("the suggestions queue opens a suggestion with both ends and asks for a reason", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/identity");
    await expect(page.getByTestId("mod-tab-identity")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("mod-sub-suggestions")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("queue-row").first()).toBeVisible();

    // The reason chips: the links read in a claimant's evidence are one of them.
    await page.getByTestId("filter-found_in_evidence").click();
    const kase = page.getByTestId("suggestion-case");
    await expect(kase).toBeVisible();
    await expect(kase.getByTestId("member-card")).toHaveCount(2);
    await expect(kase.getByTestId("edge-status")).toContainText("En attente");
    await expect(kase.getByTestId("suggestion-claim")).toContainText("Ouvrir la réclamation");
    await expect(page.getByTestId("shortcuts")).toContainText("confirmer");

    // Confirm (key C): nothing written, too short, then a ready reason; cancelled.
    await page.keyboard.press("c");
    const dialog = page.getByTestId("identity-dialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByTestId("decision-confirm");
    await expect(confirm).toBeDisabled();
    await dialog.getByTestId("decision-reason").fill("abc");
    await expect(dialog).toContainText("Au moins 5 caractères");
    await dialog.getByTestId("ready-reason-sameNumber").click();
    await expect(confirm).toBeEnabled();
    await expect(dialog.getByTestId("decision-effect")).toContainText("recalculés");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await expectNoLabels(page);
  });

  test("a group opens from a suggestion, with its numbers in full and its history", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/identity");
    await page.getByTestId("filter-found_in_evidence").click();
    await page.getByTestId("suggestion-case").getByTestId("open-group").first().click();
    await expect(page).toHaveURL(/part=groups&cluster=/);
    const view = page.getByTestId("cluster-view");
    await expect(view).toBeVisible();
    await expect(view).toContainText("enregistrée dans le journal");
    await expect(view.getByTestId("members").getByTestId("member-card").first()).toBeVisible();
    await expect(view.getByTestId("waiting-links").getByTestId("edge-row").first()).toBeVisible();
    await expect(view.getByTestId("history")).toBeVisible();
    await expectNoLabels(page);
  });

  test("link a seeded store to a new number, then remove the link: the group splits", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    const number = inventedNumber();
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/identity?part=groups");
    await page.getByTestId("identity-search").fill("@chic.store.demo");
    await page.getByTestId("identity-search-go").click();
    await expect(page).toHaveURL(/cluster=/);
    const view = page.getByTestId("cluster-view");
    await expect(view).toBeVisible();
    const before = await view.getByTestId("members").getByTestId("member-card").count();

    await view.getByTestId("link-open").click();
    const link = page.getByTestId("link-dialog");
    await expect(link.getByTestId("link-confirm")).toBeDisabled();
    await link.getByTestId("link-value").fill(number);
    await link.getByTestId("link-reason").fill("Numéro écrit dans la bio de la page (test e2e).");
    await expect(link.getByTestId("link-confirm")).toBeEnabled();
    await link.getByTestId("link-confirm").click();
    await expect(link).toBeHidden();
    await expect(view.getByTestId("members").getByTestId("member-card")).toHaveCount(before + 1);
    const digits = number.replace(/\D/g, "");
    await expect(view.getByTestId("members")).toContainText(digits);

    // Remove that link again (the newest live link is the one just made).
    const row = view
      .getByTestId("live-links")
      .getByTestId("edge-row")
      .filter({ hasText: "Lié par" });
    await row.first().getByTestId("edge-remove").click();
    const dialog = page.getByTestId("identity-dialog");
    await dialog.getByTestId("ready-reason-wrongLink").click();
    await dialog.getByTestId("decision-confirm").click();
    await expect(dialog).toBeHidden();
    await expect(view.getByTestId("members").getByTestId("member-card")).toHaveCount(before);
    await expect(view.getByTestId("removed-links")).toContainText("Retiré par");
  });

  test("the search never puts a number in the address", async ({ page, request }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/identity?part=groups");
    await page.getByTestId("identity-search").fill(demo.numbers.buyerWithRefusals);
    await page.getByTestId("identity-search-go").click();
    await expect(page.getByTestId("cluster-view")).toBeVisible();
    expect(page.url()).not.toContain(demo.numbers.buyerWithRefusalsDigits);
  });
});

test.describe("Rapports acheteurs", () => {
  test("the nightly flags list a store whose checks far exceed its orders", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/buyer-reports");
    await expect(page.getByTestId("mod-tab-buyerReports")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("flags-rule")).toContainText("rapports acheteurs");
    const row = page.getByTestId("queue-row").filter({ hasText: "vitrine.express.demo" });
    await expect(row).toBeVisible();
    await row.click();
    const kase = page.getByTestId("flag-case");
    await expect(kase.getByTestId("checked-by")).toHaveText("sami.v");
    await expect(kase.getByTestId("tile-orders")).toContainText("0");

    await kase.getByTestId("flag-revoke").click();
    const dialog = page.getByTestId("buyer-reports-revoke-dialog");
    await expect(dialog.getByTestId("decision-effect")).toContainText("peut faire appel");
    await expect(dialog.getByTestId("decision-confirm")).toBeDisabled();
    await dialog.getByTestId("ready-reason-checksNoOrders").click();
    await expect(dialog.getByTestId("decision-confirm")).toBeEnabled();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await expectNoLabels(page);
  });

  test("a buyer report's code traces back to the store that read it", async ({ page, request }) => {
    await requireDevTools(request);
    // The test's own check: a verified store reads a buyer's report (its code is logged).
    const store = await bearer(request, demo.personas.verifiedStoreOwner);
    const check = await request.post(`${API_ORIGIN}/api/v1/lookup/phone`, {
      headers: store,
      data: { phone: demo.numbers.buyerWithRefusals },
    });
    expect(check.status(), await check.text()).toBe(200);
    const { buyer_report } = (await check.json()) as { buyer_report: { watermark: string } | null };
    test.skip(!buyer_report, "the demo store cannot read buyer reports now");

    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/buyer-reports?part=trace");
    await page.getByTestId("trace-code").fill("0000 0000");
    await page.getByTestId("trace-go").click();
    await expect(page.getByTestId("trace-none")).toBeVisible();

    await page.getByTestId("trace-code").fill(buyer_report!.watermark.toLowerCase());
    await page.getByTestId("trace-go").click();
    const result = page.getByTestId("trace-result");
    await expect(result).toBeVisible();
    await expect(result.getByTestId("checked-store")).toBeVisible();
    await expect(result.getByTestId("trace-number")).toContainText("107");
    expect(page.url()).not.toContain(buyer_report!.watermark);
    await expect(result.getByTestId("trace-revoke")).toBeVisible();
    await expectNoLabels(page);
  });
});
