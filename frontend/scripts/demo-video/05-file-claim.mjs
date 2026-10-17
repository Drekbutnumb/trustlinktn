// Scene 5: filing a claim (demo-script step 23, "To see it go public live").
// Persona: buyer_amira. The store, the type, the amount and the day are the seed's cheat sheet line
// "Step 23: a live claim that goes public at once"; the two files are in data/demo-live/ (written by the seed).
// The order's day is six days before the seed's day (backend/app/demo/live_claim.py ORDERED_DAYS_AGO); override
// with DEMO_LIVE_DATE=dd/mm/yyyy, DEMO_LIVE_STORE, DEMO_LIVE_AMOUNT if the seed changes.
import { join } from "node:path";

import { DEMO_LIVE, runIfMain } from "./lib.mjs";

function orderDay() {
  if (process.env.DEMO_LIVE_DATE) return process.env.DEMO_LIVE_DATE.replaceAll("/", "");
  const d = new Date(Date.now() - 6 * 24 * 3600 * 1000);
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Tunis",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
    .format(d)
    .split("/");
  return parts.join("");
}

const STORE = process.env.DEMO_LIVE_STORE ?? "https://www.instagram.com/bijoux.hammamet.demo/";
const AMOUNT = process.env.DEMO_LIVE_AMOUNT ?? "71";
export const CLAIM_TITLE = "Coffret bijoux payé par D17, rien reçu après 6 jours";

export const scene = {
  num: 5,
  slug: "file-claim",
  title: "Filing a claim with evidence",
  line: "A claim needs a photo or a screenshot. The public card builds itself, with names and numbers hidden.",
  persona: "buyer_amira",
  async run(s) {
    const { page } = s;
    await s.goto("/disputes/new", { settle: 1800 });
    const win = page.getByTestId("claim-window");
    await win.waitFor({ state: "visible", timeout: 15000 });
    await s.hold(2000);
    const link = win.getByRole("textbox", { name: /Lien de la boutique/ });
    await s.type(link, STORE, { delay: 38 });
    await s.press("Enter", { after: 1500 });
    await page.getByTestId("claim-preview").waitFor({ state: "visible", timeout: 15000 });
    await s.hold(1800);
    const story = win.getByRole("textbox", { name: /Racontez avec vos mots/ });
    await s.type(
      story,
      "Commandit coffret bijoux argent, 64 DT + 7 DT livraison. Khallast 64 DT 3al D17. 6 ayyem w ma jani chay, ma3adech yjawbou.",
      { delay: 40 },
    );
    await s.hold(900);
    await s.type(win.getByRole("textbox", { name: /Titre/ }), CLAIM_TITLE, { delay: 40 });
    await s.hold(500);
    await s.click(win.getByLabel("Date de l'incident"), { fx: 0.12, after: 300 });
    await page.keyboard.type(orderDay(), { delay: 140 });
    await s.hold(500);
    await s.type(win.getByLabel(/Montant/), AMOUNT, { delay: 120 });
    await s.hold(500);
    await s.click(win.getByText("Payé, rien reçu", { exact: true }).first(), { after: 900 });
    // The evidence: the claim type asks for a conversation and a proof of payment; "Ajouter" opens the file
    // picker for that kind (a click on the big drop zone would scroll the whole window, see README "Product bugs").
    const wanted = win.getByTestId("claim-wanted");
    for (const [kind, file] of [
      ["Conversation", "1-conversation-bijoux-hammamet.jpg"],
      ["Preuve de paiement", "2-paiement-d17.jpg"],
    ]) {
      const add = wanted.getByRole("button", { name: new RegExp(kind) });
      await s.reveal(add);
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        s.click(add, { after: 200 }),
      ]);
      await chooser.setFiles(join(DEMO_LIVE, file));
      await win.getByText(file).first().waitFor({ state: "visible", timeout: 20000 });
      await s.hold(1200);
    }
    await page
      .getByText("Lecture de la capture…")
      .first()
      .waitFor({ state: "hidden", timeout: 40000 })
      .catch(() => {});
    await s.hold(1500);
    await s.hover(page.getByTestId("claim-preview"), { hold: 3000 });
    await s.reveal(win.getByRole("checkbox", { name: "J'ai compris qui verra quoi" }));
    await s.hold(1500);
    await s.click(win.getByRole("checkbox", { name: "J'ai compris qui verra quoi" }), {
      after: 900,
    });
    await s.hold(900);
    await s.click(page.getByTestId("claim-send"), { after: 800 });
    const sent = win.getByTestId("claim-sent");
    await sent.waitFor({ state: "visible", timeout: 30000 });
    await s.hold(3000);
    await s.click(sent.getByRole("link", { name: "Voir le litige" }), { after: 800 });
    await page.getByText(CLAIM_TITLE).first().waitFor({ state: "visible", timeout: 30000 });
    await s.settled(1200);
    await s.hold(3500);
    await s.scroll(420, { at: { x: 850, y: 560 } });
    await s.hold(3200);
  },
};

await runIfMain(import.meta.url, scene);
