/**
 * "Mes preuves" and the in-app recorder (project-context 14; no drawing), against the real backend
 * and the demo seed: a buyer keeps the proofs of a purchase outside the platform, attaches them to
 * a claim in one tap (the same files), films an unboxing with the server's time (Chromium's fake
 * camera), and finds the entry points (Mes commandes, the claim window, Vérifier's proof of
 * purchase, the store's pack mode). Words are the app's French messages.
 */
import { crc32, deflateSync } from "node:zlib";

import {
  demo,
  expect,
  expectNoLabels,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";

// Chromium films its own test pattern: no camera, no permission prompt.
test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
  permissions: ["camera", "microphone"],
});

/** A tiny PNG whose pixel is random (each run keeps a new file). */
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
  ihdr[8] = 8;
  ihdr[9] = 2;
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

test("a buyer keeps a purchase outside, then opens a dispute with the same files", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one locker flow, on desktop");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);

  // the entry point in "Mes commandes"
  await page.goto("/orders");
  await page.getByTestId("proofs-link").click();
  await page.waitForURL(/\/proofs$/);
  await expect(page.getByRole("heading", { level: 1, name: "Mes preuves" })).toBeVisible();
  await expect(page.getByTestId("proofs-private")).toBeVisible();

  // "Ajouter un achat": the store link, a few words, the order confirmation
  await page.getByTestId("proofs-add").click();
  const keep = page.getByTestId("keep-window");
  await expect(keep).toBeVisible();
  await keep.getByTestId("keep-store").fill(demo.stores.unknown);
  const label = `Robe noire e2e ${Date.now()}`;
  await keep.getByTestId("keep-label").fill(label);
  await keep.getByTestId("keep-file").setInputFiles({
    name: "confirmation.png",
    mimeType: "image/png",
    buffer: uniquePng(),
  });
  await expect(keep.getByTestId("keep-files")).toContainText("confirmation.png");
  await expect(keep.getByTestId("keep-save")).toBeEnabled();
  await keep.getByTestId("keep-save").click();
  await expect(keep).toBeHidden();

  const card = page.getByTestId("proof-purchase").filter({ hasText: label });
  await expect(card).toBeVisible();
  await expect(card.getByTestId("proof-file")).toHaveCount(1);
  await expect(card.getByTestId("proof-level")).toHaveText("Niveau 1");
  await expectNoLabels(page);

  // one tap: the claim window opens with the same file in its proofs, the store link ready
  await card.getByTestId("proof-dispute").click();
  await page.waitForURL(/\/disputes\/new\?about=store&proofs=/);
  await expect(page.getByTestId("claim-proof")).toHaveCount(1);
  await expect(page.locator("#cl-target")).toHaveValue(/nouvelle\.boutique\.demo/);
  await expect(page.getByTestId("from-locker")).toBeVisible();

  // tidy up: the purchase leaves the locker (its file stays the buyer's evidence)
  await page.goto("/proofs");
  await card.getByTestId("proof-remove").click();
  await card.getByTestId("proof-remove-yes").click();
  await expect(card).toHaveCount(0);
});

test("a buyer films an unboxing: the server's times and level 2", async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "the fake camera is Chromium's");
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  await page.goto("/proofs");
  await page.getByTestId("proofs-add").click();
  const keep = page.getByTestId("keep-window");
  const label = `Colis e2e ${Date.now()}`;
  await keep.getByTestId("keep-label").fill(label);
  await keep.getByTestId("keep-save").click();
  const card = page.getByTestId("proof-purchase").filter({ hasText: label });
  await expect(card).toBeVisible();

  await card.getByTestId("proof-film").click();
  const rec = page.getByTestId("recorder-window");
  await expect(rec).toBeVisible();
  await rec.getByTestId("recorder-camera").click();
  await rec.getByTestId("recorder-start").click();
  await expect(rec.getByTestId("recorder-clock")).toBeVisible();
  await page.waitForTimeout(2500);
  await rec.getByTestId("recorder-stop").click();
  await expect(rec.getByTestId("recorder-done")).toContainText("Vidéo gardée", { timeout: 30_000 });
  await rec.getByTestId("recorder-close").click();

  await expect(card.getByTestId("proof-captured")).toBeVisible();
  await expect(card.getByTestId("proof-level")).toHaveText("Niveau 2");
  await expect(card.getByTestId("proof-times")).toContainText("Serveur");

  await card.getByTestId("proof-remove").click();
  await card.getByTestId("proof-remove-yes").click();
  await expect(card).toHaveCount(0);
});

test("the entry points: an order, the claim window, Vérifier, the pack mode", async ({
  page,
  request,
}) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.buyer);
  // the claim window: "Depuis mes preuves" beside the drop zone
  await page.goto("/disputes/new?about=store");
  await expect(page.getByTestId("from-locker")).toBeVisible();
  await page.getByTestId("from-locker").click();
  await expect(page.getByTestId("proof-picker")).toBeVisible();
  await page.keyboard.press("Escape");

  // Vérifier's proof of purchase takes a kept receipt too
  await page.goto(`/check?q=${encodeURIComponent(demo.stores.resolved)}&receipt=1`);
  await expect(page.getByTestId("receipt-window").getByTestId("from-locker")).toBeVisible();

  // one of her orders: "Mes preuves" with "Garder une preuve" and "Filmer le déballage"
  await page.goto("/orders");
  await expect(page.getByTestId("orders-facts")).toBeVisible();
  const first = page.locator('a[href*="/orders/"]').first();
  if (await first.count()) {
    await first.click();
    await page.waitForURL(/\/orders\/[0-9a-f-]+/);
    // the right column is drawn twice (wide: the column; narrow: under the order): the one shown
    const block = page.getByTestId("order-proofs").filter({ visible: true });
    await expect(block).toBeVisible();
    await expect(block.getByTestId("order-keep-proof")).toBeVisible();
    await expect(block.getByTestId("order-film")).toBeVisible();
  }
});

test("a store's pack mode offers 'Filmer l'emballage'", async ({ page, request }) => {
  await requireDevTools(request);
  await signInAs(page, demo.personas.verifiedStoreOwner);
  await page.goto("/dashboard/orders");
  await page.getByTestId("pack-open").click();
  const pack = page.getByTestId("pack-mode");
  await expect(pack).toBeVisible();
  const rows = pack.getByTestId("pack-row");
  if (await rows.count()) {
    await expect(rows.first().getByTestId("pack-film")).toBeVisible();
    await rows.first().getByTestId("pack-film").click();
    await expect(page.getByTestId("pack-recorder")).toBeVisible();
    await page.getByRole("button", { name: "Fermer la caméra" }).click();
    await expect(page.getByTestId("pack-recorder")).toBeHidden();
  }
});
