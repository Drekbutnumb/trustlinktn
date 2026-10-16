/**
 * The guide "Premiers pas" (docs/contracts/guide.md section 2) against the real backend. Every
 * scenario sets the account's guide itself (`PUT /me/guide` through `setGuide()`), never relying on
 * the seed: the welcome from the account menu, the steps across pages with their part lit, the
 * quit question, "Ne plus afficher", "Reprendre", the replay from Paramètres › Aide, a store's
 * chapters from "Ma boutique", Arabic, the light theme and the phone's docked popover.
 * Words are the app's messages (French unless said).
 */
import type { Locator, Page } from "@playwright/test";

import {
  expect,
  expectNoLabels,
  getGuide,
  requireBackend,
  requireDevTools,
  setGuide,
  signInAs,
  test,
} from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

const isWide = (page: Page) => (page.viewportSize()?.width ?? 1440) > 900;

/**
 * One persona per scenario and project: the guide's state is the account's, so two scenarios
 * running at once on one account would see each other's moves.
 */
const WHO = {
  menu: "buyer_amira",
  dismiss: "buyer_youssef",
  replay: { desktop: "buyer_salma", phone: "buyer_karim" },
  store: { desktop: "chic_owner", phone: "mode_owner" },
  arabic: "buyer_ines",
  light: "buyer_mehdi",
  phone: "buyer_problem",
} as const;

/** The persona's guide from the start, closed: nothing opens by itself. */
async function freshGuide(page: Page, persona: string): Promise<string> {
  const token = await signInAs(page, persona, { guide: "keep" });
  await setGuide(page, token, { action: "restart" });
  await setGuide(page, token, { action: "dismiss" });
  return token;
}

/** The popover once its step has found its part, the page and the popover at rest. */
async function stepShown(page: Page, title: string | RegExp): Promise<Locator> {
  const pop = page.getByTestId("guide-popover");
  const tour = page.getByTestId("guide-tour");
  await expect(pop).toContainText(title, { timeout: 20_000 });
  await expect(tour).toHaveAttribute("data-phase", "shown", { timeout: 20_000 });
  await expect(tour).toHaveAttribute("data-settled", "true", { timeout: 10_000 });
  return pop;
}

/** The cut-out sits on the lit part (the ring is the part's box plus its room, 8 px). */
async function expectLit(page: Page, anchor: string): Promise<void> {
  const part = page.locator(`[data-guide="${anchor}"]`).first();
  await expect(part).toBeVisible();
  await expect
    .poll(
      async () => {
        const a = await part.boundingBox();
        const r = await page.getByTestId("guide-ring").boundingBox();
        if (!a || !r) return Number.POSITIVE_INFINITY;
        // a part taller than the room is cut where the popover starts: compare its top and sides
        return Math.max(
          Math.abs(a.x - 8 - r.x),
          Math.abs(a.y - 8 - r.y),
          Math.abs(a.width + 16 - r.width),
        );
      },
      { timeout: 10_000 },
    )
    .toBeLessThan(2.5);
  // the popover never covers the part's visible box
  const pop = await page.getByTestId("guide-popover").boundingBox();
  const ring = await page.getByTestId("guide-ring").boundingBox();
  const view = page.viewportSize()!;
  const seenBottom = Math.min(ring!.y + ring!.height, view.height);
  const overlaps =
    pop!.x < ring!.x + ring!.width &&
    ring!.x < pop!.x + pop!.width &&
    pop!.y < seenBottom &&
    Math.max(ring!.y, 0) < pop!.y + pop!.height;
  expect(overlaps, JSON.stringify({ pop, ring })).toBe(false);
}

async function openFromMenu(page: Page): Promise<void> {
  await page.locator('[data-slot="account-button"]').click();
  await page.getByTestId("account-guide").click();
}

test("the account menu opens the welcome; the steps go across pages, lit; 'Reprendre plus tard'", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  test.skip(!isWide(page), "the account menu lives in the left menu (desktop)");
  const token = await freshGuide(page, WHO.menu);
  await page.goto("/home");
  await openFromMenu(page);

  const welcome = page.getByTestId("guide-welcome");
  await expect(welcome).toBeVisible();
  await expect(welcome).toHaveAttribute("role", "dialog");
  await expect(welcome.getByRole("heading")).toContainText("Bienvenue sur TrustLinkTN");
  await expect(welcome).toContainText("L'ESSENTIEL · 6 ÉTAPES · 3 MIN");
  await expect(welcome.getByTestId("guide-step-list").getByRole("listitem")).toHaveCount(6);
  await welcome.getByTestId("guide-start").click();

  // 1 / 6 on Vérifier: the check box is lit
  await expect(page).toHaveURL(/\/check$/);
  const pop = await stepShown(page, "Vérifier avant de payer");
  await expect(pop).toContainText("L'essentiel · 1 / 6");
  await expect(pop.getByTestId("guide-back")).toHaveCount(0);
  await expectLit(page, "check-box");
  await expectNoLabels(page);

  // 2 / 6: another page, the public feed
  await pop.getByTestId("guide-next").click();
  await expect(page).toHaveURL(/\/home$/);
  await stepShown(page, "Les litiges publics");
  await expectLit(page, "feed");

  // the keys move it too
  await page.keyboard.press("ArrowRight");
  await stepShown(page, "Trois états, une seule vérification");
  await page.getByTestId("guide-back").click();
  await stepShown(page, "Les litiges publics");
  expect((await getGuide(page, token)).step).toBe("feed");

  // the page under it holds no clicks while the guide is on screen
  await page.mouse.click(10, 10);
  await expect(page.getByTestId("guide-tour")).toBeVisible();

  // Quitter: the question, then "Reprendre plus tard"
  await page.getByTestId("guide-quit").click();
  await expect(page.getByTestId("guide-quit-question")).toContainText("Quitter le guide ?");
  await page.getByTestId("guide-quit-later").click();
  await expect(page.getByTestId("guide-tour")).toHaveCount(0);
  await expect.poll(async () => (await getGuide(page, token)).status).toBe("later");
});

test("'Ne plus afficher' closes it for good; a guide under way offers 'Reprendre'", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  test.skip(!isWide(page), "the account menu lives in the left menu (desktop)");
  const token = await freshGuide(page, WHO.dismiss);
  await page.goto("/home");
  await openFromMenu(page);
  await page.getByTestId("guide-welcome").getByTestId("guide-dismiss").click();
  await expect(page.getByTestId("guide-welcome")).toHaveCount(0);
  await expect.poll(async () => (await getGuide(page, token)).status).toBe("dismissed");
  await page.reload();
  await expect(page.getByTestId("feed-card").first()).toBeVisible();
  await page.waitForTimeout(1500);
  for (const id of ["guide-welcome", "guide-resume", "guide-end", "guide-tour"]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }

  // restarted in this sign-in: nothing opens by itself (a guide left under way never comes back at
  // every page load) ...
  await setGuide(page, token, { action: "restart" });
  await page.reload();
  await expect(page.getByTestId("feed-card").first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("guide-resume")).toHaveCount(0);
  // ... the next sign-in offers to resume
  await signInAs(page, WHO.dismiss, { guide: "keep" });
  await page.reload();
  const resume = page.getByTestId("guide-resume");
  await expect(resume).toBeVisible({ timeout: 15_000 });
  await expect(resume).toContainText("Vous étiez à l'étape 1 sur 6 : Vérifier avant de payer.");
  await resume.getByTestId("guide-resume-go").click();
  await expect(page).toHaveURL(/\/check$/);
  await stepShown(page, "Vérifier avant de payer");
  // Escape asks, "Ne plus afficher" ends it
  await page.keyboard.press("Escape");
  await page.getByTestId("guide-quit-dismiss").click();
  await expect(page.getByTestId("guide-tour")).toHaveCount(0);
});

test("Paramètres › Aide replays the guide from its first step", async ({
  page,
  request,
  isMobile,
}) => {
  await requireDevTools(request);
  const token = await freshGuide(page, isMobile ? WHO.replay.phone : WHO.replay.desktop);
  await setGuide(page, token, { action: "chapter_done", chapter: "essentials" });
  await page.goto("/settings/help");
  const row = page.getByTestId("guide-settings");
  await expect(row).toContainText("Guide de démarrage");
  await row.getByTestId("guide-replay").click();
  await expect(page).toHaveURL(/\/check$/);
  await stepShown(page, "Vérifier avant de payer");
  await expect.poll(async () => (await getGuide(page, token)).status).toBe("active");
  await page.getByTestId("guide-quit").click();
  await page.getByTestId("guide-quit-dismiss").click();
});

test("a store's guide: its essentials from 'Visite guidée', then its chapter 'Ma boutique'", async ({
  page,
  request,
  isMobile,
}) => {
  await requireDevTools(request);
  const token = await freshGuide(page, isMobile ? WHO.store.phone : WHO.store.desktop);
  await page.goto("/dashboard/today");
  await page.getByTestId("dashboard-tour-open").click();
  await stepShown(page, "Aujourd'hui");
  await expectLit(page, "today");
  await page.getByTestId("guide-next").click();
  await expect(page).toHaveURL(/\/dashboard\/orders$/);
  await stepShown(page, "Les commandes, du début à la fin");
  await page.getByTestId("guide-quit").click();
  await page.getByTestId("guide-quit-dismiss").click();

  // the essentials done: "Visite guidée" is the chapter "Ma boutique"
  await setGuide(page, token, { action: "chapter_done", chapter: "essentials" });
  await page.reload();
  await page.getByTestId("dashboard-tour-open").click();
  await expect(page).toHaveURL(/\/dashboard\/reputation$/);
  const pop = await stepShown(page, "Réputation");
  await expect(pop).toContainText("Ma boutique · 1 / 4");
  await expectNoLabels(page);
  // its last step ends on "Pour aller plus loin", above the claim window
  for (let i = 0; i < 3; i += 1) await page.getByTestId("guide-next").click();
  await stepShown(page, "Signaler un acheteur");
  await page.getByTestId("guide-next").click();
  const end = page.getByTestId("guide-end");
  await expect(end).toBeVisible();
  await expect(end.getByTestId("guide-chapter-dashboard")).toContainText("Fait");
  await end.getByTestId("guide-finish").click();
  await expect.poll(async () => (await getGuide(page, token)).status).toBe("finished");
});

test("in Arabic the guide reads right to left and the arrows follow", async ({ page, request }) => {
  await requireDevTools(request);
  test.skip(!isWide(page), "the account menu lives in the left menu (desktop)");
  await freshGuide(page, WHO.arabic);
  await page.goto("/ar/home");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await openFromMenu(page);
  const welcome = page.getByTestId("guide-welcome");
  await expect(welcome).toContainText("مرحبًا بك في TrustLinkTN");
  await welcome.getByTestId("guide-start").click();
  await expect(page).toHaveURL(/\/ar\/check$/);
  await stepShown(page, "تحقّق قبل أن تدفع");
  await expectLit(page, "check-box");
  // the popover sits beside the part on the reading side, and "next" is the left arrow
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/\/ar\/home$/);
  await stepShown(page, "النزاعات العلنية");
  await page.getByTestId("guide-quit").click();
  await page.getByTestId("guide-quit-dismiss").click();
});

test("the light theme dims the page with its own token", async ({ page, request }) => {
  await requireDevTools(request);
  test.skip(!isWide(page), "one run is enough: the phone has its own scenario");
  await page.addInitScript(() => window.localStorage.setItem("tl-theme", "light"));
  const token = await freshGuide(page, WHO.light);
  await setGuide(page, token, { action: "restart" });
  await signInAs(page, WHO.light, { guide: "keep" }); // "Reprendre" comes at the next sign-in
  await page.goto("/home");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByTestId("guide-resume").getByTestId("guide-resume-go").click();
  await stepShown(page, "Vérifier avant de payer");
  // the dimmed layer is painted with the light value of --guide-dim (tokens.css)
  const fill = await page
    .getByTestId("guide-tour")
    .locator("svg > rect")
    .evaluate((el) => getComputedStyle(el).fill);
  expect(fill).toBe("rgba(18, 21, 26, 0.52)");
  await page.getByTestId("guide-quit").click();
  await page.getByTestId("guide-quit-dismiss").click();
});

test("on a phone: from the profile, the popover docks at the bottom under the part", async ({
  page,
  request,
  isMobile,
}) => {
  await requireDevTools(request);
  test.skip(!isMobile, "the phone layout");
  const token = await freshGuide(page, WHO.phone);
  const me = await page.context().request.get("/api/v1/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  await page.goto(`/profile/${((await me.json()) as { nickname: string }).nickname}`);
  await page.getByTestId("profile-guide").click();
  await page.getByTestId("guide-welcome").getByTestId("guide-start").click();
  await expect(page).toHaveURL(/\/check$/);
  await stepShown(page, "Vérifier avant de payer");
  const view = page.viewportSize()!;
  const pop = (await page.getByTestId("guide-popover").boundingBox())!;
  expect(Math.round(view.height - (pop.y + pop.height))).toBe(8);
  expect(Math.round(pop.width)).toBe(view.width - 16);
  await expectLit(page, "check-box");
  await page.getByTestId("guide-next").click();
  await stepShown(page, "Les litiges publics");
  await page.getByTestId("guide-quit").click();
  await page.getByTestId("guide-quit-later").click();
  await expect.poll(async () => (await getGuide(page, token)).status).toBe("later");
});
