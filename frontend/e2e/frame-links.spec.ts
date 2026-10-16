/**
 * The frame's links that used to open the 404 page (holes 2026-10-16, package
 * "frame-links-notifications"), against the real backend and the demo seed:
 *
 * - "Communautés" (`/communities`) sends on to the communities view of the home;
 * - "Livraison" (`/delivery`): the delivery companies with their published facts, one company's
 *   view (`?company=`), "Signaler cette société"; never an agent;
 * - "Voir toutes les notifications" (`/notifications`): every notification by day, read one,
 *   "Tout marquer comme lu", "Charger plus".
 */
import {
  API_ORIGIN,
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

/** The demo's fictional delivery company (backend/app/demo/seed.py). */
const DEMO_COMPANY = "colisexpress";

test("'Communautés' opens the communities view of the home, the subject kept", async ({ page }) => {
  await page.goto("/communities?subject=livraison");
  await expect(page).toHaveURL(/\/home\?feed=community&subject=livraison$/);
  await expect(page.getByRole("heading", { level: 1, name: "Accueil" })).toBeVisible();

  await page.goto("/en/communities");
  await expect(page).toHaveURL(/\/en\/home\?feed=community$/);
});

test("'Livraison' lists the companies with their facts, in name order", async ({
  page,
  request,
}) => {
  const answer = await request.get(`${API_ORIGIN}/api/v1/lookup/carriers`);
  expect(answer.ok()).toBe(true);
  const companies = (await answer.json()) as {
    code: string;
    name: string;
    claims: { reviewed_total: number };
  }[];

  await page.goto("/delivery");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("sociétés de livraison");
  const list = page.getByTestId("delivery-companies");
  await expect(list.getByRole("listitem")).toHaveCount(companies.length);
  const names = [...companies].map((c) => c.name).sort((a, b) => a.localeCompare(b, "fr"));
  await expect(list.getByRole("heading", { level: 2 })).toHaveText(names);
  // a card's pill says the reviewed count itself (the tier's name, which counts only the open
  // reports of independent buyers, is never printed beside it)
  const demo = companies.find((c) => c.code === DEMO_COMPANY);
  const reviewed = demo?.claims.reviewed_total ?? 0;
  if (reviewed > 0) {
    await expect(
      list.locator(`[data-company="${DEMO_COMPANY}"]`).getByTestId("delivery-claims-pill"),
    ).toContainText(`${reviewed} signalement`);
  }
  // companies only: no agent, no phone number on the page
  await expect(page.getByText(/\+216/)).toHaveCount(0);
  await expectNoLabels(page);
});

test("one company: its claims, its deliveries and its public disputes", async ({ page }) => {
  await page.goto("/delivery");
  const card = page.getByTestId("delivery-companies").locator(`[data-company="${DEMO_COMPANY}"]`);
  const pill = (await card.getByTestId("delivery-claims-pill").textContent()) ?? "";
  await card.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/delivery\\?company=${DEMO_COMPANY}$`));
  const view = page.getByTestId("delivery-company");
  await expect(view.getByRole("heading", { level: 1 })).toHaveText("ColisExpress");
  await expect(view.getByRole("heading", { name: "Signalements" })).toBeVisible();
  // the page counts what the card's pill said
  const reviewed = /^(\d+) signalements? examinés?/.exec(pill)?.[1];
  if (reviewed) {
    await expect(view.getByTestId("delivery-claims-counts").locator("dd").first()).toHaveText(
      reviewed,
    );
  }
  await expect(view.getByRole("heading", { name: "Livraisons" })).toBeVisible();
  await expect(view.getByRole("heading", { name: "Litiges publics" })).toBeVisible();
  await expect(view.getByRole("link", { name: "Signaler cette société" })).toHaveAttribute(
    "href",
    "/disputes/new?about=company",
  );
  // a public dispute opens its thread by case number; the buyer is the anonymous "Acheteur"
  const disputes = view.getByTestId("delivery-disputes");
  if (await disputes.count()) {
    await expect(disputes.getByRole("link").first()).toHaveAttribute("href", /^\/disputes\/TL-/);
  }
  await expectNoLabels(page);

  await view.getByRole("link", { name: "Toutes les sociétés" }).click();
  await expect(page).toHaveURL(/\/delivery$/);
});

test("an unknown company says so, with the way back", async ({ page }) => {
  await page.goto("/delivery?company=nowhere");
  await expect(page.getByText("Cette société n'est pas dans la liste")).toBeVisible();
  await expect(page.getByRole("link", { name: "Toutes les sociétés" })).toBeVisible();
});

test("'Voir toutes les notifications' opens every notification, by day", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_amira");
  await page.goto("/home");
  const isPhone = (page.viewportSize()?.width ?? 1440) < 640;
  test.skip(isPhone, "the bell sits in the title row on a desktop");
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await page.getByRole("link", { name: "Voir toutes les notifications" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();

  const list = page.getByTestId("notifications-page");
  // a day heading per group, then the rows: none reads the "Mise à jour." of an unknown kind
  await expect(list.getByRole("heading", { level: 2 }).first()).toBeVisible();
  await expect(list.getByText("Mise à jour.")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Choisir ce que je reçois" })).toHaveAttribute(
    "href",
    "/settings/notifications",
  );
  const markAll = page.getByRole("button", { name: "Tout marquer comme lu" });
  if (await markAll.count()) {
    await markAll.click();
    await expect(page.getByText("Tout est lu.")).toBeVisible();
    await expect(list.getByRole("img", { name: "non lue" })).toHaveCount(0);
  }
  await expectNoLabels(page);
});

test("a guest asking for the notifications is sent to sign in", async ({ page }) => {
  await page.goto("/notifications");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fnotifications/);
});
