/**
 * The message box inside an order (drawing orders-desktop, "Messages avec …"; decisions "The
 * holes' product decisions"), against the real backend and the demo seed: the same conversation
 * and the same guards as the Messages page (a number will be masked, a label word held back), the
 * message appears in the order's thread and in Messages. Words are the app's French messages.
 */
import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a buyer writes to the store from the order page; the guards are those of Messages", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "writes once, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/orders");
  await expect(page.getByTestId("orders")).toBeVisible();

  // the first order whose conversation is open (an old finished order's is closed, readable)
  const opens = page.getByRole("link", { name: /Ouvrir la commande/ });
  await expect(opens.first()).toBeVisible();
  const hrefs = (await opens.evaluateAll((links) =>
    links.map((a) => a.getAttribute("href")),
  )) as string[];
  let found = false;
  for (const href of hrefs.slice(0, 8)) {
    await page.goto(href);
    await expect(page.getByTestId("order-messages")).toBeVisible();
    const box = page
      .getByTestId("order-composer")
      .or(page.getByTestId("order-conversation-closed"));
    await expect(box.first()).toBeVisible();
    // an open conversation that already has messages (an old order without any would be closed)
    if (
      (await page.getByTestId("order-composer").isVisible()) &&
      (await page.getByTestId("order-thread").isVisible())
    ) {
      found = true;
      break;
    }
  }
  test.skip(!found, "no order of the demo buyer has an open conversation");

  const field = page.getByTestId("order-message-input");
  const send = page.getByTestId("order-message-send");
  await field.fill("Le livreur peut m'appeler au 20 123 418 après 17 h ?");
  await expect(page.getByTestId("order-composer")).toContainText("Le numéro sera masqué");
  const before = await page.getByTestId("order-message").count();
  await send.click();
  await expect(page.getByTestId("order-message")).toHaveCount(before + 1);
  await expect(field).toHaveValue("");
  const mine = page.getByTestId("order-message").last();
  await expect(mine).toContainText("après 17 h");
  await expect(mine).not.toContainText("20 123 418");

  await field.fill("Ce vendeur est un arnaqueur");
  await expect(page.getByTestId("order-composer")).toContainText("Ce mot est une étiquette");
  await expect(send).toBeDisabled();
  await field.fill("");

  // the same conversation in Messages
  await page.getByTestId("order-open-messages").click();
  await expect(page).toHaveURL(/\/messages\?c=/);
  await expect(page.getByTestId("conversation")).toContainText("après 17 h");
});

test("'Écrire un message' on the order page takes the reader to the box", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/orders");
  const open = page.getByRole("link", { name: /Ouvrir la commande/ }).first();
  await expect(open).toBeVisible();
  await open.click();
  await expect(page.getByTestId("order-messages")).toBeVisible();
  const field = page.getByTestId("order-message-input");
  test.skip(!(await field.isVisible()), "this order's conversation is closed");
  await page.getByRole("button", { name: "Écrire un message" }).first().click();
  await expect(field).toBeFocused();
});
