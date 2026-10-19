// Screenshots of the General Introduction / Chapter 1 and Chapter 3 (docs/report/screens/c1.md and c3.md), in both
// themes and on both clients: the website (1440 x 900, <name>.png and <name>-dark.png) and the phone app
// (375 x 812, <name>-app.png and <name>-app-dark.png). Read from the running e2e copy, nothing is confirmed or sent.
//
//   node docs/report/tools/shots/shots-c1c3.mjs [name ...]      (from D:\trustlinktn; no name = every shot)
//
// Ids (cases, claims, orders) are read at run time from the API; a sign-up number is drawn from the clock (or taken
// from SIGNUP_PHONE_WEB / SIGNUP_PHONE_APP), the SMS code from GET /dev/inbox.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  API,
  appPage,
  chromium,
  hideDevPanels,
  outFile,
  settle,
  shot,
  token,
  webPage,
} from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const REPO = join(here, "../../../..");
const APP_DEV_PANELS = ['[data-testid="demo-personas"]', '[data-testid="signup-demo"]'];

// ---------------------------------------------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------------------------------------------

/** A Tunisian number nobody has ("22 999 NNN"): one for the website passes, one for the app passes. */
const DRAW = 100 + (Date.now() % 800);
const PHONES = {
  web: process.env.SIGNUP_PHONE_WEB ?? `22999${DRAW}`,
  app: process.env.SIGNUP_PHONE_APP ?? `22999${100 + ((DRAW - 100 + 1) % 800)}`,
};

/** The newest SMS of the dev inbox sent to `digits`: `{at, code}` or null. */
async function newestSms(request, digits) {
  const res = await request.get(`${API}/api/v1/dev/inbox?limit=50`);
  const items = await res.json();
  const sms = items.find((i) => i.channel === "sms" && i.to.replace(/\D/g, "").endsWith(digits));
  if (!sms) return null;
  return { at: sms.at, code: sms.text.match(/\b(\d{6})\b/)?.[1] ?? null };
}

/** Waits for an SMS newer than `before` (what `newestSms` returned before the send) and returns its code. */
async function freshCode(page, request, digits, before) {
  for (let i = 0; i < 60; i += 1) {
    const sms = await newestSms(request, digits);
    if (sms?.code && sms.at !== before?.at) return sms.code;
    await page.waitForTimeout(250);
  }
  throw new Error(`no new SMS for +216${digits} in the dev inbox (rate limit? 3 sends per number per 10 minutes)`);
}

/** The id of the first item of an API list matching `pick`. */
async function apiGet(request, tok, path) {
  const res = await request.get(`${API}/api/v1${path}`, { headers: { Authorization: `Bearer ${tok}` } });
  if (res.status() !== 200) throw new Error(`GET ${path}: ${res.status()} ${await res.text()}`);
  return res.json();
}

/** The cheat sheet line "Step N: <text>" of the seed -> the id on the next line (when the seed file is given). */
function cheatId(startsWith) {
  const file = process.env.SEED_SHEET;
  if (!file) return null;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const i = lines.findIndex((l) => l.trim().startsWith(startsWith));
  return i >= 0 ? (lines[i + 1] ?? "").trim() : null;
}

/** Removes focus rings and carets: a shot never shows a field that is only focused. */
async function blurAll(page) {
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.waitForTimeout(250);
}

/** Scrolls the nearest scrolling ancestor of `locator` so that its element sits `offset` px below that ancestor's top. */
async function scrollToTop(locator, offset = 8) {
  await locator.evaluate((el, off) => {
    let parent = el.parentElement;
    while (parent) {
      const scrolls = /(auto|scroll)/.test(getComputedStyle(parent).overflowY);
      if (scrolls && parent.scrollHeight > parent.clientHeight + 4) break;
      parent = parent.parentElement;
    }
    if (!parent) {
      window.scrollBy(0, el.getBoundingClientRect().top - off);
      return;
    }
    parent.scrollTop += el.getBoundingClientRect().top - parent.getBoundingClientRect().top - off;
  }, offset);
  await locator.page().waitForTimeout(300);
}

/** The app page in the shot's theme, signed in as `persona` (or signed out), its dev boxes hidden after each load. */
async function openApp(browser, theme, persona, path, { locale = "fr", wait = 1200 } = {}) {
  const { context, page } = await appPage(browser, { theme, persona, locale });
  await page.goto(path);
  await settle(page, wait);
  await hideDevPanels(page, APP_DEV_PANELS);
  return { context, page };
}

const tid = (page, id) => page.locator(`[data-testid="${id}"]`);

// ---------------------------------------------------------------------------------------------------------------
// c1-landing
// ---------------------------------------------------------------------------------------------------------------

/** The landing page as it opens; in the app, "/" opens Accueil (guests too): its scanner box is the same entry. */
export async function c1Landing(browser, theme) {
  const saved = [];
  {
    const { context, page } = await webPage(browser, { theme });
    await page.goto("/");
    await settle(page, 1500);
    await blurAll(page);
    saved.push(await shot(page, outFile("c1-landing", { theme })));
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, null, "/", { wait: 1800 });
    await page.waitForURL(/\/home/);
    await settle(page, 1200);
    saved.push(await shot(page, outFile("c1-landing", { theme, device: "app" })));
    await context.close();
  }
  return saved;
}

// ---------------------------------------------------------------------------------------------------------------
// c3-signup-profile
// ---------------------------------------------------------------------------------------------------------------

const SIGNUP = {
  storeName: "Atelier Nour",
  fullName: "Nour Ben Salah",
  nickname: "nour.atelier",
  email: "nour.atelier@exemple.tn",
  password: "jasmin-Mer-47",
};

export async function c3SignupProfile(browser, theme) {
  const saved = [];
  const digits = PHONES.web;
  {
    const { context, page } = await webPage(browser, { theme, height: 1300 });
    await page.goto("/sign-up");
    await settle(page);
    await page.getByLabel("Numéro de téléphone").fill(digits);
    const before = await newestSms(context.request, digits);
    await page.getByRole("button", { name: "Recevoir le code par SMS" }).click();
    const code = await freshCode(page, context.request, digits, before);
    await page.getByRole("textbox", { name: "Code reçu par SMS" }).fill(code);
    await page.getByRole("region", { name: "Votre profil" }).waitFor();
    await page.getByRole("radiogroup", { name: "Vous êtes" }).getByRole("radio", { name: /Boutique/ }).click();
    await page.getByRole("radio", { name: /Non, elle commence ici/ }).click();
    await page.getByLabel("Nom de votre boutique").fill(SIGNUP.storeName);
    await page.getByLabel("Nom complet").fill(SIGNUP.fullName);
    await page.getByLabel("Pseudo").fill(SIGNUP.nickname);
    await page.getByText("Disponible").waitFor();
    await page.getByLabel("E-mail").fill(SIGNUP.email);
    await page.getByLabel("Mot de passe", { exact: true }).fill(SIGNUP.password);
    await page.getByLabel("Confirmer").fill(SIGNUP.password);
    await page.getByText("Mot de passe très solide").waitFor();
    await settle(page, 900);
    await blurAll(page);
    // the step stack and the monitor, from the eyebrow to just above "Créer mon compte" (never pressed)
    const button = await page.getByRole("button", { name: "Créer mon compte" }).boundingBox();
    const clip = { x: 28, y: 104, width: 1384, height: Math.round(button.y - 8 - 104) };
    saved.push(await shot(page, outFile("c3-signup-profile", { theme }), { clip }));
    await context.close();
  }
  saved.push(...(await signupApp(browser, theme)));
  return saved;
}

/** The app's sign-up: the same facts, one screen per part; the profile's first page shows the store kind and its name. */
async function signupApp(browser, theme) {
  const digits = PHONES.app;
  const { context, page } = await openApp(browser, theme, null, "/sign-up");
  await page.getByLabel("Numéro de téléphone").first().fill(digits);
  await page.waitForTimeout(300);
  const before = await newestSms(context.request, digits);
  await tid(page, "signup-send-code").click();
  const code = await freshCode(page, context.request, digits, before);
  await page.waitForTimeout(500);
  await page.keyboard.type(code, { delay: 60 });
  await tid(page, "profile-page-type").waitFor({ timeout: 15000 });
  await tid(page, "account-type-store").click();
  await tid(page, "store-kind-here").click();
  await page.getByLabel("Nom de votre boutique").fill(SIGNUP.storeName);
  await page.getByText(/Bon nom pour l'instant/).waitFor();
  await tid(page, "profile-next").click();
  await page.getByLabel("Nom complet").fill(SIGNUP.fullName);
  await page.getByLabel("Pseudo").fill(SIGNUP.nickname);
  await page.getByText("Disponible").waitFor();
  await tid(page, "profile-next").click();
  await page.getByLabel("E-mail").fill(SIGNUP.email);
  await tid(page, "profile-next").click();
  await page.getByLabel("Mot de passe", { exact: true }).fill(SIGNUP.password);
  await page.getByLabel("Confirmer").fill(SIGNUP.password);
  await page.getByText("Mot de passe très solide").first().waitFor();
  // back to the first page (what was typed stays): the store kind and its name, as on the website's step
  for (let i = 0; i < 3; i += 1) await tid(page, "signup-back").click();
  await tid(page, "profile-page-type").waitFor();
  await blurAll(page);
  await scrollToTop(page.getByText("Vous êtes", { exact: true }).first(), 6);
  await settle(page, 700);
  const file = await shot(page, outFile("c3-signup-profile", { theme, device: "app" }));
  await context.close();
  return [file];
}

// ---------------------------------------------------------------------------------------------------------------
// c3-setup-window
// ---------------------------------------------------------------------------------------------------------------

/** "Vérifier ma boutique" pressed on /setup: the window with the code to publish (nothing pressed inside). */
export async function c3SetupWindow(browser, theme) {
  const saved = [];
  {
    const { context, page } = await webPage(browser, { theme, persona: "atelier_owner" });
    await page.goto("/setup");
    await settle(page, 1200);
    await page.getByRole("button", { name: "Vérifier ma boutique" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Publiez ce code sur votre page.").waitFor();
    await settle(page, 1000);
    await blurAll(page);
    const box = await dialog.boundingBox();
    const pad = 26;
    saved.push(
      await shot(page, outFile("c3-setup-window", { theme }), {
        clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
      }),
    );
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, "atelier_owner", "/setup", { wait: 1800 });
    await tid(page, "verify-store").click();
    await page.getByText("Publiez ce code sur votre page.").waitFor();
    await settle(page, 1000);
    saved.push(await shot(page, outFile("c3-setup-window", { theme, device: "app" })));
    await context.close();
  }
  return saved;
}

// ---------------------------------------------------------------------------------------------------------------
// c3-mod-ownership (staff page: website only)
// ---------------------------------------------------------------------------------------------------------------

/** newshop_owner's ownership request open, "Approuver" pressed, a ready reason chosen and the box ticked; never confirmed. */
export async function c3ModOwnership(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "moderator" });
  await page.goto("/moderation/stores?part=ownership");
  await settle(page, 1500);
  await page.getByText("@nouveau.shop.demo").first().click();
  await page.getByRole("heading", { name: "@nouveau.shop.demo" }).first().waitFor();
  await settle(page, 900);
  await page.getByRole("button", { name: /^Approuver/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Approuver la vérification de").waitFor();
  await dialog.getByText("est visible dans la bio de").first().click();
  await dialog.getByRole("checkbox").check();
  await settle(page, 800);
  await blurAll(page);
  const box = await dialog.boundingBox();
  const clip = { x: box.x - 30, y: box.y - 30, width: 930, height: box.height + 60 };
  const file = await shot(page, outFile("c3-mod-ownership", { theme }), { clip });
  await context.close();
  return [file];
}

// ---------------------------------------------------------------------------------------------------------------
// c3-setup-steps
// ---------------------------------------------------------------------------------------------------------------

/** "Mise en route" of jasmin_owner (2 of 4 done): the step "Les retours" open, the shop front and the live page beside. */
export async function c3SetupSteps(browser, theme) {
  const saved = [];
  {
    const { context, page } = await webPage(browser, { theme, persona: "jasmin_owner" });
    await page.goto("/setup");
    await settle(page, 1500);
    await page.getByRole("button", { name: /L.enseigne/ }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Les retours/ }).click();
    await page.getByPlaceholder("Ou écrivez la vôtre, en deux phrases.").waitFor();
    await settle(page, 1000);
    await blurAll(page);
    // the checklist card and the right column, the left menu cut (16:10)
    saved.push(
      await shot(page, outFile("c3-setup-steps", { theme }), {
        clip: { x: 363, y: 245, width: 995, height: 622 },
      }),
    );
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, "jasmin_owner", "/setup", { wait: 1800 });
    await tid(page, "step-returns").click();
    await page.waitForTimeout(600);
    await blurAll(page);
    await scrollToTop(tid(page, "setup-card"), 8);
    await settle(page, 800);
    saved.push(await shot(page, outFile("c3-setup-steps", { theme, device: "app" })));
    await context.close();
  }
  return saved;
}

// ---------------------------------------------------------------------------------------------------------------
// c3-claim-window
// ---------------------------------------------------------------------------------------------------------------

const CLAIM = {
  store: "https://www.instagram.com/chic.store.demo/",
  story:
    "J'ai commandé une robe le 13 octobre et payé 71 DT par D17. Le vendeur m'a demandé de l'appeler au 55 123 456 pour la livraison. Depuis, aucune réponse et le colis n'est jamais arrivé.",
  title: "Payé 71 DT par D17, colis jamais reçu",
  date: "2026-10-13",
  amount: "71",
  file: join(REPO, "data/demo-live/2-paiement-d17.jpg"),
};

/** The claim window of buyer_amira filled as in demo scene 23, never sent: a store, a story with a number, a title, a date, a screenshot. */
export async function c3ClaimWindow(browser, theme) {
  const saved = [];
  {
    // taller than the usual 900 px so that the window shows the header of "Les preuves" (with its proof count) too
    const { context, page } = await webPage(browser, { theme, persona: "buyer_amira", height: 1130 });
    await page.goto("/disputes/new");
    await settle(page, 1500);
    const link = page.getByPlaceholder(/Lien de la boutique/);
    await link.fill(CLAIM.store);
    await link.press("Enter");
    await page.getByText("Elle pourra répondre avec ses preuves").waitFor();
    await page.getByRole("textbox", { name: /Racontez avec vos mots/ }).fill(CLAIM.story);
    await page.getByPlaceholder(/Robe reçue dans une autre couleur/).fill(CLAIM.title);
    await page.locator('input[type="date"]').fill(CLAIM.date);
    await page.getByRole("textbox", { name: /Montant/ }).fill(CLAIM.amount);
    await page.locator('input[type="file"]').first().setInputFiles(CLAIM.file);
    await page.getByText("1 preuve · publique seulement en copie masquée").waitFor({ timeout: 20000 });
    await settle(page, 2000);
    await blurAll(page);
    const box = await page.getByRole("dialog").boundingBox();
    const pad = 8;
    saved.push(
      await shot(page, outFile("c3-claim-window", { theme }), {
        clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
      }),
    );
    await context.close();
  }
  {
    // the app asks the same things in four steps; its last one, "Avant d'envoyer", holds the public card and the checklist
    const { context, page } = await openApp(browser, theme, "buyer_amira", "/disputes/new", { wait: 1800 });
    const target = page.getByPlaceholder("https://");
    await target.fill(CLAIM.store);
    await target.press("Enter");
    await page.getByText("Elle pourra répondre avec ses preuves").waitFor();
    await tid(page, "claim-next").click();
    await page.getByRole("textbox", { name: /Racontez avec vos mots/ }).fill(CLAIM.story);
    await page.getByPlaceholder(/Robe reçue dans une autre couleur/).fill(CLAIM.title);
    await tid(page, "claim-date").click();
    await tid(page, "claim-day-2026-10-13").click();
    await page.getByRole("textbox", { name: /Montant/ }).fill(CLAIM.amount);
    await tid(page, "claim-next").click();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), tid(page, "claim-gallery").click()]);
    await chooser.setFiles(CLAIM.file);
    await page.getByText("1 preuve", { exact: true }).first().waitFor({ timeout: 20000 });
    await settle(page, 1500);
    await tid(page, "claim-next").click();
    await page.getByText("7 sur 8 prêts").waitFor();
    await settle(page, 1200);
    await blurAll(page);
    saved.push(await shot(page, outFile("c3-claim-window", { theme, device: "app" })));
    await context.close();
  }
  return saved;
}

// ---------------------------------------------------------------------------------------------------------------
// c3-mod-case (staff page: website only)
// ---------------------------------------------------------------------------------------------------------------

/** The id of the Electro claim waiting in the moderation queue (cheat sheet "Step 5"), read from the moderator's queue. */
async function electroClaimId(request) {
  const fromSheet = cheatId("Step 5: claim waiting in the moderation queue (Electro)");
  if (fromSheet) return fromSheet;
  const tok = await token(request, "moderator");
  const queue = await apiGet(request, tok, "/moderation/claims");
  const hit =
    queue.find((i) => /^Casque payé/.test(i.claim.title)) ??
    queue.find(
      (i) =>
        i.claim.platform === "facebook" &&
        !i.claim.type &&
        i.label_words_found.length === 0 &&
        i.evidence_count >= 2 &&
        i.other_claims_on_target >= 2,
    );
  if (!hit) throw new Error("the Electro claim is not in the moderator's queue (already decided?)");
  return hit.claim.id;
}

/** The Electro claim open, the box "Boutique vue dans les preuves" ticked, "Approuver" pressed: the dialog, never confirmed. */
export async function c3ModCase(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "moderator" });
  const id = await electroClaimId(context.request);
  await page.goto(`/moderation/claims/${id}`);
  await settle(page, 1800);
  await page.getByRole("checkbox").first().check();
  await page.waitForTimeout(400);
  await page.getByTestId("decide-approve").click();
  const dialog = page.getByTestId("mod-claim-dialog");
  await dialog.locator('[data-slot="dialog-title"]').waitFor();
  await settle(page, 900);
  await blurAll(page);
  const box = await dialog.boundingBox();
  const x = Math.max(0, box.x - 30);
  const clip = { x, y: Math.max(0, box.y - 30), width: Math.min(1000, 1440 - x), height: box.height + 60 };
  const file = await shot(page, outFile("c3-mod-case", { theme }), { clip });
  await context.close();
  return [file];
}

// ---------------------------------------------------------------------------------------------------------------
// c3-mod-evidence (staff page: website only)
// ---------------------------------------------------------------------------------------------------------------

/** The ids of the files of the Bijoux Lina claim (cheat sheet "Moderator scene M1"), the conversation screenshot first. */
async function bijouxFileIds(request) {
  const tok = await token(request, "moderator");
  let claimId = cheatId("Moderator scene M1: the claim with the buyer's own masks");
  if (!claimId) {
    const queue = await apiGet(request, tok, "/moderation/claims");
    claimId = queue.find((i) => /^Bracelet doré/.test(i.claim.title))?.claim.id;
  }
  if (!claimId) throw new Error("the Bijoux Lina claim (buyer's own masks) is not in the moderator's queue");
  const detail = await apiGet(request, tok, `/moderation/claims/${claimId}`);
  const files = detail.entries.flatMap((e) => e.evidence ?? []).filter((f) => f.viewable);
  files.sort((a, b) => (b.kind === "chat_screenshot") - (a.kind === "chat_screenshot"));
  return files.map((f) => f.id);
}

/** The Bijoux Lina conversation in the masking tool: the sender's own zones, the proposed zones, nothing published. */
export async function c3ModEvidence(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "moderator", height: 700 });
  const ids = await bijouxFileIds(context.request);
  let found = false;
  for (const id of ids) {
    await page.goto(`/moderation/evidence/${id}`);
    await settle(page, 1800);
    if (await page.getByTestId("reporter-masks").count()) {
      found = true;
      break;
    }
  }
  if (!found) throw new Error("no file of the claim shows the sender's own zones");
  const boxes = page.getByTestId("box-list");
  await boxes.waitFor();
  await page.getByTestId("mask-image").waitFor();
  await scrollToTop(boxes, 14);
  await settle(page, 1200);
  await blurAll(page);
  const panel = await page.getByTestId("evidence-case").boundingBox();
  const clip = { x: panel.x, y: 0, width: panel.width, height: 700 };
  const file = await shot(page, outFile("c3-mod-evidence", { theme }), { clip });
  await context.close();
  return [file];
}

// ---------------------------------------------------------------------------------------------------------------
// c3-dispute-answer
// ---------------------------------------------------------------------------------------------------------------

const ANSWER = {
  text: "La jupe a été préparée en taille M le 13 octobre. La photo du colis avant l'envoi et le bon de livraison indiquent la taille M. Nous demandons à l'acheteur une photo de l'étiquette reçue.",
  file: join(REPO, "backend/app/demo/photos/colis.jpg"),
};

/** The case number of the public dispute Chic Store has to answer (Mehdi's, "Non vérifié"), from its task list. */
async function disputeToAnswer(request) {
  const tok = await token(request, "chic_owner");
  const today = await apiGet(request, tok, "/me/store/today");
  const tasks = today.groups.flatMap((g) => g.tasks).filter((t) => t.kind === "dispute_to_answer" && t.claim);
  const task = tasks.find((t) => /Jupe/.test(t.claim.title)) ?? tasks[0];
  if (!task) throw new Error("chic_owner has no public dispute to answer (already answered?)");
  return task.claim.case_number;
}

/** Mehdi's dispute as the store: the band with the turn clock, the claim, the composer filled (text + one proof), never published. */
export async function c3DisputeAnswer(browser, theme) {
  const saved = [];
  const request = (await webPage(browser, { theme })).context.request;
  const caseNumber = await disputeToAnswer(request);
  {
    // a short window (620 px) so that the page can scroll far enough to put the verification line right under the band
    const { context, page } = await webPage(browser, { theme, persona: "chic_owner", height: 620 });
    await page.goto(`/disputes/${caseNumber}`);
    await page.getByTestId("dispute-composer").waitFor();
    await settle(page, 1500);
    await page.getByRole("textbox", { name: "Votre texte" }).fill(ANSWER.text);
    await page.getByTestId("dispute-composer").locator('input[type="file"]').setInputFiles(ANSWER.file);
    await page.getByText("colis.jpg").first().waitFor({ timeout: 20000 });
    await settle(page, 1500);
    await blurAll(page);
    // the band and the note under it stay on top while the thread scrolls under them: stop where only blank space
    // is under the note (the verification line starts right below it), so the view is band, verification, composer
    await scrollToTop(page.getByText("avant toute publication").first(), 144);
    await settle(page, 800);
    const composer = await page.getByTestId("dispute-composer").boundingBox();
    const column = await page.getByTestId("dispute-band").boundingBox();
    const clip = {
      x: column.x - 8,
      y: Math.max(0, Math.round(column.y) - 4),
      width: column.width + 16,
      height: Math.round(composer.y + composer.height + 18 - Math.max(0, Math.round(column.y) - 4)),
    };
    saved.push(await shot(page, outFile("c3-dispute-answer", { theme }), { clip }));
    await context.close();
  }
  {
    const { context, page } = await openApp(browser, theme, "chic_owner", `/disputes/${caseNumber}`, { wait: 2500 });
    await tid(page, "action-cta").click();
    await tid(page, "dispute-composer").waitFor();
    await page.getByRole("textbox", { name: "Votre texte" }).fill(ANSWER.text);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), tid(page, "composer-file").click()]);
    await chooser.setFiles(ANSWER.file);
    // the app shows the proof as a thumbnail; "Il manque : le texte et une preuve" goes away once it is attached
    await page.getByText(/Il manque/).waitFor({ state: "detached", timeout: 20000 });
    await settle(page, 1500);
    await blurAll(page);
    saved.push(await shot(page, outFile("c3-dispute-answer", { theme, device: "app" })));
    await context.close();
  }
  return saved;
}

// ---------------------------------------------------------------------------------------------------------------
// registry and runner
// ---------------------------------------------------------------------------------------------------------------

export const SHOTS = {
  "c1-landing": c1Landing,
  "c3-signup-profile": c3SignupProfile,
  "c3-setup-window": c3SetupWindow,
  "c3-mod-ownership": c3ModOwnership,
  "c3-setup-steps": c3SetupSteps,
  "c3-claim-window": c3ClaimWindow,
  "c3-mod-case": c3ModCase,
  "c3-mod-evidence": c3ModEvidence,
  "c3-dispute-answer": c3DisputeAnswer,
};

async function main() {
  const wanted = process.argv.slice(2);
  const names = wanted.length ? wanted : Object.keys(SHOTS);
  // --lang so that the date fields of the website read dd/mm/yyyy like the French interface
  const browser = await chromium.launch({ args: ["--lang=fr-FR"] });
  const failed = [];
  for (const name of names) {
    const fn = SHOTS[name];
    if (!fn) {
      console.error(`unknown shot ${name}; known: ${Object.keys(SHOTS).join(", ")}`);
      failed.push(name);
      continue;
    }
    for (const theme of ["light", "dark"]) {
      try {
        const files = await fn(browser, theme);
        console.log(`${name} [${theme}]: ${files.join(", ")}`);
      } catch (error) {
        failed.push(`${name} [${theme}]`);
        console.error(`${name} [${theme}] FAILED: ${error?.stack ?? error}`);
      }
    }
  }
  await browser.close();
  if (failed.length) {
    console.error(`failed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
