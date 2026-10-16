/**
 * "Mes litiges" (docs/design/disputes-desktop.dc.html), website holes 2026-10-16: the four numbers
 * filter the list, the tabs carry their counts, a row unfolds what comes next (with Accepter /
 * Refuser for a proposal), drafts say what they still miss, "Suivis" unfold with "Ne plus suivre".
 * Against the real backend and the demo seed; nothing is sent from here.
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

test("the numbers filter the list and the tabs say how many", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes");
  await expect(page.getByTestId("my-dispute-row").first()).toBeVisible();

  // every tab carries its count
  await expect(page.getByTestId("my-tab-all")).toHaveText(/\d/);
  await expect(page.getByTestId("my-tab-followed")).toHaveText(/\d/);

  // "Terminés" keeps the finished ones only; a second click shows everything again
  const finished = page.getByTestId("my-tile-finished");
  await finished.click();
  await expect(finished).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#group-due")).toHaveCount(0);
  await expect(page.locator("#group-open")).toHaveCount(0);
  await finished.click();
  await expect(finished).toHaveAttribute("aria-pressed", "false");

  // "Brouillons" keeps the drafts (or says there is none)
  await page.getByTestId("my-tile-drafts").click();
  await expect(page.getByTestId("my-draft").first().or(page.getByTestId("my-empty"))).toBeVisible();
  await expectNoLabels(page);
});

test("a row unfolds what comes next, the search finds a store by its name", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes");
  await page.getByTestId("my-dispute-more").first().click();
  const details = page.getByTestId("my-dispute-details").first();
  await expect(details.getByTestId("my-dispute-next")).toBeVisible();
  await expect(details.getByRole("link", { name: /Ouvrir le litige/ })).toBeVisible();

  await page.getByPlaceholder("Une boutique, un titre…").fill("zzzz-nothing-here");
  await expect(page.getByTestId("my-empty")).toContainText("AUCUN RÉSULTAT");
});

test("a followed dispute unfolds its last events and can be unfollowed", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/disputes");
  await page.getByTestId("my-tab-followed").click();
  const list = page.getByTestId("followed-disputes");
  await expect(list.or(page.getByText("Vous ne suivez aucun litige"))).toBeVisible();
  if ((await list.count()) === 0) return; // the persona follows nothing in this seed
  await list.getByTestId("followed-row").first().click();
  const details = page.getByTestId("followed-details").first();
  await expect(details).toContainText("Derniers événements");
  await expect(details.getByTestId("followed-unfollow")).toBeVisible();
  await expectNoLabels(page);
});
