/**
 * "Modération › Boutiques" and "Modération › Recours", against the real backend and the demo seed:
 * the store waiting for its ownership check (Nouveau Shop, its code in the bio screenshot), the top
 * tiers and the page snapshots, and the open appeal on the Mode Sfax claim (decided by
 * "moderator", so only "moderator2" may decide it). Nothing is decided here: the dialogs open,
 * show their ready reasons and are cancelled, so the seed stays as it is for the other specs.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test.describe("Boutiques", () => {
  test("the ownership queue opens the oldest verification with its code and screenshot", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/stores");
    await expect(page.getByTestId("mod-tab-stores")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("mod-sub-ownership")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("queue-row").first()).toBeVisible();
    const kase = page.getByTestId("ownership-case");
    await expect(kase.getByTestId("ownership-handle")).toContainText("@nouveau.shop.demo");
    await expect(kase.getByTestId("ownership-code")).toContainText("TL-");
    await expect(kase.getByTestId("original-image")).toBeVisible();
    await expect(kase.getByTestId("requester")).toContainText("Ouvrir le compte");
    await expect(page.getByTestId("shortcuts")).toContainText("approuver");
  });

  test("a decision asks for a written reason first (then is cancelled)", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/stores");
    await expect(page.getByTestId("ownership-case")).toBeVisible();
    await page.keyboard.press("r");
    const dialog = page.getByTestId("ownership-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("decision-confirm")).toBeDisabled();
    await dialog.getByTestId("ready-reason-codeMissing").click();
    await expect(dialog.getByTestId("decision-reason")).toHaveValue(/TL-/);
    await expect(dialog.getByTestId("decision-confirm")).toBeEnabled();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();

    // Approving also needs the box "I saw the code on the page".
    await page.getByTestId("ownership-approve").click();
    await dialog.getByTestId("ready-reason-codeVisible").click();
    await expect(dialog.getByTestId("decision-confirm")).toBeDisabled();
    await dialog.getByTestId("decision-check").check();
    await expect(dialog.getByTestId("decision-confirm")).toBeEnabled();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByTestId("queue-row")).not.toHaveCount(0);
  });

  test("the parts: tiers to confirm with the claim score box, page snapshots", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/stores");
    await page.getByTestId("mod-sub-tiers").click();
    await expect(page).toHaveURL(/part=tiers/);
    await expect(page.getByTestId("score-lookup")).toBeVisible();
    await expect(page.getByTestId("tiers")).toBeVisible();
    await page.getByTestId("mod-sub-snapshots").click();
    await expect(page).toHaveURL(/part=snapshots/);
    await expect(page.getByTestId("snapshot-take")).toBeVisible();
    await expect(page.getByTestId("snapshots-empty")).toBeVisible();
  });
});

test.describe("Recours", () => {
  test("the appeal and the appealed decision side by side, with the claim's files", async ({
    page,
    request,
  }) => {
    await requireDevTools(request);
    await signInAs(page, "moderator2");
    await page.goto("/moderation/appeals");
    await expect(page.getByTestId("mod-tab-appeals")).toHaveAttribute("aria-current", "page");
    const kase = page.getByTestId("appeal-case");
    await expect(kase.getByTestId("appeal-text")).toContainText("vidéo d'ouverture");
    await expect(kase.getByTestId("appeal-decision")).toContainText("taille L");
    await expect(kase.getByTestId("appellant")).toBeVisible();
    await expect(kase.getByTestId("appeal-evidence").first()).toBeVisible();

    await page.keyboard.press("u");
    const dialog = page.getByTestId("appeal-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("ready-reason-factsStand")).toBeVisible();
    await expect(dialog.getByTestId("decision-confirm")).toBeDisabled();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
  });

  test("a link to one appeal opens it beside the list", async ({ page, request }) => {
    await requireDevTools(request);
    await signInAs(page, "moderator2");
    await page.goto("/moderation/appeals");
    await page.getByTestId("queue-row").first().click();
    await expect(page).toHaveURL(/\/moderation\/appeals\?id=/);
    const id = new URL(page.url()).searchParams.get("id")!;
    await page.goto(`/moderation/appeals/${id}`);
    await expect(page).toHaveURL(new RegExp(`/moderation/appeals\\?id=${id}`));
    await expect(page.getByTestId("appeal-case")).toBeVisible();
  });

  test("the moderator who took the decision never sees its appeal", async ({ page, request }) => {
    await requireDevTools(request);
    await signInAs(page, demo.personas.moderator);
    await page.goto("/moderation/appeals");
    await expect(
      page.getByTestId("queue-empty").or(page.getByTestId("queue-row").first()),
    ).toBeVisible();
    await expect(page.getByTestId("queue-list")).not.toContainText("vidéo d'ouverture");
  });
});
