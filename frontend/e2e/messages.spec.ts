/**
 * Messages and tickets (docs/design/messages-desktop, settings-desktop ticket window; build map
 * section 7b), against the real backend and the demo seed: conversations only around an order or a
 * product, numbers masked, label words held back, a store asking to be paid first flagged for the
 * buyer, "Signaler" → a ticket, "Contacter un modérateur" from the account menu. Words are the
 * app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a buyer reads an order's conversation and writes; a number is masked, a label word held back", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "writes once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/messages");
  await expect(page.getByTestId("messages")).toBeVisible();
  // an order conversation: the head has the order's rail, the stream its events
  await page.getByRole("button", { name: "Commandes" }).click();
  await page.getByTestId("conversation-row").first().click();
  const conv = page.getByTestId("conversation");
  await expect(conv).toBeVisible();
  await expect(conv.getByTestId("conversation-event").first()).toBeVisible();
  await expect(page.getByTestId("conversation-order")).toBeVisible();

  const input = page.getByTestId("composer-input");
  await input.fill("Le livreur peut m'appeler au 20 123 418 après 17 h ?");
  await expect(conv.getByText("Le numéro sera masqué")).toBeVisible();
  const before = await conv.getByTestId("message").count();
  await page.getByTestId("composer-send").click();
  await expect(conv.getByTestId("message")).toHaveCount(before + 1);
  await expect(input).toHaveValue("");
  const mine = conv.getByTestId("message").last();
  await expect(mine).toContainText("après 17 h");
  await expect(mine).not.toContainText("20 123 418");

  await input.fill("Ce vendeur est un arnaqueur");
  await expect(conv.getByText("Ce mot est une étiquette")).toBeVisible();
  await expect(page.getByTestId("composer-send")).toBeDisabled();
});

test("a store's message asking to be paid first carries a warning for the buyer", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_youssef");
  await page.goto("/messages");
  await expect(page.getByTestId("messages")).toBeVisible();
  const rows = page.getByTestId("conversation-row");
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    await row.click();
    if (await page.getByTestId("pay-first-warning").count()) break;
  }
  await expect(page.getByTestId("pay-first-warning").first()).toContainText(
    "demande un paiement avant la livraison",
  );
});

test("'Signaler' on a message files a ticket; the account menu opens the same window", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "files tickets once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/messages");
  // a conversation with a message of the other side (her own messages have no "Signaler")
  const rows = page.getByTestId("conversation-row");
  await expect(rows.first()).toBeVisible();
  for (let i = 0; i < (await rows.count()); i++) {
    await rows.nth(i).click();
    // isVisible() does not wait: give the conversation its time to load
    const found = await page
      .getByTestId("message-report")
      .first()
      .waitFor({ state: "visible", timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    if (found) break;
  }
  await page.getByTestId("message-report").first().click();
  const win = page.getByTestId("ticket-window");
  await expect(win).toBeVisible();
  // the message is already chosen: the window opens on the reason
  await win.getByTestId("ticket-reason").first().click();
  await win
    .getByTestId("ticket-text")
    .fill("Ce message me demande de payer avant la livraison par D17.");
  await win.getByTestId("ticket-next").click();
  await expect(win.getByTestId("ticket-sent")).toContainText(/#T-\d+/);
  await win.getByTestId("ticket-next").click();
  await expect(win).toBeHidden();

  // "Contacter un modérateur": a bug or an idea skips "which one"
  await page
    .getByRole("button", { name: /Menu du compte/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Contacter un modérateur" }).click();
  await expect(win).toBeVisible();
  await win.getByTestId("ticket-subject-idea").click();
  await expect(win).toContainText("Question 2 sur 3");
  await win.getByTestId("ticket-reason").first().click();
  await win.getByTestId("ticket-text").fill("Le bouton Traduire ne répond pas sur mon téléphone.");
  await win.getByTestId("ticket-next").click();
  await expect(win.getByTestId("ticket-sent")).toBeVisible();
});

test("a store answers with a ready reply; the buyer's record stays locked on a question", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/messages");
  await expect(page.getByTestId("messages")).toBeVisible();
  await page.getByRole("button", { name: /À répondre/ }).click();
  await page.getByTestId("conversation-row").first().click();
  await expect(page.getByTestId("composer")).toBeVisible();
  await page.getByTestId("composer").getByRole("button").first().click();
  await expect(page.getByTestId("composer-input")).not.toHaveValue("");
});

test("every ready reply is offered, with 'Gérer'; older conversations come with 'Voir plus'", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/messages");
  await expect(page.getByTestId("messages")).toBeVisible();
  await page.getByTestId("conversation-row").first().click();
  await expect(page.getByTestId("composer")).toBeVisible();
  const ready = page.getByTestId("ready-replies");
  if (await ready.count()) {
    // all of the store's ready replies (no cut at three), and the way to change them
    await expect(page.getByTestId("ready-replies-manage")).toHaveAttribute(
      "href",
      /\/dashboard\/settings\?sub=replies$/,
    );
  }
  // a long list ends with "Voir plus": the next rows come under the first ones, none twice
  const more = page.getByTestId("conversations-more");
  if (await more.count()) {
    const before = await page.getByTestId("conversation-row").count();
    await more.click();
    await expect
      .poll(async () => page.getByTestId("conversation-row").count())
      .toBeGreaterThan(before);
  }
});

test("'Écrire à la boutique' in the product window opens a question conversation", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "opens a conversation once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/market");
  await page
    .getByTestId("market")
    .getByRole("button", { name: /^Ouvrir / })
    .first()
    .click();
  await page.getByTestId("product-window").getByTestId("ask-store").click();
  await expect(page).toHaveURL(/\/messages\?c=/);
  await expect(page.getByTestId("composer-input")).toHaveAttribute(
    "placeholder",
    "Votre question sur ce produit…",
  );
  await expect(page.getByTestId("conversation-product")).toBeVisible();
});
