// Scene 12: Messages: the pay-first warning, the rules in the box, a ready reply (demo-script steps 31 and 32).
// Personas: buyer_youssef (Mode Sfax asked to be paid first), buyer_amira (her order's conversation with Chic Store),
// chic_owner (a question waiting for its answer).
import { runIfMain } from "./lib.mjs";

export const scene = {
  num: 12,
  slug: "messages",
  title: "Messages, only around a product or an order",
  line: "A store that asks to be paid first gets a warning, never a block. Numbers and labels follow the same rules.",
  persona: "buyer_youssef",
  async run(s) {
    const { page } = s;
    await s.goto("/messages", { settle: 2200 });
    await page
      .getByTestId("conversation-row")
      .first()
      .waitFor({ state: "visible", timeout: 30000 });
    await s.click(page.getByTestId("conversation-row").first(), { after: 900 });
    await page
      .getByTestId("pay-first-warning")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.hold(2800);
    await s.hover(page.getByTestId("pay-first-warning").first(), { hold: 4200 });

    await s.card(
      "A buyer's order conversation",
      "A phone number is masked. A label word is held back: describe the facts.",
      2600,
    );
    await s.switchTo("buyer_amira");
    await s.goto("/messages", { settle: 2200 });
    await s.click(page.getByRole("button", { name: "Commandes" }), { after: 900 });
    // the seeded order conversation (steps inside, the parcel's photo, a number masked)
    const chic = page.getByTestId("conversation-row").filter({ hasText: "Sac cuir" }).first();
    await s.click(
      (await chic.isVisible().catch(() => false))
        ? chic
        : page.getByTestId("conversation-row").first(),
      { after: 900 },
    );
    const conv = page.getByTestId("conversation");
    await conv.waitFor({ state: "visible", timeout: 20000 });
    await s.settled(1000);
    await s.hold(2800);
    const input = page.getByTestId("composer-input");
    await s.type(input, "Le livreur peut m'appeler au 20 123 418 après 17 h ?", { delay: 45 });
    await conv.getByText("Le numéro sera masqué").waitFor({ state: "visible", timeout: 10000 });
    await s.hold(3600);
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("Ce vendeur est un arnaqueur", { delay: 45 });
    await conv.getByText("Ce mot est une étiquette").waitFor({ state: "visible", timeout: 10000 });
    await s.hold(3800);
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");

    await s.card(
      "The store's side",
      "A question waits for its answer. A ready reply is one click.",
      2400,
    );
    await s.switchTo("chic_owner");
    await s.goto("/messages", { settle: 2200 });
    await s.click(page.getByRole("button", { name: /À répondre/ }), { after: 900 });
    await s.click(page.getByTestId("conversation-row").first(), { after: 900 });
    await page.getByTestId("conversation").waitFor({ state: "visible", timeout: 20000 });
    await s.settled(1000);
    await s.hold(2800);
    await s.click(page.getByRole("button", { name: "Disponible", exact: true }), { after: 1200 });
    await s.hold(2000);
    const before = await page.getByTestId("message").count();
    await s.click(page.getByTestId("composer-send"), { after: 1000 });
    await page
      .waitForFunction(
        (n) => document.querySelectorAll('[data-testid="message"]').length > n,
        before,
        { timeout: 15000 },
      )
      .catch(() => {});
    await s.hold(3000);
  },
};

await runIfMain(import.meta.url, scene);
