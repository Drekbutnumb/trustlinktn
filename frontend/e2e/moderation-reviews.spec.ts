/**
 * Moderation › Avis (/moderation/reviews), against the real backend and the demo seed, as the
 * moderator persona: the review photos waiting for a check (a grid, the opened photo with its
 * zones, the large view, the hide confirmation that needs a written reason), the ratings proved by
 * a receipt photo (the receipt opened as staff, what was read in it, near-identical files, the
 * publish confirmation), the keys, a link that opens the same case, and a buyer kept out.
 * Nothing is decided here: every confirmation is cancelled, so the seed stays as it is.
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

test.beforeEach(({ backend }, testInfo) => {
  test.skip(
    testInfo.project.name === "phone",
    "moderator pages: desktop first, phone version later",
  );
  requireBackend(backend);
});

test("review photos: the queue, the opened photo, the hide confirmation", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/reviews");
  await expect(page.getByTestId("mod-reviews")).toHaveAttribute("data-part", "photos");
  await expect(page.getByTestId("queue-facts")).toBeVisible();
  const tiles = page.getByTestId("photo-tile");
  await expect(tiles.or(page.getByTestId("photo-queue-empty")).first()).toBeVisible();
  test.skip((await tiles.count()) === 0, "no review photo waits in this seed");

  await tiles.first().click();
  await expect(page).toHaveURL(/part=photos&id=/);
  await expect(page.getByTestId("photo-main")).toBeVisible();
  await expect(page.getByTestId("photo-review")).toBeVisible();
  await expect(page.getByTestId("photo-check-state")).toBeVisible();
  await expect(page.getByTestId("decide-show")).toBeVisible();

  // H opens the confirmation; it needs a written reason before it can go
  await page.keyboard.press("h");
  const dialog = page.getByTestId("decision-dialog");
  await expect(dialog).toHaveAttribute("data-decision", "hide");
  await expect(page.getByTestId("decision-facts")).toBeVisible();
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  // two letters are not a reason: still blocked
  await page.getByTestId("decision-reason").fill("ab");
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  await page.getByTestId("ready-reason").first().click();
  await expect(page.getByTestId("decision-reason")).not.toHaveValue("");
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // "Afficher": the reason is optional, the box asks for a careful look when zones were found
  await page.getByTestId("decide-show").click();
  await expect(dialog).toHaveAttribute("data-decision", "show");
  const care = page.getByTestId("decision-care");
  if (await care.count()) {
    await expect(page.getByTestId("decision-confirm")).toBeDisabled();
    await care.check();
  }
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await page.getByTestId("decision-reason").fill("ab");
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // F: the large view
  await page.getByTestId("photo-large").click();
  await expect(page.getByTestId("photo-viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expectNoLabels(page);
});

test("a link to a photo opens the same case", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/reviews?part=photos");
  const tiles = page.getByTestId("photo-tile");
  await expect(tiles.or(page.getByTestId("photo-queue-empty")).first()).toBeVisible();
  test.skip((await tiles.count()) === 0, "no review photo waits in this seed");
  await tiles.first().click();
  await expect(page).toHaveURL(/id=/);
  const url = page.url();
  await page.goto(url);
  await expect(page.getByTestId("photos-split")).toHaveAttribute("data-has-selection", "true");
  await expect(page.getByTestId("photo-main")).toBeVisible();
  // an id that no longer waits says so instead of breaking
  await page.goto("/moderation/reviews?part=photos&id=00000000-0000-0000-0000-000000000000.x");
  await expect(page.getByTestId("case-gone")).toBeVisible();
});

test("ratings with a receipt: the receipt opened as staff, the publish confirmation", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/reviews");
  await page.getByTestId("mod-sub-ratings").click();
  await expect(page).toHaveURL(/part=ratings/);
  await expect(page.getByTestId("mod-reviews")).toHaveAttribute("data-part", "ratings");
  const rows = page.getByTestId("rating-row");
  await expect(rows.or(page.getByTestId("rating-queue-empty")).first()).toBeVisible();
  test.skip((await rows.count()) === 0, "no rating waits in this seed");

  await rows.first().click();
  await expect(page.getByTestId("rating-review")).toBeVisible();
  await expect(page.getByTestId("rating-store-url")).toHaveAttribute("href", /^https?:\/\//);

  // publishing before the receipt is opened asks for an extra tick
  await page.getByTestId("decide-publish").click();
  await expect(page.getByTestId("decision-dialog")).toHaveAttribute("data-decision", "publish");
  await expect(page.getByTestId("decision-care")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByTestId("receipt-open").click();
  await expect(page.getByTestId("receipt")).toBeVisible();
  await expect(page.getByTestId("receipt-similar")).toBeVisible();
  await expect(page.getByTestId("receipt-evidence-link")).toHaveAttribute(
    "href",
    /\/moderation\/evidence\//,
  );

  await page.getByTestId("decide-publish").click();
  await expect(page.getByTestId("decision-care")).toHaveCount(0);
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  await page.getByTestId("ready-reason").first().click();
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("decision-dialog")).toBeHidden();

  // X: reject, a written reason first
  await page.keyboard.press("x");
  await expect(page.getByTestId("decision-dialog")).toHaveAttribute("data-decision", "reject");
  await expect(page.getByTestId("decision-confirm")).toBeDisabled();
  await page.getByTestId("decision-reason").fill("Le reçu ne montre pas cette boutique.");
  await expect(page.getByTestId("decision-confirm")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("decision-dialog")).toBeHidden();

  // the opened rating has its own link
  await expect(page).toHaveURL(/part=ratings&id=/);
  await page.goto(page.url());
  await expect(page.getByTestId("rating-review")).toBeVisible();
  await expectNoLabels(page);
});

test("the keys are listed in one place", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/reviews");
  await page.getByTestId("mod-reviews-keys").click();
  const dialog = page.getByTestId("shortcuts-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Suivant dans la liste");
  await expect(dialog).toContainText("Cacher la photo");
});

test("a buyer cannot open the reviews queue", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/moderation/reviews");
  await expect(page.getByTestId("moderation-denied")).toBeVisible();
  await expect(page.getByTestId("mod-reviews")).toHaveCount(0);
});
