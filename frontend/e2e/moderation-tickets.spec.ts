/**
 * Moderation › Tickets (no drawing; built like the Messages page), against the real backend and
 * the demo seed, as the moderator: the queue with the API's counts, opening a ticket by click and
 * by keyboard, the link that reopens the same case, take / give back (one real, reversible
 * decision), the hand-over, status and "send and mark handled" dialogs up to their confirmation,
 * the written note they need, a ready reply. Nothing irreversible is sent: no answer, no status
 * change, no removal, no hand-over. The ticket acted on is the one the page offers (the oldest
 * waiting), never a fixed number, so the spec can run again on the same database.
 * Words are the app's French messages.
 */
import type { Page } from "@playwright/test";

import {
  API_ORIGIN,
  demo,
  expect,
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

/** The queue as the moderator, then the oldest waiting ticket the page offers. */
async function openOldest(page: Page): Promise<string> {
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await page.getByTestId("ticket-open-oldest").click();
  await expect(page).toHaveURL(/\/moderation\/tickets\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("ticket-case")).toBeVisible();
  return page.getByTestId("ticket-number").innerText();
}

test("the queue shows the seeded tickets with the API's counts", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await expect(page.getByTestId("mod-tab-tickets")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("tickets-status-open")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("ticket-row").first()).toBeVisible();
  await expect(page.getByTestId("ticket-row").first()).toContainText(/T-\d+/);
  await expect(page.getByTestId("ticket-pick")).toContainText("Choisissez un ticket");

  // the chip says what the API counts (the moderator's own token, as a mobile client)
  const login = await request.post(`${API_ORIGIN}/api/v1/dev/login-as`, {
    data: { key: demo.personas.moderator },
    headers: { "X-Client-Type": "mobile" },
  });
  const { access_token } = (await login.json()) as { access_token: string };
  const res = await request.get(`${API_ORIGIN}/api/v1/admin/tickets?limit=1`, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  expect(res.status()).toBe(200);
  const { counts } = (await res.json()) as { counts: { open: number } };
  expect(counts.open).toBeGreaterThan(0);
  await expect(page.getByTestId("tickets-status-open")).toContainText(String(counts.open));
});

test("a ticket opens beside the queue and its link opens it again", async ({ page, request }) => {
  await requireDevTools(request);
  const number = await openOldest(page);
  await expect(page.getByTestId("ticket-head")).toContainText(number);
  await expect(page.getByTestId("ticket-body")).toBeVisible();
  await expect(page.getByTestId("ticket-step").first()).toBeVisible();
  await expect(page.getByTestId("ticket-facts")).toBeVisible();
  await expect(page.locator('[data-testid="ticket-row"][aria-current="true"]')).toContainText(
    number,
  );
  const link = page.url();

  // the link, from elsewhere: the same case opens, its row marked in the queue
  await page.goto("/moderation");
  await page.goto(link);
  await expect(page.getByTestId("ticket-number")).toHaveText(number);
  await expect(page.locator('[data-testid="ticket-row"][aria-current="true"]')).toContainText(
    number,
  );
});

test("J and Enter open a ticket from the keyboard", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await expect(page.getByTestId("ticket-row").first()).toBeVisible();
  await page.locator("body").press("j");
  await expect(page.getByTestId("ticket-row").first()).toHaveAttribute("data-cursor", "true");
  await page.locator("body").press("Enter");
  await expect(page.getByTestId("ticket-case")).toBeVisible();

  // "?" lists the keys of the queue and of the open ticket (E writes the answer; R refreshes)
  await page.locator("body").press("?");
  const help = page.getByTestId("tickets-help");
  await expect(help).toContainText("Dans un ticket ouvert");
  await expect(help).toContainText("Actualiser la page");
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect(page.getByTestId("ticket-case")).toBeVisible();
});

test("the filters change the queue and stay in the URL", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await page.getByTestId("tickets-status-handled").click();
  await expect(page).toHaveURL(/status=handled/);
  await expect(page.getByTestId("ticket-row").first()).toContainText("Traité");
  await page.getByTestId("mod-sub-mine").click();
  await expect(page).toHaveURL(/part=mine/);
  await page.reload();
  await expect(page.getByTestId("tickets-status-handled")).toHaveAttribute("aria-pressed", "true");
});

test("take, then give back: the head and the row say who has it", async ({ page, request }) => {
  await requireDevTools(request);
  const number = await openOldest(page);
  const head = page.getByTestId("ticket-head");
  // a run stopped halfway may have left it taken: give it back first
  if (await page.getByTestId("ticket-release").isVisible()) {
    await page.getByTestId("ticket-release").click();
    await expect(head).toContainText("Personne ne l'a pris");
  }
  await page.getByTestId("ticket-take").click();
  await expect(head).toContainText("Pris par vous");
  const row = page.getByTestId("ticket-row").filter({ hasText: number });
  await expect(row).toContainText("pris par vous");

  await page.getByTestId("ticket-release").click();
  await expect(head).toContainText("Personne ne l'a pris");
  await expect(row).not.toContainText("pris par vous");
});

test("hand over: a member of the team, picked from the staff list", async ({ page, request }) => {
  await requireDevTools(request);
  const number = await openOldest(page);
  await page.getByTestId("ticket-assign").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(`Confier ${number}`);
  await expect(page.getByTestId("assign-confirm")).toBeDisabled();
  // the team (GET /admin/staff): the demo's admin at least, with a role, never a phone number
  const people = page.getByTestId("assign-person");
  await expect(people.first()).toBeVisible();
  await expect(dialog).toContainText("Administrateur");
  await expect(dialog).not.toContainText("+216");
  await people.first().click();
  await expect(page.getByTestId("assign-confirm")).toBeEnabled();
  // stop at the confirmation: nothing is handed over
  await page.getByTestId("assign-cancel").click();
  await expect(page.getByTestId("assign-confirm")).toHaveCount(0);
  await expect(page.getByTestId("ticket-number")).toHaveText(number);
});

test("the status needs a written note; a ready note fills it", async ({ page, request }) => {
  await requireDevTools(request);
  const number = await openOldest(page);

  await page.getByTestId("ticket-handled").click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(`Changer le statut de ${number}`);
  // no note: refused, and the dialog says why
  await expect(page.getByTestId("status-confirm")).toBeDisabled();
  await expect(dialog).toContainText("Au moins 3 caractères.");
  // a note too short: still refused
  await page.getByTestId("status-note").fill("ok");
  await expect(page.getByTestId("status-confirm")).toBeDisabled();
  await expect(dialog).toContainText("Au moins 3 caractères.");
  // spaces do not count
  await page.getByTestId("status-note").fill("      ");
  await expect(page.getByTestId("status-confirm")).toBeDisabled();
  // the ticket's own status: nothing would change, still refused
  const current = page.locator('[data-testid^="status-option-"]', { hasText: "statut actuel" });
  await current.click();
  await page.getByTestId("status-note-ready-answered").click();
  await expect(dialog).toContainText("rien ne changerait");
  await expect(page.getByTestId("status-confirm")).toBeDisabled();
  // a closing status and a ready note: allowed (stopped at the confirmation)
  await page.locator('[data-testid^="status-option-"]', { hasText: "clôt le ticket" }).click();
  await expect(page.getByTestId("status-note")).not.toHaveValue("");
  await expect(page.getByTestId("status-confirm")).toBeEnabled();
  await expect(dialog).toContainText("reçoit une notification");
  await page.getByTestId("status-cancel").click();
  await expect(page.getByTestId("status-confirm")).toHaveCount(0);
});

test("a ready reply fills the answer; send and mark handled asks first", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  const number = await openOldest(page);
  await expect(page.getByTestId("ticket-send")).toBeDisabled();
  await page.getByTestId("ready-received").click();
  await expect(page.getByTestId("ticket-answer")).toHaveValue(new RegExp(number));
  await expect(page.getByTestId("ticket-send")).toBeEnabled();

  // "Envoyer et marquer traité" opens the status dialog with the answer: nothing is sent yet
  await page.getByTestId("ticket-send-close").click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Envoyée d'abord à l'auteur");
  await expect(dialog).toContainText(number);
  await expect(page.getByTestId("status-confirm")).toHaveText(/Envoyer et confirmer/);
  await expect(page.getByTestId("status-confirm")).toBeDisabled();
  await page.getByTestId("status-cancel").click();
  await expect(page.getByTestId("ticket-answer")).toHaveValue(new RegExp(number));
});
