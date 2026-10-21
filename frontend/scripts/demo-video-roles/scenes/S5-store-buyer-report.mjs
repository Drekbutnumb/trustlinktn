import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { PHOTOS, WORK, defineScene, runIfMain } from "../roles-lib.mjs";

const CHAT = [
  [
    "me",
    "Bonjour, votre commande : chemise en lin blanc, 65 DT + 7 DT de livraison. Livraison vendredi.",
    "09:12",
  ],
  ["them", "D'accord, je confirme pour vendredi.", "09:14"],
  ["me", "Commande confirmée, le livreur vous appelle vendredi matin.", "09:15"],
  ["me", "Le livreur est devant votre porte depuis 10 minutes, vous pouvez répondre ?", "10:31"],
  ["me", "Colis refusé à la livraison, il revient chez moi ce soir.", "10:44"],
];

function chatHtml(contact) {
  const rows = CHAT.map(
    ([side, text, time]) =>
      '<div class="b ' + side + '">' + text + "<span>" + time + "</span></div>",
  ).join("");
  return (
    '<html><body style="margin:0;width:540px;height:960px;background:#ece5dd;font-family:Segoe UI,Arial,sans-serif;position:relative;overflow:hidden">' +
    "<style>.b{max-width:400px;margin:14px 16px;padding:10px 14px 22px;border-radius:12px;font-size:20px;line-height:26px;color:#141414;position:relative}" +
    ".b span{position:absolute;right:10px;bottom:4px;font-size:15px;color:#5a645f}" +
    ".them{background:#fff;margin-right:auto}.me{background:#dcf8c6;margin-left:auto}</style>" +
    '<div style="height:36px;background:#075e54;color:#fff;font-size:18px;padding:8px 16px;box-sizing:border-box">14:32<span style="float:right">4G  87%</span></div>' +
    '<div style="height:74px;background:#075e54;color:#fff;padding:12px 16px;box-sizing:border-box"><div style="display:inline-block;width:50px;height:50px;border-radius:25px;background:#c8c8c8;vertical-align:top"></div>' +
    '<div style="display:inline-block;margin-left:14px"><div style="font-size:24px">' +
    contact +
    '</div><div style="font-size:16px;color:#c8e6dc">en ligne</div></div></div>' +
    '<div style="padding-top:14px">' +
    rows +
    "</div></body></html>"
  );
}

async function makeChat(browser) {
  mkdirSync(WORK, { recursive: true });
  const file = join(WORK, "S5-chat-refused.jpg");
  const context = await browser.newContext({ viewport: { width: 540, height: 960 } });
  const page = await context.newPage();
  await page.setContent(chatHtml("+216 29 510 107"));
  await page.screenshot({ path: file, type: "jpeg", quality: 90 });
  await context.close();
  return file;
}

const tunisDay = (back, locale) =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Africa/Tunis",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
    .format(new Date(Date.now() - back * 24 * 3600 * 1000))
    .split(/[/-]/);

async function freeIncidentDay(s) {
  const mine = await (await s.api("chic_owner")).get("/me/claims?limit=100");
  const used = new Set(mine.map((c) => c.incident_date));
  for (let back = 5; back < 45; back++) {
    const [year, month, day] = tunisDay(back, "en-CA");
    if (!used.has(`${year}-${month}-${day}`)) {
      const [d, m, y] = tunisDay(back, "fr-FR");
      return `${d}${m}${y}`;
    }
  }
  throw new Error("no free incident day for a claim about this buyer");
}

export const scene = defineScene({
  id: "S5",
  slug: "store-buyer-report",
  title: "Check and report a buyer",
  target: 25,
  persona: "chic_owner",
  changesData: true,
  async run(s) {
    const p = s.page;
    const chatFile = await makeChat(s.browser);
    const day = await freeIncidentDay(s);
    const field = p.getByRole("combobox", { name: "Lien de boutique ou numéro" });
    await s.goto("/check", { ready: field });
    await s.type(field, "29 510 107");
    await s.click(p.getByRole("button", { name: "Vérifier", exact: true }));
    const report = p.getByTestId("buyer-report");
    await report.waitFor({ state: "visible", timeout: 30000 });
    s.label(
      "A buyer report, private and watermarked",
      "Reviewed claims only: count, stores, month, outcome; never the reporter or the evidence.",
      { at: "top" },
    );
    await s.hold(2500);

    await s.click(p.getByRole("link", { name: "Signaler cet acheteur" }));
    const win = p.getByTestId("claim-window");
    await win.waitFor({ state: "visible", timeout: 20000 });
    await s.type(win.getByRole("textbox", { name: "Numéro de l'acheteur" }), "29 510 107");
    s.label(
      "Two-sided: stores report buyers",
      "Private, seen by verified stores and by the buyer, who can answer.",
    );
    await s.click(win.getByRole("button", { name: "Valider" }));
    await p
      .getByText("Pas de version publique")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });
    await s.hold(1500);

    await s.timelapse(2, async () => {
      await s.type(
        win.getByRole("textbox", { name: /Racontez avec vos mots/ }),
        "Commande confirmée par WhatsApp, colis refusé à la porte, 7 DT de retour à ma charge.",
      );
      await s.type(win.getByRole("textbox", { name: /Titre/ }), "Colis refusé, retour à ma charge");
      await s.click(win.getByLabel("Date de l'incident"), { fx: 0.12, after: 250 });
      await p.keyboard.type(day, { delay: 60 });
      await s.hold(300);
      await s.click(
        win.getByText("Colis refusé ou acheteur injoignable", { exact: true }).first(),
        { after: 600 },
      );
    });
    const wanted = win.getByTestId("claim-wanted");
    await s.chooseFile(wanted.getByRole("button", { name: /Conversation/ }), chatFile);
    await win
      .getByText("S5-chat-refused.jpg")
      .first()
      .waitFor({ state: "visible", timeout: 20000 });
    await s.hold(500);
    await s.chooseFile(
      wanted.getByRole("button", { name: /Bon de livraison/ }),
      join(PHOTOS, "colis.jpg"),
    );
    await win.getByText("colis.jpg").first().waitFor({ state: "visible", timeout: 20000 });
    await s.hold(700);
    await s.click(win.getByRole("checkbox", { name: "J'ai compris qui verra quoi" }));
    await s.timelapse(6, () =>
      p.waitForFunction(
        () => {
          const b = document.querySelector('[data-testid="claim-send"]');
          return Boolean(b) && !b.disabled;
        },
        null,
        { timeout: 60000 },
      ),
    );
    await s.click(p.getByTestId("claim-send"));
    await win.getByTestId("claim-sent").waitFor({ state: "visible", timeout: 30000 });
    s.label(
      "The buyer can answer",
      "A moderator examines it first; the buyer then sees it and replies with proof.",
    );
    await s.hold(3400);
  },
});

await runIfMain(import.meta.url, scene);
