/**
 * Vérifier (docs/design/verify-desktop.dc.html, build map section 4), against the real backend and the
 * demo seed: a store's report (public, `?q=` opens it), a number's report (private: an account), and
 * the reader's own checks. Words are the app's French messages.
 *
 * Holes filled 2026-10-16: the suggestion list under the box, "Nouveau scan" (N), a short link that
 * can't be matched, the store report's drawn blocks and share card, a proof of purchase
 * (`POST /ratings` with a receipt photo), the buyer report of a verified store.
 */
import { crc32, deflateSync } from "node:zlib";

import { demo, expect, requireBackend, requireDevTools, signInAs, test } from "./fixtures";

/** A tiny PNG whose pixel is random: each run sends a file never used for a rating before. */
function uniquePng(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  const pixel = Buffer.from([
    0,
    ...Array.from({ length: 3 }, () => Math.floor(Math.random() * 256)),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(pixel)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test.beforeEach(({ backend }) => {
  requireBackend(backend);
});

test("a guest checks a store: the report, its state, facts only", async ({ page }) => {
  await page.goto("/check");
  await expect(page.getByRole("heading", { level: 1, name: "Vérifier" })).toBeVisible();
  await page.getByRole("button", { name: "une boutique", exact: true }).click();
  const report = page.getByTestId("store-report");
  await expect(report).toBeVisible();
  await expect(report.getByText("EN BREF")).toBeVisible();
  await expect(report.getByTestId("report-tier")).toBeVisible();
  const text = (await report.innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|voleur/);
});

test("a store link in the address opens its report; 'Pourquoi ce niveau' shows the rule", async ({
  page,
}) => {
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.resolved)}`);
  const report = page.getByTestId("store-report");
  await expect(report).toBeVisible();
  await report.getByRole("button", { name: "Pourquoi ce niveau" }).click();
  await expect(report.getByText("RÈGLE", { exact: true })).toBeVisible();
});

test("a number needs an account and never travels in the address", async ({ page }) => {
  await page.goto("/check");
  await page.getByRole("button", { name: "un numéro", exact: true }).click();
  await expect(page.getByTestId("phone-gate")).toBeVisible();
  expect(page.url()).not.toMatch(/216|\d{8}/);
});

test("a signed-in buyer checks a number privately", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, "buyer_amira");
  await page.goto("/check");
  await page.getByRole("button", { name: "un numéro", exact: true }).click();
  await expect(page.getByTestId("phone-report")).toContainText("Rapport privé");
});

test("the box suggests: a store link, a delivery company, words that are not checked here", async ({
  page,
}) => {
  await page.goto("/check");
  const box = page.getByRole("combobox", { name: "Lien de boutique ou numéro" });
  // the page's keys work once it is hydrated (a dev server takes a moment after "load")
  await expect(async () => {
    await page.keyboard.press("/");
    await expect(box).toBeFocused({ timeout: 500 });
  }).toPass();
  const list = page.getByTestId("verify-suggestions");
  await expect(list.getByText("ASTUCE")).toBeVisible();

  await box.fill("colisexpress");
  await expect(list.getByText("SOCIÉTÉ DE LIVRAISON", { exact: true })).toBeVisible();
  await expect(list.getByRole("option", { name: /ColisExpress/ })).toBeVisible();

  await box.fill("robe beige");
  await expect(list.getByText("PAS ICI")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();

  await box.fill(demo.stores.corroborated);
  await expect(page.getByTestId("verify-suggestions").getByText("VÉRIFIER")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("store-report")).toBeVisible();
});

test("'Nouveau scan' (N) clears the report and focuses the box", async ({ page }) => {
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.corroborated)}`);
  await expect(page.getByTestId("store-report")).toBeVisible();
  await expect(page.getByTestId("scan-strip")).toContainText(demo.stores.corroborated);
  // the key works outside a field: nothing focused
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("n");
  await expect(page.getByTestId("store-report")).toBeHidden();
  const box = page.getByRole("combobox", { name: "Lien de boutique ou numéro" });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("");
  expect(page.url()).not.toContain("q=");
});

test("a short link that can't be matched: paste the page address or send a screenshot", async ({
  page,
}) => {
  await page.goto("/check");
  const box = page.getByRole("combobox", { name: "Lien de boutique ou numéro" });
  await box.fill("fb.me/3xk9Qz");
  await page.getByRole("button", { name: "Vérifier", exact: true }).click();
  const block = page.getByTestId("verify-unresolved");
  await expect(block).toContainText("Ce lien de partage n'a pas pu être relié à une boutique.");
  await expect(block.getByRole("button", { name: "Coller l'adresse de la page" })).toBeVisible();
  await expect(block.getByRole("link", { name: "Envoyer une capture" })).toHaveAttribute(
    "href",
    /disputes%2Fnew%3Fabout%3Dstore|disputes\/new\?about=store/,
  );
});

test("the store report's drawn blocks and its share card", async ({ page }) => {
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.corroborated)}`);
  const report = page.getByTestId("store-report");
  await expect(report.getByTestId("report-counts")).toContainText("×");
  await expect(report.getByTestId("report-answers")).toContainText("RÉPONSES DE LA BOUTIQUE");
  await expect(report.getByTestId("photos-line")).toBeVisible();
  await report.getByTestId("report-share").click();
  const card = page.getByTestId("share-card");
  await expect(card).toContainText("jamais une preuve ni un nom de personne");
  await expect(card.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/\?text=/,
  );
  await expect(card).toContainText("faits seulement");
  const text = (await report.innerText()).toLowerCase();
  expect(text).not.toMatch(/arnaqu|escroc|fraude|voleur/);
});

test("a guest's 'Ajouter une preuve d'achat' goes through sign-in", async ({ page }) => {
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.resolved)}&receipt=1`);
  await expect(page.getByTestId("store-report")).toBeVisible();
  await expect(page.getByTestId("receipt-window")).toBeHidden();
  await expect(page.getByTestId("add-receipt")).toHaveAttribute("href", /sign-in\?next=/);
});

test("a buyer adds a proof of purchase for a store bought outside the Marché", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.resolved)}&receipt=1`);
  const dialog = page.getByTestId("receipt-window");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("receipt-file").setInputFiles({
    name: "recu.png",
    mimeType: "image/png",
    buffer: uniquePng(),
  });
  for (const name of ["Conforme à l'annonce", "Délai de livraison", "Communication", "Emballage"]) {
    await dialog.getByRole("radiogroup", { name }).getByRole("radio", { name: "4 sur 5" }).click();
  }
  await dialog.getByRole("button", { name: "Envoyer la preuve" }).click();
  await expect(dialog.getByTestId("receipt-pending")).toContainText("En attente d'un modérateur");
});

test("a verified store checks a buyer: reviewed rows, watermarked", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/check");
  await page
    .getByRole("combobox", { name: "Lien de boutique ou numéro" })
    .fill(demo.numbers.buyerWithRefusals);
  await page.getByRole("button", { name: "Vérifier", exact: true }).click();
  const buyer = page.getByTestId("buyer-report");
  await expect(buyer).toBeVisible();
  await expect(buyer.getByTestId("private-row").first()).toBeVisible();
  await expect(buyer).toContainText("boutiques différentes");
  await expect(page.getByTestId("watermark")).toBeAttached();
  await expect(page.getByRole("link", { name: "Signaler cet acheteur" })).toBeVisible();
  expect(page.url()).not.toContain(demo.numbers.buyerWithRefusalsDigits);
});

test("a reader who follows the store sees 'Suivie' from the start, in Arabic the brief's Derja too", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  // Amira follows Chic Store in the seed: the report says so before she clicks anything
  await signInAs(page, demo.personas.buyer);
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.resolved)}`);
  const report = page.getByTestId("store-report");
  const follow = report.getByRole("button", { name: "Suivie" });
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  // the finished orders: received by the buyers, the same count as the store page's
  await expect(report).toContainText("commandes reçues par des acheteurs");
  await page.goto(`/ar/check?q=${encodeURIComponent(demo.stores.resolved)}`);
  await expect(page.getByTestId("store-report")).toContainText("بالمختصر");
  await expect(page.getByTestId("store-report")).not.toContainText("Bel mokhtasar");
});
