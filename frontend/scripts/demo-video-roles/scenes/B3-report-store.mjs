import { join } from "node:path";

import { DEMO_LIVE, defineScene, runIfMain } from "../roles-lib.mjs";

export const CLAIM_TITLE = "Coffret bijoux payé par D17, rien reçu après 6 jours";
const STORE = process.env.DEMO_LIVE_STORE ?? "https://www.instagram.com/bijoux.hammamet.demo/";
const AMOUNT = process.env.DEMO_LIVE_AMOUNT ?? "64";
const FILES_DAY = new Date(Date.UTC(2026, 9, 15));

function dayCode(offsetDays) {
  const d = new Date(FILES_DAY.getTime() - offsetDays * 86400000);
  const two = (n) => String(n).padStart(2, "0");
  return `${two(d.getUTCDate())}${two(d.getUTCMonth() + 1)}${d.getUTCFullYear()}`;
}

export const scene = defineScene({
  id: "B3",
  slug: "report-store",
  title: "Report a store with evidence",
  target: 40,
  persona: "buyer_amira",
  changesData: true,
  async run(s) {
    const page = s.page;
    const api = await s.api("buyer_amira");
    const earlier = (await api.get("/me/claims")).filter((c) => c.title === CLAIM_TITLE).length;
    const incidentDay = process.env.DEMO_LIVE_DATE
      ? process.env.DEMO_LIVE_DATE.replaceAll("/", "")
      : dayCode(earlier);

    await s.card("Now: Amira, a buyer with history", "Same product, an account that has orders.", 2200);
    const win = page.getByTestId("claim-window");
    await s.goto("/disputes/new", { ready: win });
    await s.type(win.getByRole("textbox", { name: /Lien de la boutique/ }), STORE);
    await s.press("Enter", { after: 200 });
    await s.waitFor(page.getByTestId("claim-preview"), { factor: 3 });
    s.label(
      "A claim needs evidence",
      "At least one screenshot or photo; the public card masks names and numbers by itself.",
    );
    await s.type(
      win.getByRole("textbox", { name: /Racontez avec vos mots/ }),
      "Commandit coffret bijoux argent 64 DT. Khallast 64 DT 3al D17. 6 ayyem w ma jani chay, ma3adech yjawbou.",
    );
    await s.type(win.getByRole("textbox", { name: /Titre/ }), CLAIM_TITLE);
    await s.click(win.getByLabel("Date de l'incident"), { fx: 0.12, after: 150 });
    await page.keyboard.type(incidentDay, { delay: 55 });
    await s.hold(250);
    await s.type(win.getByLabel(/Montant/), AMOUNT, { delay: 60 });
    await s.click(win.getByText("Payé, rien reçu", { exact: true }).first(), { after: 500 });

    const wanted = win.getByTestId("claim-wanted");
    await s.reveal(wanted);
    s.label(
      "The window says what helps",
      "Each claim type lists the proofs that help: the conversation, the payment, the parcel.",
    );
    await s.hold(1200);
    for (const [kind, file] of [
      ["Conversation", "1-conversation-bijoux-hammamet.jpg"],
      ["Preuve de paiement", "2-paiement-d17.jpg"],
    ]) {
      await s.chooseFile(wanted.getByRole("button", { name: new RegExp(kind) }), join(DEMO_LIVE, file));
      await win.getByText(file).first().waitFor({ state: "visible", timeout: 20000 });
      await s.hold(500);
    }
    await s.waitFor(page.getByText("Lecture de la capture…"), { state: "hidden", factor: 6 });
    await s.hold(800);

    await s.hover(page.getByTestId("claim-preview"), { hold: 2500 });
    const understood = win.getByRole("checkbox", { name: "J'ai compris qui verra quoi" });
    await s.reveal(understood);
    s.label(
      "Sent, nothing can be deleted",
      "Claim entries are immutable: a claim is a dispute thread, not an accusation.",
    );
    await s.click(understood, { after: 400 });
    await s.click(page.getByTestId("claim-send"), { after: 300 });
    const sent = win.getByTestId("claim-sent");
    await sent.waitFor({ state: "visible", timeout: 30000 });
    await s.hold(2500);
    await s.click(sent.getByRole("link", { name: "Voir le litige" }), { after: 300 });
    await page.getByText(CLAIM_TITLE).first().waitFor({ state: "visible", timeout: 30000 });
    await s.settled(300);
    const id = page.url().match(/\/disputes\/([0-9a-f-]{36})/)?.[1] ?? null;
    s.remember("amiraClaim", { id, title: CLAIM_TITLE });
    await s.hold(1200);
  },
});

await runIfMain(import.meta.url, scene);
