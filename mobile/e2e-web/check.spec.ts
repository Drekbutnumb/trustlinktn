import fr from "../src/shared/messages/fr.json";
import { API, demo, expectNoLabelsIn, requireDevTools, signInAs } from "./helpers";
import { expect, test, type APIRequestContext, type Page } from "./pw";

const TIERS = fr.tiers as Record<string, { label: string }>;

async function tierOf(request: APIRequestContext, url: string): Promise<string> {
  const res = await request.post(`${API}/api/v1/lookup/store`, {
    data: { url },
    headers: { "X-Client-Type": "app" },
  });
  expect(res.ok(), `POST /lookup/store ${url}: ${res.status()}`).toBe(true);
  return ((await res.json()) as { claims_by_buyers: { tier: string } }).claims_by_buyers.tier;
}

async function check(page: Page, value: string) {
  const again = page.getByTestId("verify-new-scan");
  if (await again.isVisible()) await again.click();
  const box = page.getByTestId("verify-input");
  await box.fill("");
  await box.pressSequentially(value);
  await page.getByTestId("verify-run").click();
}

async function expectStoreReport(page: Page, request: APIRequestContext, link: string) {
  await check(page, link);
  const report = page.getByTestId("store-report");
  await expect(report).toBeVisible();
  const tier = await tierOf(request, link);
  await expect(report.getByTestId("report-tier")).toHaveText(TIERS[tier].label);
  await expect(report.getByTestId("report-brief")).toContainText("Vous décidez.");
  await expect(report.getByTestId("report-reports")).toBeVisible();
  await report.getByTestId("report-why").click();
  await expect(report).toContainText("RÈGLE");
  await report.getByTestId("report-why").click();
  await expect(report).not.toContainText("RÈGLE");
  await expectNoLabelsIn(report);
  return tier;
}

test("a guest checks a store link: the report and its tier; a number asks for an account", async ({
  page,
  request,
}) => {
  await page.goto("/check");
  await expect(page.getByTestId("verify-screen")).toBeVisible();

  const tier = await expectStoreReport(page, request, demo.stores.corroborated);
  expect(tier).toBe("corroborated");
  await expect(page.getByTestId("store-report").getByTestId("report-row").first()).toBeVisible();
  await expect(page.getByTestId("verify-file")).toBeVisible();

  await check(page, "22123456");
  const gate = page.getByTestId("phone-gate");
  await expect(gate).toContainText("Un numéro se vérifie avec un compte");
  await expect(page.getByTestId("phone-report")).toHaveCount(0);
  expect(page.url()).not.toMatch(/22\D?123\D?456/);
  await gate.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcheck|\/sign-in\?next=\/check/);
});

test("a buyer: a store's tier, then a number's private report", async ({ page, request }) => {
  await requireDevTools(request);
  const buyers = ["buyer_salma", "buyer_karim", "buyer_ines", "buyer_mehdi"];
  let reported = false;
  for (const [i, buyer] of buyers.entries()) {
    await signInAs(page, buyer);
    await page.goto("/check");
    await expect(page.getByTestId("verify-screen")).toBeVisible();
    if (i === 0) {
      const answer = page.waitForResponse(
        (r) => r.url().includes("/api/v1/lookup/store") && r.request().method() === "POST",
      );
      const tier = await expectStoreReport(page, request, demo.stores.resolved);
      expect(tier).toBe("resolved");
      const viewer = ((await (await answer).json()) as { viewer?: { following: boolean } | null })
        .viewer;
      expect(viewer, "a signed-in reader gets her own follow state").toBeTruthy();
      await expect(page.getByTestId("report-follow")).toContainText(
        viewer!.following ? fr.verify.report.followed : fr.verify.report.follow,
      );
      await expect(page.getByTestId("report-brief")).toContainText(fr.verify.report.briefSub);
    }
    await check(page, "22 123 456");
    const report = page.getByTestId("phone-report");
    const refused = page.getByTestId("verify-error");
    await expect(report.or(refused).first()).toBeVisible();
    if (await refused.isVisible()) continue;
    await expect(report).toContainText(/\+216 •+456/);
    await expect(report).toContainText("Rapport privé · filigrané");
    await expect(page.getByTestId("phone-gate")).toHaveCount(0);
    expect(page.url()).not.toMatch(/22\D?123\D?456/);
    await expectNoLabelsIn(report);
    reported = true;
    break;
  }
  expect(reported, "every demo buyer used up today's number checks").toBe(true);
});
