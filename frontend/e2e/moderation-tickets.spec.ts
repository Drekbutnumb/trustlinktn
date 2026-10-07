/**
 * Moderation › Tickets (no drawing; built like the Messages page), against the real backend and
 * the demo seed, as the moderator: the queue with the API's counts, opening a ticket by click and
 * by keyboard, the link that reopens the same case, take / give back (reversible), the status
 * dialog that needs a written note, a ready reply. Nothing irreversible is sent: no answer, no
 * status change, no removal. Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("the queue shows the open tickets with the API's counts", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await expect(page.getByTestId("mod-tab-tickets")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("tickets-status-open")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("tickets-status-open")).toContainText(/\d/);
  await expect(page.getByTestId("ticket-row").first()).toBeVisible();
  await expect(page.getByTestId("ticket-pick")).toContainText("Choisissez un ticket");
});

test("a ticket opens beside the queue and its link opens it again", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await page.getByTestId("ticket-open-oldest").click();
  await expect(page).toHaveURL(/\/moderation\/tickets\/[0-9a-f-]{36}/);
  const number = await page.getByTestId("ticket-number").innerText();
  await expect(page.getByTestId("ticket-body")).toBeVisible();
  await expect(page.getByTestId("ticket-step").first()).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("ticket-number")).toHaveText(number);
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
});

test("take, then give back: the head says who has it", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await page.getByTestId("ticket-open-oldest").click();
  await page.getByTestId("ticket-take").click();
  await expect(page.getByTestId("ticket-head")).toContainText("Pris par vous");
  await page.getByTestId("ticket-release").click();
  await expect(page.getByTestId("ticket-head")).toContainText("Personne ne l'a pris");
});

test("the status needs a written note; a ready reply fills the answer", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.moderator);
  await page.goto("/moderation/tickets");
  await page.getByTestId("ticket-open-oldest").click();
  const number = await page.getByTestId("ticket-number").innerText();

  await page.getByTestId("ticket-handled").click();
  await expect(page.getByTestId("status-confirm")).toBeDisabled();
  await page.getByTestId("status-note-ready-answered").click();
  await expect(page.getByTestId("status-confirm")).toBeEnabled();
  await page.getByTestId("status-cancel").click();
  await expect(page.getByTestId("status-confirm")).toHaveCount(0);

  await page.getByTestId("ready-received").click();
  await expect(page.getByTestId("ticket-answer")).toHaveValue(new RegExp(number));
});
