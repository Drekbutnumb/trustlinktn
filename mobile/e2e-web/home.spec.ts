/**
 * Accueil (the website's home, both feeds): a guest and a signed-in buyer see the public disputes, the
 * tabs (Récents / En cours / Résolus, "Pour vous" when signed in) and the platform chips filter them,
 * and a card opens its thread at /disputes/<case> with its public state. The feed is compared with
 * `GET /public/disputes` (same filter, same moment), never with a copy of the seed.
 */
import { API, demo, expectNoLabels, requireDevTools, signInAs } from "./helpers";
import { expect, test, type APIRequestContext, type Locator, type Page } from "./pw";

type Tab = "latest" | "open" | "resolved";
const TAB_LABEL: Record<Tab, string> = { latest: "Récents", open: "En cours", resolved: "Résolus" };
const TAB_TITLE: Record<Tab, string> = {
  latest: "Litiges publics · les plus récents",
  open: "Litiges publics · en cours",
  resolved: "Litiges publics · résolus",
};
/** The card's state chip -> the thread's state band (the evidence state, never a verdict). */
const STATE_ON_PAGE: Record<string, string> = {
  "Non vérifié": "Non vérifié",
  "Revue finale": "Revue finale",
  Vérifié: "Vérifié par un modérateur",
};

async function apiCases(request: APIRequestContext, query: string): Promise<string[]> {
  const res = await request.get(`${API}/api/v1/public/disputes?limit=12&${query}`);
  expect(res.ok()).toBe(true);
  const { items } = (await res.json()) as { items: { case_number: string }[] };
  return items.map((i) => i.case_number);
}

/** The case numbers of the cards on screen, in order ("Litige TL-2026-0239" is each card's label). */
async function shownCases(page: Page): Promise<string[]> {
  const labels = await page
    .getByTestId("feed-card")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
  return labels.map((l) => l.replace(/^Litige /, ""));
}

function feedTab(page: Page, tab: Tab): Locator {
  return page.getByTestId("feed-tabs").getByRole("button", { name: TAB_LABEL[tab], exact: true });
}

/**
 * The feed shows the tab's newest disputes, in the API's order: its first three cards are three
 * consecutive items of `GET /public/disputes` with the same filter (consecutive, not necessarily the
 * first: another run may publish a dispute between the screen's load and this read).
 */
async function expectFeed(page: Page, request: APIRequestContext, tab: Tab, query = "") {
  const head = page.getByTestId("feed-head");
  await expect(head).toContainText(TAB_TITLE[tab]);
  await expect(head).not.toContainText("chargement…");
  await expect
    .poll(async () => {
      const expected = await apiCases(request, `tab=${tab}${query}`);
      const shown = (await shownCases(page)).slice(0, 3);
      if (expected.length === 0 || shown.length === 0) return false;
      const at = expected.indexOf(shown[0]);
      return at >= 0 && shown.every((c, i) => expected[at + i] === c || at + i >= expected.length);
    }, `the feed of tab=${tab}${query} follows GET /public/disputes`)
    .toBe(true);
}

/** Opens the first card through its "Ouvrir"; the thread shows the same state as the card. */
async function openFirstCard(page: Page, via: "open" | "card") {
  const card = page.getByTestId("feed-card").first();
  const caseNumber = ((await card.getAttribute("aria-label")) ?? "").replace(/^Litige /, "");
  expect(caseNumber).toMatch(/^TL-\d{4}-\d{4}$/);
  const cardState = (await card.getByTestId("feed-card-state").innerText()).trim();
  if (via === "open") await card.getByRole("button", { name: "Ouvrir", exact: true }).click();
  else await card.click({ position: { x: 40, y: 12 } });
  await expect(page).toHaveURL(new RegExp(`/disputes/${caseNumber}$`));
  await expect(page.getByTestId("dispute-page")).toBeVisible();
  await expect(page.getByTestId("dispute-state")).toContainText(
    STATE_ON_PAGE[cardState] ?? cardState,
  );
  const thread = page.getByTestId("dispute-thread");
  await expect(thread).toBeVisible();
  await expect(thread.getByTestId("dispute-entry-buyer")).toBeVisible();
  // the buyer is the anonymous "Acheteur"; the public page says the copy is masked
  await expect(thread.getByTestId("dispute-entry-buyer")).toContainText("Acheteur");
  await expect(page.getByTestId("dispute-page")).toContainText(
    `${caseNumber} · version publique, masquée`,
  );
  await expectNoLabels(page);
  return caseNumber;
}

test("a guest: the feed of public disputes, its tabs and chips, a card opens its thread", async ({
  page,
  request,
}) => {
  await page.goto("/home");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("home-sign-in")).toBeVisible();
  await expect(page.getByTestId("feed-card").first()).toBeVisible();
  // a guest has no "Pour vous"
  await expect(
    page.getByTestId("feed-tabs").getByRole("button", { name: "Pour vous" }),
  ).toHaveCount(0);
  await expectFeed(page, request, "latest");

  for (const tab of ["open", "resolved", "latest"] as const) {
    await feedTab(page, tab).click();
    await expectFeed(page, request, tab);
  }

  // a platform chip keeps the cards of that platform only
  await page.getByRole("button", { name: "Instagram", exact: true }).click();
  await expectFeed(page, request, "latest", "&platform=instagram");
  for (const card of await page.getByTestId("feed-card").all()) {
    await expect(card).toContainText("Instagram");
  }
  await page.getByRole("button", { name: "Tout", exact: true }).click();
  await expectFeed(page, request, "latest");

  await openFirstCard(page, "open");
  // a guest reads freely; following needs an account
  await expect(page.getByTestId("dispute-follow")).toHaveCount(0);
  await page.getByTestId("dispute-back").click();
  await expect(page).toHaveURL(/\/home$/);
});

test("a buyer: 'Pour vous' is there, the tabs filter, tapping a card opens the thread", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/home");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("home-sign-in")).toHaveCount(0);
  await expect(
    page.getByTestId("feed-tabs").getByRole("button", { name: "Pour vous" }),
  ).toBeVisible();
  await expect(page.getByTestId("feed-card").first()).toBeVisible();

  await feedTab(page, "resolved").click();
  await expectFeed(page, request, "resolved");
  const caseNumber = await openFirstCard(page, "card");
  // signed in: the band offers to follow it
  await expect(page.getByTestId("dispute-band").getByTestId("dispute-follow")).toBeVisible();
  expect(caseNumber).toBeTruthy();
});
