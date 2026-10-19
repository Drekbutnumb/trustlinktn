/**
 * The pages behind the links the backend sends (src/features/public-links; no drawing, docs/HANDOFF.md
 * 3c), against the real backend and the demo seed: the e-mail confirmation link, a shared store
 * report, Chic Store's trust card (demo-script step 3), its receipt (step 8) and the WhatsApp order
 * link. Nothing here changes the demo: the order link is only read, and a move made with the wrong
 * account is refused. Words are the app's French messages.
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

test.beforeEach(({ backend }) => {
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

/** Chic Store's trust card and receipt, read from its owner's own lists. */
async function chicLinks(request: APIRequestContext) {
  const token = await tokenOf(request, demo.personas.verifiedStoreOwner);
  const headers = { Authorization: `Bearer ${token}` };
  const cards = (await (
    await request.get(`${API_ORIGIN}/api/v1/stores/cards`, { headers })
  ).json()) as { slug: string }[];
  const orders = (await (await request.get(`${API_ORIGIN}/api/v1/orders`, { headers })).json()) as {
    receipt_number: string | null;
  }[];
  return {
    slug: cards[0]?.slug ?? null,
    receipt: orders.find((o) => o.receipt_number)?.receipt_number ?? null,
  };
}

test("the e-mail link: a dead or cut link says so and offers the sign-in", async ({ page }) => {
  await page.goto(`/verify-email?token=${"x".repeat(32)}`);
  await expect(page.getByRole("heading", { name: "Ce lien ne marche plus" })).toBeVisible();
  await expect(page.getByTestId("email-sign-in")).toHaveAttribute(
    "href",
    `/sign-in?next=${encodeURIComponent("/verify-email")}`,
  );
  await page.goto("/verify-email");
  await expect(page.getByRole("heading", { name: "Ce lien est incomplet" })).toBeVisible();
});

test("a shared store report opens its neutral preview", async ({ page, request }) => {
  const res = await request.post(`${API_ORIGIN}/api/v1/lookup/store/share`, {
    data: { q: demo.stores.resolved },
    headers: { "X-Client-Type": "web" },
  });
  expect(res.ok(), `share: ${res.status()}`).toBeTruthy();
  const { url } = (await res.json()) as { url: string };
  const path = new URL(url).pathname;
  expect(path).toMatch(/^\/check\/s\/[a-z0-9]+$/);

  await page.goto(path);
  const report = page.getByTestId("shared-report");
  await expect(report.getByTestId("link-store")).toContainText("chic.store.demo");
  await expect(report.getByTestId("link-tier")).toBeVisible();
  await expect(report.getByTestId("shared-count-confirmed_orders")).toBeVisible();
  await expect(report.getByTestId("shared-full")).toHaveAttribute("href", /\/check\?q=/);
  await expectNoLabels(page);

  await page.goto("/check/s/zzzz9999");
  await expect(page.getByTestId("link-gone")).toContainText("Ce lien ne marche plus");
});

test("the trust card shows live facts and answers 'is it really them'", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const { slug } = await chicLinks(request);
  expect(slug, "the demo seed gives Chic Store a trust card").toBeTruthy();

  await page.goto(`/c/${slug}`);
  await expect(page.getByTestId("card-sheet")).toContainText("chic.store.demo");
  await expect(page.getByTestId("card-claims").getByTestId("link-tier")).toBeVisible();
  // the store's name once: the title (the record shows its page, not the name again)
  await expect(page.getByRole("heading", { level: 1 })).toContainText("chic.store.demo");
  await expect(page.getByTestId("link-store")).toHaveCount(0);
  await expect(page.getByTestId("card-qr")).toBeVisible();
  await expect(page.getByTestId("card-story")).toHaveAttribute("href", /story\.png$/);
  await expect(page.locator("body")).not.toContainText(/certifi/i);
  await expectNoLabels(page);

  const input = page.getByTestId("card-check-input");
  await input.fill("50 610 201");
  await page.getByTestId("card-check-go").click();
  await expect(page.getByTestId("card-check-noMatch")).toBeVisible();
  await input.fill("98 100 300");
  await page.getByTestId("card-check-go").click();
  await expect(page.getByTestId("card-check-match")).toBeVisible();
  await input.fill("98 100 200");
  await page.getByTestId("card-check-go").click();
  await expect(page.getByTestId("card-check-noMatch")).toBeVisible();
  // the number never travels in the URL
  expect(page.url()).not.toMatch(/98(?:%20|\+|\s)?100/);

  await page.goto("/c/no-such-card");
  await expect(page.getByTestId("link-gone")).toContainText("Cette carte n'est plus active");
});

test("a receipt's QR code opens the receipt check", async ({ page, request }) => {
  await requireDevTools(request);
  const { receipt } = await chicLinks(request);
  expect(receipt, "the demo seed issues a receipt for a Chic order").toBeTruthy();

  await page.goto(`/r/${encodeURIComponent(receipt!)}`);
  const ticket = page.getByTestId("receipt-valid");
  await expect(ticket).toContainText(receipt!);
  await expect(ticket).toContainText("Ce reçu existe dans le registre de TrustLinkTN.");
  await expect(ticket).toContainText("chic.store.demo");
  await expect(page.getByTestId("receipt-total")).toContainText("DT");
  await expect(page.getByTestId("receipt-store")).toHaveAttribute("href", /\/check\?q=/);

  await page.goto("/r/NO-SUCH-RECEIPT");
  await expect(page.getByTestId("receipt-invalid")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Aucun reçu avec ce numéro" })).toBeVisible();
});

test("the WhatsApp order link shows the order and keeps its moves behind the sign-in", async ({
  page,
  request,
}) => {
  // Ines's order from Tech Monastir's order book (backend/app/demo/conversations.py), delivered.
  const LINK = "/o/demo-ines_book";
  await page.goto(LINK);
  const ticket = page.getByTestId("order-ticket");
  await expect(ticket).toContainText(/ORD-[A-Z0-9]+/);
  await expect(page.getByTestId("order-total")).toContainText("DT");
  await expect(page.getByTestId("order-status")).toContainText("Livrée");
  await expectNoLabels(page);

  const received = page.getByTestId("order-move-received");
  if ((await received.count()) > 0) {
    // a guest goes to the sign-in, and comes back to the same link with the move
    await received.click();
    await page.waitForURL(/\/sign-in\?next=/);
    expect(decodeURIComponent(page.url())).toContain(`${LINK}?do=received`);

    // signed in with another number: the move is refused, nothing changes
    await requireDevTools(request);
    await signInAs(page, demo.personas.buyer);
    await page.goto(LINK);
    await page.getByTestId("order-move-received").click();
    await expect(page.getByTestId("order-error-not_the_buyer")).toBeVisible();
    await expect(page.getByTestId("order-switch")).toBeVisible();
  }

  await page.goto("/o/no-such-token");
  await expect(page.getByTestId("link-gone")).toContainText("Ce lien ne marche plus");
});
