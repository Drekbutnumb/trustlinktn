/**
 * Landing page flows, against the real backend with the demo seed (docs/demo-script.md). Every
 * scenario below is active: `pnpm e2e` runs them with the backend up and seeded. A scenario that
 * needs the API calls `requireBackend(backend)` first and is skipped, with the reason, when it is
 * down; the others (gates, theme, languages, phone layout) run without it.
 *
 * The scan scenarios first read `POST /lookup/store` themselves (`lookupStore`) and compare the
 * console with that answer, so they assert the seed's facts rather than a copy of them.
 *
 * Projects (playwright.config.ts): `chromium` = desktop 1440x900, `phone` = Pixel 7. Each
 * `describe` block gates itself on `isMobile`: the desktop blocks run in `chromium`, the `phone`
 * block in `phone`.
 *
 * Adding a scenario: a `test(...)` in the block of its layout (or a new `describe` with the same
 * `isMobile` gate); locators through the `landing` page object and the drawing's roles and French
 * copy (fixtures.ts); inputs from `demo.*` (the seed, never a real person); numbers read from the
 * API rather than typed in; `expectNoLabels(page)` on every public state. A screen that is not
 * built yet keeps a placeholder under `test.skip(true, ...)`, like the sign-in block at the end.
 */
import {
  demo,
  expect,
  expectNoLabels,
  frConsole,
  historyMonthLabel,
  lookupStore,
  monthLabel,
  requireBackend,
  requireDevTools,
  signInAs,
  test,
} from "./fixtures";
import { isBuiltRoute } from "../src/lib/routes";

const ASSISTANT_ENDPOINT = "/api/v1/ai/assistant";
const LOOKUP_ENDPOINT = "/api/v1/lookup/";

/**
 * Pages of the web app an assistant action may open: the ones that are built (`BUILT_ROUTES` in
 * src/lib/routes.ts, read here through `isBuiltRoute`; docs/frontend-architecture.md section 15).
 * The backend names its routes after the API (`/check`, `/signin`, `/help/tiers`...); the app
 * translates them (src/features/assistant/data.ts `ACTION_ROUTES`) and hides the ones whose page
 * does not exist yet, so a rendered button never carries a backend-only path and never opens the
 * 404 page.
 */

test.describe("scan console (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("scan the demo store -> corroborated report", async ({
    page,
    landing,
    backend,
    request,
  }) => {
    requireBackend(backend);
    // 0. The truth: what the API answers for the corroborated demo store.
    const truth = await lookupStore(request, demo.stores.corroborated);
    const side = truth.claims_by_buyers;
    const store = truth.store;
    const photos = truth.photos;
    expect(side.tier, "the seed's corroborated store").toBe("corroborated");
    expect(store, "store facts come with a store lookup").not.toBeNull();
    expect(photos, "photo facts come with a store lookup").not.toBeNull();
    if (!store || !photos) return;

    // 1. Open the landing page: the console is idle (radar, "EN ATTENTE", 4 checks, example chips).
    await landing.goto();
    await expect(landing.console).toBeVisible();
    await landing.expectIdle();
    await expect(landing.console.getByText("Essayer :")).toBeVisible();
    await expect(landing.levelMap).not.toHaveAttribute("data-current-tier", /./);

    // 2. Paste the corroborated demo store: the platform is detected under the paste box.
    await landing.input.fill(demo.stores.corroborated);
    await expect(landing.detected).toContainText(/tiktok/i);

    // 3. Press "Scanner": the theatre runs (scan beam + mono log + 4 steps), then the report.
    await landing.scanButton.click();
    await expect(landing.console.getByText(/reconnu/i).first()).toBeVisible();
    await expect(landing.console.getByText("Rapport prêt", { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 4. The level strip: chip + sentence with the API's reviewed count. The count is claims
    //    (`reviewed_total`), never reporters: the sentence says "signalements examinés, de sources
    //    indépendantes" (the API does not return the number of independent reporters).
    const chip = landing.console.getByText("Signalements corroborés", { exact: true });
    await expect(chip).toBeVisible({ timeout: 15_000 });
    const reviewedWords =
      side.reviewed_total === 1
        ? "1 signalement examiné"
        : `${side.reviewed_total} signalements examinés`;
    await expect(
      landing.console.getByText(
        `${reviewedWords}, de sources indépendantes, confirmés par un modérateur`,
        { exact: true },
      ),
    ).toBeVisible();
    await expect(landing.console.getByText(/\d+ indépendants/)).toHaveCount(0);

    // 5. One chip per reviewed claim type, "<label> · <count>", nothing invented.
    const typeChips = landing.console.locator("[data-slot='claim-types']");
    for (const [code, count] of Object.entries(side.by_type)) {
      await expect(typeChips.getByText(`${frConsole.claimType(code)} · ${count}`)).toBeVisible();
    }
    expect(await typeChips.locator("> *").count()).toBe(Object.keys(side.by_type).length);

    // 6. The four tiles: replies, buyer-confirmed orders, name changes, reused photos.
    await expect(landing.tile("replies")).toHaveAttribute(
      "data-value",
      `${store.answered}/${side.reviewed_total}`,
    );
    await expect(landing.tile("orders")).toHaveAttribute(
      "data-value",
      String(truth.commerce?.orders_delivered_confirmed ?? 0),
    );
    await expect(landing.tile("nameChanges")).toHaveAttribute(
      "data-value",
      String(store.name_changes),
    );
    await expect(landing.tile("photos")).toHaveAttribute(
      "data-value",
      photos.photos_indexed > 0
        ? `${photos.also_on_other_stores}/${photos.photos_indexed}`
        : String(photos.also_on_other_stores),
    );

    // 7. Header line: the API's display, the former name, "vue depuis <month>".
    await expect(landing.console.getByText(truth.display, { exact: true })).toBeVisible();
    if (store.previous_handles.length) {
      await expect(
        landing.console.getByText(`ancien nom ${store.previous_handles[0]}`, { exact: true }),
      ).toBeVisible();
    }
    if (store.first_seen) {
      await expect(
        landing.console.getByText(`vue depuis ${monthLabel(store.first_seen)}`, { exact: true }),
      ).toBeVisible();
    }

    // 8. Identity tree: current handle in red, every former name under it.
    const tree = landing.console.locator("[data-slot='identity-tree']");
    if (store.previous_handles.length) {
      await expect(tree).toBeVisible();
      await expect(tree.getByText(store.current_handle ?? "", { exact: true })).toBeVisible();
      for (const former of store.previous_handles) {
        await expect(tree.getByText(former, { exact: true })).toBeVisible();
      }
      await expect(tree.getByText("ancien nom de la page")).toHaveCount(
        store.previous_handles.length,
      );
    }

    // 9. Tabs, "Rapport complet" (store links may travel in a query), WhatsApp share, permalink.
    await expect(landing.console.getByRole("tab", { name: "Faits" })).toBeVisible();
    await expect(landing.console.getByRole("tab", { name: "Réponses" })).toBeVisible();
    await expect(landing.console.getByRole("tab", { name: "Historique" })).toBeVisible();
    await expect(landing.console.getByRole("link", { name: /rapport complet/i })).toHaveAttribute(
      "href",
      `/check?q=${encodeURIComponent(demo.stores.corroborated)}`,
    );
    const share = landing.console.getByRole("link", { name: /whatsapp|partager/i });
    await expect(share).toBeVisible();
    const shareHref = (await share.getAttribute("href")) ?? "";
    expect(shareHref.startsWith("https://wa.me/?text=")).toBe(true);
    const shareText = decodeURIComponent(shareHref.slice("https://wa.me/?text=".length));
    expect(shareText).toContain("Signalements corroborés");
    expect(shareText).toContain(`${store.answered}/${side.reviewed_total} réponses`);
    expect(shareText).toContain(`?q=${encodeURIComponent(demo.stores.corroborated)}`);
    await expect(landing.console.getByText("faits seulement")).toBeVisible();

    // 10. Evidence never on a public page: the API's photo examples (storage URLs) are not rendered.
    expect(await landing.console.locator("img").count()).toBe(0);
    expect(await page.content()).not.toContain(":8333/");
    await expectNoLabels(page);

    // 11. The level map below marks "Corroborés" as "résultat du scan".
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "corroborated");
    await expect(page.getByText(/r[ée]sultat du scan/i).locator("visible=true")).toBeVisible();

    // 12. Replies tab: "<answered> réponse(s) sur <total>", the statuses from the API.
    await landing.console.getByRole("tab", { name: "Réponses" }).click();
    await expect(
      landing.console.getByText(
        new RegExp(`^${store.answered} réponses? sur ${side.reviewed_total}$`),
      ),
    ).toBeVisible();
    for (const [code, count] of Object.entries(side.by_status)) {
      await expect(
        landing.console.getByText(`${count} · ${frConsole.status(code)}`, { exact: true }),
      ).toBeVisible();
    }

    // 13. History tab: first seen (dated), the renaming, the reviewed count with the level.
    await landing.console.getByRole("tab", { name: "Historique" }).click();
    if (store.first_seen) {
      await expect(landing.console.getByText("Première fois vue sur TrustLinkTN")).toBeVisible();
      // Drawing: a short month with a capital ("Mai 2026", "Juil. 2026").
      await expect(
        landing.console.getByText(historyMonthLabel(store.first_seen), { exact: true }),
      ).toBeVisible();
    }
    if (store.previous_handles.length) {
      await expect(
        landing.console.getByText(
          `Renommée : ${store.previous_handles[0]} → ${store.current_handle}`,
        ),
      ).toBeVisible();
    }
    await expect(
      landing.console.getByText(`${side.reviewed_total} signalements examinés`),
    ).toBeVisible();

    // 14. Same result with the old handle: renaming does not erase history. The identifier line
    //     names the store by its current handle (never "<old> · ancien nom <old>") and the meta
    //     line says which old name was pasted.
    const old = await lookupStore(request, demo.stores.corroboratedOldHandle);
    expect(old.store?.current_handle).toBe(store.current_handle);
    await landing.scan(demo.stores.corroboratedOldHandle);
    await expect(landing.console.getByText("Signalements corroborés", { exact: true })).toBeVisible(
      {
        timeout: 15_000,
      },
    );
    await expect(landing.tile("nameChanges")).toHaveAttribute(
      "data-value",
      String(store.name_changes),
    );
    if (store.previous_handles.length) {
      const typed = store.previous_handles[0];
      await expect(landing.console.locator("[data-slot='handle']")).toHaveText(truth.display);
      await expect(
        landing.console.getByText(`vous avez collé l'ancien nom ${typed}`, { exact: true }),
      ).toBeVisible();
      await expect(landing.console.getByText(`ancien nom ${typed}`, { exact: true })).toHaveCount(
        0,
      );
    }

    // 15. "Nouveau scan": idle again, the box is cleared, the map keeps the last result.
    await landing.console.getByRole("button", { name: "Nouveau scan" }).click();
    await landing.expectIdle();
    await expect(landing.input).toHaveValue("");
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "corroborated");

    // 16. The permalink (`/?q=<store link>`) scans on arrival; the box mirrors the link.
    await page.goto(`/?q=${encodeURIComponent(demo.stores.corroborated)}`);
    await expect(landing.input).toHaveValue(demo.stores.corroborated);
    await expect(landing.console.getByText("Signalements corroborés", { exact: true })).toBeVisible(
      {
        timeout: 15_000,
      },
    );
  });

  test("scan a new store -> empty state", async ({ page, landing, backend, request }) => {
    requireBackend(backend);
    // 0. The truth: nothing on record for a store outside the seed.
    const truth = await lookupStore(request, demo.stores.unknown);
    expect(truth.claims_by_buyers.tier).toBe("no_reports");
    expect(truth.claims_by_buyers.reviewed_total).toBe(0);
    expect(truth.store?.owner_verified ?? false).toBe(false);

    // 1. Open the landing page, paste a store that is not in the seed, press "Scanner".
    await landing.goto();
    await landing.scan(demo.stores.unknown);

    // 2. The theatre runs the "empty" log ("rien à signaler pour l'instant"), then the empty state.
    await expect(
      landing.console.getByText("Aucun signalement pour l'instant", { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      landing.console.getByText("Nouvelle sur notre radar — ça ne veut pas dire sans risque."),
    ).toBeVisible();
    await expect(landing.console.getByText(truth.display, { exact: true })).toBeVisible();

    // 3. Two doors: add a receipt (the store's report, its receipt window open), file a claim.
    // Never "clean", "safe" or a label.
    await expect(
      landing.console.getByRole("link", { name: /ajoutez votre reçu/i }),
    ).toHaveAttribute("href", /\/check\?q=[^&]+&receipt=1$/);
    await expect(
      landing.console.getByRole("link", { name: /déposez une réclamation/i }),
    ).toHaveAttribute("href", /\/disputes\/new$/);
    await expect(page.getByText(/\b(sûre?|fiable|clean)\b/i)).toHaveCount(0);
    await expectNoLabels(page);

    // 4. The level map marks "Aucun signalement" as the result (drawing: tierResult 0).
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "no_reports");
  });

  test("scan the resolved demo store -> resolved report", async ({
    page,
    landing,
    backend,
    request,
  }) => {
    requireBackend(backend);
    // 0. The truth: one reviewed claim settled by agreement, a verified owner, confirmed orders.
    const truth = await lookupStore(request, demo.stores.resolved);
    const side = truth.claims_by_buyers;
    const store = truth.store;
    const photos = truth.photos;
    expect(side.tier, "the seed's resolved store").toBe("resolved");
    expect(store).not.toBeNull();
    if (!store || !photos) return;

    // 1. Scan it: the chip names the tier, the header line the verified owner.
    await landing.goto();
    await landing.scan(demo.stores.resolved);
    await expect(
      landing.console.getByText(frConsole.tierLabel("resolved"), { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(landing.console.locator("[data-slot='handle']")).toHaveText(truth.display);
    if (store.owner_verified) {
      await expect(
        landing.console.getByText("propriétaire vérifié", { exact: true }),
      ).toBeVisible();
    }
    if (store.first_seen) {
      await expect(
        landing.console.getByText(`vue depuis ${monthLabel(store.first_seen)}`, { exact: true }),
      ).toBeVisible();
    }

    // 2. Types and tiles = the API's numbers; no identity tree without a former name.
    const typeChips = landing.console.locator("[data-slot='claim-types']");
    for (const [code, count] of Object.entries(side.by_type)) {
      await expect(typeChips.getByText(`${frConsole.claimType(code)} · ${count}`)).toBeVisible();
    }
    await expect(landing.tile("replies")).toHaveAttribute(
      "data-value",
      `${store.answered}/${side.reviewed_total}`,
    );
    // A claim settled by agreement is named next to the replies (the API's `settled`), so a
    // store that refunded without a thread reply never reads as having answered nothing.
    if (store.settled > 0) {
      await expect(landing.tile("replies")).toContainText(
        store.settled === 1 ? "1 réglé à l'amiable" : `${store.settled} réglés à l'amiable`,
      );
    }
    await expect(landing.tile("orders")).toHaveAttribute(
      "data-value",
      String(truth.commerce?.orders_delivered_confirmed ?? 0),
    );
    await expect(landing.tile("nameChanges")).toHaveAttribute(
      "data-value",
      String(store.name_changes),
    );
    await expect(landing.tile("photos")).toHaveAttribute(
      "data-value",
      photos.photos_indexed > 0
        ? `${photos.also_on_other_stores}/${photos.photos_indexed}`
        : String(photos.also_on_other_stores),
    );
    if (store.previous_handles.length === 0) {
      await expect(landing.console.locator("[data-slot='identity-tree']")).toHaveCount(0);
    }
    expect(await landing.console.locator("img").count()).toBe(0);
    await expectNoLabels(page);
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "resolved");

    // 3. Replies tab: statuses and outcomes as facts ("résolu : remboursé"), never won / lost.
    await landing.console.getByRole("tab", { name: "Réponses" }).click();
    const panel = landing.console.getByRole("tabpanel");
    for (const [code, count] of Object.entries(side.by_status)) {
      await expect(
        panel.getByText(`${count} · ${frConsole.status(code)}`, { exact: true }),
      ).toBeVisible();
    }
    for (const [code, count] of Object.entries(side.by_outcome)) {
      await expect(
        panel.getByText(`${count} · ${frConsole.outcome(code)}`, { exact: true }),
      ).toBeVisible();
    }
    await expect(panel.getByText(/gagn|perdu|won|lost/i)).toHaveCount(0);

    // 4. "La boutique peut encore répondre : une réponse tardive rouvre le dossier" is only true
    //    while a claim still waits for the store (unanswered / awaiting_response). With every
    //    claim settled by agreement the sentence would state something the API does not say.
    const waiting = (side.by_status.unanswered ?? 0) + (side.by_status.awaiting_response ?? 0);
    if (waiting === 0) {
      await expect(
        panel.getByText(/la boutique peut encore répondre/i),
        "no claim waits for an answer, yet the tab says the store can still reply",
      ).toHaveCount(0);
    }
  });

  test("scan a store under final review -> count and type only", async ({
    page,
    landing,
    backend,
    request,
  }) => {
    requireBackend(backend);
    // 0. The truth: one claim published by the fast-track, not reviewed by a moderator yet.
    const truth = await lookupStore(request, demo.stores.underFinalReview);
    const side = truth.claims_by_buyers;
    expect(side.tier, "the seed's fast-tracked store").toBe("under_final_review");
    expect(side.reviewed_total).toBe(0);
    expect(side.under_final_review).toBeGreaterThan(0);

    // 1. Scan it: chip "En examen final", the count, "un modérateur confirme encore".
    await landing.goto();
    await landing.scan(demo.stores.underFinalReview);
    await expect(
      landing.console.getByText(frConsole.tierLabel("under_final_review"), { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    const published =
      side.under_final_review === 1
        ? "1 signalement publié après les contrôles automatiques"
        : `${side.under_final_review} signalements publiés après les contrôles automatiques`;
    await expect(
      landing.console.getByText(`${published} · un modérateur confirme encore`, { exact: true }),
    ).toBeVisible();

    // 2. Count + type only: one chip per pending type, no status, no outcome, no verdict.
    const pending: Record<string, number> = {};
    for (const map of [side.under_review_by_type, side.under_final_review_by_type]) {
      for (const [code, count] of Object.entries(map)) pending[code] = (pending[code] ?? 0) + count;
    }
    const typeChips = landing.console.locator("[data-slot='claim-types']");
    for (const [code, count] of Object.entries(pending)) {
      await expect(typeChips.getByText(`${frConsole.claimType(code)} · ${count}`)).toBeVisible();
    }
    expect(await typeChips.locator("> *").count()).toBe(Object.keys(pending).length);
    // Nothing reviewed: nothing is counted "out of 0" (the replies tile counts reviewed reports).
    await expect(landing.tile("replies")).toHaveAttribute("data-value", "0");
    await expect(landing.console.locator("[data-value$='/0']")).toHaveCount(0);
    await expectNoLabels(page);

    // 3. The level map shows it at "En examen" (the same dot as under review).
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "under_review");

    // 4. Replies and history: nothing reviewed, so no status / outcome list; one row "en examen".
    await landing.console.getByRole("tab", { name: "Réponses" }).click();
    await expect(landing.console.getByRole("tabpanel").getByText("Statuts")).toHaveCount(0);
    await expect(landing.console.getByRole("tabpanel").getByText("Résultats")).toHaveCount(0);
    await landing.console.getByRole("tab", { name: "Historique" }).click();
    const pendingTotal = side.under_review + side.under_final_review;
    await expect(
      landing.console
        .getByRole("tabpanel")
        .getByText(
          pendingTotal === 1 ? "1 signalement en examen" : `${pendingTotal} signalements en examen`,
          { exact: true },
        ),
    ).toBeVisible();
  });

  test("a number in buyer mode -> sign-up gate", async ({ page, landing }) => {
    // No backend needed: the gate is decided in the browser (a number needs an account).
    // 1. Collect every request: the number must never travel in a URL (privacy rule).
    const urls: string[] = [];
    page.on("request", (req) => urls.push(req.url()));

    // 2. Open the landing page in buyer mode (default), paste a Tunisian number.
    await landing.goto();
    await expect(landing.buyerModeButton).toBeVisible();
    await landing.input.fill(demo.numbers.anyTunisian);
    await expect(landing.detected).toContainText(/num[ée]ro tunisien/i);

    // 3. Press "Scanner": no theatre, the console shows the sign-up gate at once.
    await landing.scanButton.click();
    await expect(landing.console.getByText("Vérifier un numéro demande un compte")).toBeVisible();
    await expect(landing.console.getByText(/code SMS/i)).toBeVisible();
    await expect(
      landing.console.getByText(demo.numbers.anyTunisian, { exact: true }),
    ).toBeVisible();

    // 3b. A gate is a finished state like a report (drawing): the four segments are filled, the
    //     scan id and "Nouveau scan" are there.
    await expect(landing.console).toHaveAttribute("data-phase", "phone-gate");
    await expect(landing.console.locator("[data-fill='done']")).toHaveCount(4);
    await expect(landing.console.getByText(/^#[a-z0-9]{5}$/)).toBeVisible();
    await expect(landing.console.getByRole("button", { name: "Nouveau scan" })).toBeVisible();

    // 4. Doors: "Créer un compte · 30 s" -> /sign-up, "Se connecter" -> /sign-in (English routes).
    await expect(landing.console.getByRole("link", { name: /créer un compte/i })).toHaveAttribute(
      "href",
      /\/sign-up$/,
    );
    await expect(landing.console.getByRole("link", { name: /se connecter/i })).toHaveAttribute(
      "href",
      /\/sign-in$/,
    );

    // 5. The number never appeared in a URL, and no lookup was sent at all.
    expect(urls.filter((u) => u.includes("22123456"))).toEqual([]);
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);

    // 6. A WhatsApp link carries a number: same door, the number formatted, still no request.
    await landing.scan("https://wa.me/21622123456");
    await expect(landing.console.getByText("Vérifier un numéro demande un compte")).toBeVisible();
    await expect(
      landing.console.getByText(demo.numbers.anyTunisian, { exact: true }),
    ).toBeVisible();
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);

    // 7. A number in the permalink query is ignored: the page opens idle, the box stays empty.
    await page.goto(`/?q=${encodeURIComponent(demo.numbers.anyTunisian)}`);
    await landing.expectIdle();
    await expect(landing.input).toHaveValue("");
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);
  });

  test("store mode + a number -> store gate (blurred buyer report)", async ({ page, landing }) => {
    const urls: string[] = [];
    page.on("request", (req) => urls.push(req.url()));

    // 1. Switch to "Je suis une boutique": the pill slides, the button reads "Vérifier",
    //    the helper line and the console title change.
    await landing.goto();
    await landing.setMode("store");
    await expect(landing.scanButton).toHaveText(/vérifier/i);
    await expect(
      page.getByText(/boutiques vérifiées · connexion requise/i).locator("visible=true"),
    ).toBeVisible();
    await expect(landing.console.getByText("Rapport acheteur")).toBeVisible();

    // 2. A store link in store mode is refused: "Entrez le numéro complet", and no lookup is sent
    //    (the refusal is decided in the browser, never by `POST /lookup/store`).
    await landing.scan(demo.stores.resolved);
    await expect(landing.console.getByText("Entrez le numéro complet")).toBeVisible();
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);

    // 3. The buyer's full number: the blurred demo report behind a lock.
    await landing.scan(demo.numbers.buyerWithRefusals);
    await expect(landing.console.getByText("Réservé aux boutiques vérifiées")).toBeVisible();
    await expect(landing.console.getByText(/vérification de votre boutique/i)).toBeVisible();
    await expect(
      landing.console.getByText("Aperçu flouté d'un rapport de démonstration."),
    ).toBeVisible();

    // 4. Two steps: account first, then store verification (48 h). Both doors present.
    await expect(landing.console.getByRole("link", { name: /créer un compte/i })).toHaveAttribute(
      "href",
      /\/sign-up$/,
    );
    await expect(landing.console.getByRole("link", { name: /se connecter/i })).toHaveAttribute(
      "href",
      /\/sign-in$/,
    );

    // 5. The blurred preview is decoration: hidden from assistive tech, no real buyer data.
    await expect(landing.console.locator("[aria-hidden='true']").first()).toBeAttached();
    await expectNoLabels(page);

    // 6. Nothing left the browser: no lookup request, the number in no URL.
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);
    expect(urls.filter((u) => u.includes(demo.numbers.buyerWithRefusalsDigits))).toEqual([]);

    // 7. Back to buyer mode resets the console to idle.
    await landing.setMode("buyer");
    await expect(landing.scanButton).toHaveText(/scanner/i);
    await landing.expectIdle();
  });
});

test.describe("assistant (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("the assistant bubble opens and answers", async ({ page, landing, backend }) => {
    requireBackend(backend);
    // 1. The round button bottom-right; the panel opens on it with the greeting and the disclaimer.
    await landing.goto();
    await expect(landing.assistantButton).toBeVisible();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "false");
    await landing.assistantButton.click();
    await expect(landing.assistantPanel).toBeVisible();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "true");
    await expect(landing.assistantPanel.getByText("Besoin d'aide ?")).toBeVisible();
    await expect(landing.assistantPanel.getByText(/suggestion seulement/i)).toBeVisible();
    await expect(landing.assistantInput).toBeFocused();

    // 2. Ask a question: one POST /ai/assistant carrying the route (never a number or a link).
    const question = "Comment vérifier une boutique ?";
    const firstCall = page.waitForResponse(
      (res) => res.url().includes(ASSISTANT_ENDPOINT) && res.request().method() === "POST",
    );
    await landing.assistantInput.fill(question);
    await landing.assistantInput.press("Enter");
    await expect(landing.assistantInput).toHaveValue("");
    const first = await firstCall;
    // Playwright sometimes has no body for a fetch(Request) call (postData() = null under load):
    // the body assertions run whenever it is available.
    const sentRaw = first.request().postData();
    if (sentRaw !== null) {
      const sent = JSON.parse(sentRaw) as Record<string, unknown>;
      expect(sent.message).toBe(question);
      expect(sent.page).toEqual({ route: "/", entity_id: null });
      expect(sent.language).toBe("fr");
      expect(sent.conversation_id ?? null).toBeNull();
    }
    expect(first.status(), await first.text()).toBe(200);
    const answer = (await first.json()) as {
      conversation_id: string;
      message_id: string;
      answer: string;
      actions: { id: string; label: string; route: string }[];
      suggestions: string[];
      engine: string;
    };
    expect(answer.answer.length).toBeGreaterThan(0);

    // 3. The thread: my bubble, the answer, "Suggestion · <engine>", the actions as app pages
    //    (the backend's `/check` becomes `/`, `/help/tiers` the level map; an action whose page
    //    does not exist yet is not shown), the chips as returned.
    await expect(landing.assistantPanel.locator("[data-role='user']")).toContainText(question);
    const reply = landing.assistantPanel.locator("[data-role='assistant']").last();
    await expect(reply).toContainText(answer.answer.slice(0, 40));
    await expect(reply.locator("[data-slot='assistant-engine']")).toContainText(/^Suggestion/);
    const actions = reply.getByRole("group", { name: "Liens proposés" }).getByRole("link");
    const shown = await actions.count();
    expect(shown).toBeLessThanOrEqual(answer.actions.length);
    // The help base answers this question with "Vérifier une boutique" (`/check`): a page exists.
    expect(shown).toBeGreaterThan(0);
    const labels = new Set(answer.actions.map((action) => action.label));
    for (let i = 0; i < shown; i += 1) {
      const link = actions.nth(i);
      expect(labels.has((await link.innerText()).trim())).toBe(true);
      const href = await link.getAttribute("href");
      const target = new URL(href ?? "", page.url());
      expect(isBuiltRoute(target.pathname), `${href} is not a built page of the web app`).toBe(
        true,
      );
      // The proof: the page answers, it is not the branded 404.
      const opened = await page.request.get(target.toString());
      expect(opened.status(), `${href} opens the 404 page`).toBe(200);
    }
    const chips = reply.getByRole("group", { name: "Questions suggérées" }).getByRole("button");
    await expect(chips).toHaveCount(answer.suggestions.length);
    await expect(reply.getByRole("button", { name: "Oui, utile" })).toBeVisible();
    await expectNoLabels(page);

    // 4. Escape (from the composer) closes the panel, the focus goes back to the button; opening
    //    it again shows the same thread.
    await landing.assistantInput.focus();
    await page.keyboard.press("Escape");
    await expect(landing.assistantPanel).toBeHidden();
    await expect(landing.assistantButton).toBeFocused();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "false");
    await landing.assistantButton.click();
    await expect(landing.assistantPanel).toBeVisible();
    await expect(landing.assistantPanel.locator("[data-role='assistant']")).toHaveCount(1);

    // 5. A suggestion chip continues the same thread (conversation_id of the first answer).
    if (answer.suggestions.length > 0) {
      const secondCall = page.waitForResponse(
        (res) => res.url().includes(ASSISTANT_ENDPOINT) && res.request().method() === "POST",
      );
      await landing.assistantPanel
        .getByRole("group", { name: "Questions suggérées" })
        .getByRole("button")
        .first()
        .click();
      const second = await secondCall;
      const againRaw = second.request().postData();
      if (againRaw !== null) {
        const sentAgain = JSON.parse(againRaw) as Record<string, unknown>;
        expect(sentAgain.message).toBe(answer.suggestions[0]);
        expect(sentAgain.conversation_id).toBe(answer.conversation_id);
      }
      expect(second.status(), await second.text()).toBe(200);
      await expect(landing.assistantPanel.locator("[data-role='assistant']")).toHaveCount(2);

      // 6. The focus is still inside the dialog (the chip marks itself `aria-disabled` while the
      //    answer is on its way instead of disabling itself, which would drop the focus to <body>):
      //    Escape keeps reaching the panel and the Tab order does not restart from the page top.
      const focusInPanel = await page.evaluate(
        () => document.activeElement?.closest("[data-slot='assistant-panel']") !== null,
      );
      expect(
        focusInPanel,
        "the focus left the assistant panel after clicking a suggestion chip",
      ).toBe(true);
    }

    // 7. Escape closes the panel from wherever the visitor is in it.
    await page.keyboard.press("Escape");
    await expect(landing.assistantPanel).toBeHidden();
    await expect(landing.assistantButton).toBeFocused();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("theme and languages (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("the theme toggle persists across reloads and tabs", async ({ landing, context }) => {
    // 1. Fresh context: dark is the default (data-theme="dark" on <html>).
    await landing.goto();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "dark");

    // 2. Click the sun/moon button: light mode, light tokens applied (body background changes).
    const darkBg = await landing.page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    await landing.themeToggle.click();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "light");
    const lightBg = await landing.page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(lightBg).not.toBe(darkBg);

    // 3. Reload: still light, and without a dark flash (the attribute is set before first paint).
    await landing.page.reload();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "light");

    // 4. A second tab of the same browser: light too (the choice is remembered per browser).
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.locator("html")).toHaveAttribute("data-theme", "light");
    await other.close();

    // 5. Toggle back: dark again after a reload.
    await landing.themeToggle.click();
    await landing.page.reload();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("dark is the default even on a light OS", async ({ browser }) => {
    // The design is dark-first (docs/decisions.md): with nothing stored, a laptop set to a light
    // colour scheme still opens the dark scanner; the toggle then switches to light.
    const context = await browser.newContext({ colorScheme: "light", locale: "fr-FR" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: /changer de mode/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await context.close();
  });

  test("glass surfaces blur what is behind them", async ({ page, landing }) => {
    // Drawing: the sticky header, the paste box, the console and the assistant button are glass
    // (translucent fill + `backdrop-filter: blur(14px)`). Without the blur the page text shows
    // through the header, sharp, while scrolling.
    await landing.goto();
    await expect(landing.assistantButton).toBeVisible();
    const blurOf = (selector: string) =>
      page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el).backdropFilter : "missing";
      }, selector);
    expect.soft(await blurOf("header"), "sticky header").toContain("blur");
    expect.soft(await blurOf("[data-slot='scan-box'] form"), "paste box").toContain("blur");
    expect.soft(await blurOf("[data-slot='scan-console']"), "scan console").toContain("blur");
    expect
      .soft(await blurOf("[data-slot='assistant-launcher']"), "assistant button")
      .toContain("blur");
  });

  test("/ar is right-to-left, /en and / are left-to-right", async ({ page, landing }) => {
    // 1. Arabic: dir="rtl", lang="ar", Arabic script in the title, Arabic font stack.
    await landing.goto("ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/[؀-ۿ]/);
    await expect(page.getByRole("textbox").first()).toBeVisible();

    // 2. Mirrored hero: the console sits on the left of the hero column, the map stays ltr.
    await expect(landing.console).toBeVisible();
    const consoleBox = await landing.console.boundingBox();
    const heroBox = await page.locator("[data-slot='hero']").boundingBox();
    expect(consoleBox && heroBox).toBeTruthy();
    if (consoleBox && heroBox) expect(consoleBox.x).toBeLessThan(heroBox.x);
    await expect(page.locator("[data-layout='map']")).toHaveAttribute("dir", "ltr");

    // 3. The language switch is there in every locale: FR · ع · EN.
    await expect(page.locator('a[hreflang="fr"]')).toBeVisible();
    await expect(page.locator('a[hreflang="en"]')).toBeVisible();

    // 3b. Numbers and handles keep their left-to-right order inside the Arabic page: the gate
    //     shows `+216 22 123 456` in an isolated ltr run (never `456 123 22 216+`).
    await page.getByRole("textbox").first().fill(demo.numbers.anyTunisian);
    await page.getByRole("textbox").first().press("Enter");
    await expect(landing.console).toHaveAttribute("data-phase", "phone-gate");
    const number = landing.console.getByText(demo.numbers.anyTunisian, { exact: true });
    await expect(number).toBeVisible();
    await expect(number).toHaveAttribute("dir", "ltr");
    await expect(landing.console.getByRole("link").first()).toHaveAttribute("href", /^\/ar\//);

    // 4. English: /en, dir="ltr", lang="en". French: no prefix, lang="fr".
    await landing.goto("en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await landing.goto("fr");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Vérifiez avant de payer.");
  });
});

test.describe("language switch and the scanned store (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("changing the language keeps the report of a shared link", async ({
    page,
    landing,
    backend,
  }) => {
    requireBackend(backend);
    // A shared console link (`/?q=<store link>`) opened in French: the report shows.
    const query = `?q=${encodeURIComponent(demo.stores.corroborated)}`;
    await page.goto(`/${query}`);
    await expect(landing.console).toHaveAttribute("data-phase", "report", { timeout: 15_000 });

    // The reader switches to Arabic (FR · ع · EN): same page, same store, other language. The
    // pill must carry the store link (public, allowed in a URL) to the other locale; a link to
    // the bare `/ar` opens an empty scanner and the report is gone.
    await page.locator('a[hreflang="ar"]').first().click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(new URL(page.url()).search, "the ?q= of the shared link after the switch").toBe(query);
    await expect(
      landing.console,
      "the console after switching the language on a shared report",
    ).toHaveAttribute("data-phase", "report", { timeout: 15_000 });
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "corroborated");
  });
});

test.describe("session restored from the refresh cookie (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  /** The account button of the desktop header (avatar + name), shown only when signed in. */
  const accountButton = "[data-slot='account-menu-trigger']";

  test("a signed-in verified store: header, gates, sign-out", async ({
    page,
    landing,
    backend,
    request,
    context,
  }) => {
    requireBackend(backend);
    await requireDevTools(request);
    // 1. A session exists in this browser (refresh cookie + marker): the app start restores it
    //    (`POST /auth/refresh`, `GET /me`) and the header shows the account, not the visitor links.
    await signInAs(page, demo.personas.verifiedStoreOwner);
    await landing.goto();
    await expect(page.locator(accountButton)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("banner").getByRole("link", { name: "Se connecter" })).toHaveCount(
      0,
    );

    // 2. Store mode + a buyer's number: a verified store is not told to create an account; the
    //    gate names the step that is left (the buyer check, from the account). No lookup is sent
    //    from the landing page and the number stays out of every URL.
    const urls: string[] = [];
    page.on("request", (req) => urls.push(req.url()));
    await landing.setMode("store");
    await landing.scan(demo.numbers.buyerWithRefusals);
    await expect(landing.console).toHaveAttribute("data-phase", "store-gate");
    const lock = landing.console.locator("[data-viewer]");
    await expect(lock).toHaveAttribute("data-viewer", "verified");
    await expect(lock.getByRole("link", { name: "Vérifier cet acheteur" })).toHaveAttribute(
      "href",
      /\/check$/,
    );
    await expect(lock.getByRole("link", { name: /créer un compte/i })).toHaveCount(0);
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);
    expect(urls.filter((u) => u.includes(demo.numbers.buyerWithRefusalsDigits))).toEqual([]);

    // 3. Buyer mode + a number, signed in: the door is the number check of the account. The
    //    console must not tell a signed-in account that it needs an account.
    await landing.setMode("buyer");
    await landing.scan(demo.numbers.anyTunisian);
    await expect(landing.console).toHaveAttribute("data-phase", "phone-gate");
    await expect(landing.console.getByRole("link", { name: "Vérifier ce numéro" })).toHaveAttribute(
      "href",
      /\/check$/,
    );
    await expect(landing.console.getByRole("link", { name: /créer un compte/i })).toHaveCount(0);
    await expect
      .soft(
        landing.console.getByText("Vérifier un numéro demande un compte"),
        "signed in, the gate title still says an account is required",
      )
      .toHaveCount(0, { timeout: 2_000 });
    await expect
      .soft(
        landing.console.getByText("Un compte est nécessaire pour continuer"),
        "signed in, the announced status still says an account is needed",
      )
      .toHaveCount(0, { timeout: 2_000 });

    // 4. The rest of the page follows the session too: no "create an account" invitation under
    //    the paste box, and the buyers' card "Vérifier un numéro" goes to the number check, not
    //    to the sign-in page.
    await expect
      .soft(
        page.locator("[data-slot='sign-up-line']").getByRole("link", { name: /créer un compte/i }),
        "signed in, the hero still invites to create an account",
      )
      .toHaveCount(0, { timeout: 2_000 });
    const buyersCard = page.locator("[data-slot='role-cards'] [data-role='buyers']");
    expect
      .soft(
        await buyersCard.getByRole("link").getAttribute("href"),
        "signed in, the buyers' card link",
      )
      .not.toMatch(/\/sign-in/);

    // 5. "Se déconnecter" in the account menu: visitor links are back, the cookie is cleared.
    await page.locator(accountButton).click();
    await page.getByRole("menuitem", { name: "Se déconnecter" }).click();
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Se connecter" }),
    ).toBeVisible();
    await expect(page.locator(accountButton)).toHaveCount(0);
    expect((await context.cookies()).filter((c) => c.name === "tl_refresh")).toEqual([]);
    await page.reload();
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Se connecter" }),
    ).toBeVisible();
  });

  // Fixed 2026-09-30: a reload pressed while the start-up refresh is in flight used to lose the
  // rotated refresh cookie. The backend now hands the old token a fresh session when its
  // replacement was never used (refresh grace, backend/app/services/auth.py).
  test("the session survives a reload pressed while the app is starting", async ({
    page,
    landing,
    backend,
    request,
    context,
  }) => {
    requireBackend(backend);
    await requireDevTools(request);
    await signInAs(page, demo.personas.buyer);
    await landing.goto();
    await expect(page.locator(accountButton)).toBeVisible({ timeout: 15_000 });

    // Every app start rotates the refresh cookie (`POST /auth/refresh`). When the next document
    // commits while that request is in flight (F5 pressed twice, a reload right after the page
    // opened), the browser drops the request after the backend rotated the token: the new
    // cookie never arrives, the next start sends the old one, gets `refresh_superseded` twice
    // and signs the account out. The visitor did nothing but reload: the account must stay.
    //
    // The check runs on a slow connection (300 ms of latency, emulated by Chromium itself) so
    // that the refresh stays in flight long enough to aim at; on a fast local network the same
    // thing happens inside a window of a few tens of milliseconds. Nothing is faked: the
    // cancellation is the browser's own, the rotation is the backend's.
    test.setTimeout(120_000);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 300,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    const isRefresh = (url: string) => url.includes("/api/v1/auth/refresh");

    for (let round = 1; round <= 3; round += 1) {
      // 1. One plain reload: the session is restored (slow networks alone are fine), and it
      //    tells how long a reload takes to commit and when the app then sends its refresh.
      const refreshSent = page.waitForRequest((req) => isRefresh(req.url()));
      const started = Date.now();
      await page.reload({ waitUntil: "commit" });
      const committed = Date.now();
      await refreshSent;
      const refreshAfterCommit = Date.now() - committed;
      const reloadToCommit = committed - started;
      await expect(
        page.locator(accountButton),
        `round ${round}: signed in after a plain reload on a slow connection`,
      ).toBeVisible({ timeout: 15_000 });

      // 2. Reload twice: the second press is timed so that its document commits in the middle
      //    of the 300 ms the first document's refresh spends on the wire.
      const wait = Math.max(0, refreshAfterCommit - reloadToCommit + 150);
      await page.reload({ waitUntil: "commit" });
      await page.waitForTimeout(wait);
      await page.reload();
      await expect(
        page.locator(accountButton),
        `round ${round}: signed out by a second reload ${wait} ms after the first one committed ` +
          "(the rotated refresh cookie of the cancelled request was lost)",
      ).toBeVisible({ timeout: 15_000 });
    }
  });
});

test.describe("fixed widgets (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("nothing covers the assistant button, in every locale", async ({ page, landing }) => {
    // The button sits at the end side: bottom-right in French / English, bottom-LEFT in Arabic.
    // A trial click checks that the button itself receives the pointer (nothing sits on top of
    // it, e.g. the Next.js dev indicator, which lives bottom-left).
    for (const locale of ["fr", "en", "ar"] as const) {
      await landing.goto(locale);
      const launcher = page.locator("[data-slot='assistant-launcher']");
      await expect(launcher, `assistant button on /${locale}`).toBeVisible();
      const box = await launcher.boundingBox();
      expect(box).toBeTruthy();
      if (!box) continue;
      const hit = await page.evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x, y);
          return el?.closest("[data-slot='assistant-launcher']") ? "launcher" : (el?.tagName ?? "");
        },
        [box.x + box.width / 2, box.y + box.height / 2] as const,
      );
      expect.soft(hit, `what a click on the assistant button hits on /${locale}`).toBe("launcher");
    }
  });
});

test.describe("unknown paths (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("an unknown path answers 404 with the branded page", async ({ page }) => {
    // 1. A real 404 status, not a soft 404 streamed as 200: crawlers, link checkers and this test
    //    rely on it. It holds because src/app/[locale]/[...rest]/page.tsx calls notFound() with
    //    no loading.tsx / Suspense boundary above it (a locale-level loading.tsx flushes the
    //    shell as 200 before the page runs).
    for (const path of ["/zzz", "/signin", "/help/tiers"]) {
      const response = await page.goto(path);
      expect(response?.status(), `GET ${path}`).toBe(404);
    }

    // 2. The branded page, inside the locale layout (header still there), marked noindex.
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page introuvable");
    await expect(page.getByText("404", { exact: true })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("banner")).toBeVisible();
    await expectNoLabels(page);
    await page.getByRole("link", { name: "Retour à l'accueil", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // 3. Same in the other locales; /fr/... loses its prefix (307) and then answers 404 too.
    let response = await page.goto("/en/zzz");
    expect(response?.status(), "GET /en/zzz").toBe(404);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
    response = await page.goto("/ar/zzz");
    expect(response?.status(), "GET /ar/zzz").toBe(404);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    response = await page.goto("/fr/zzz");
    expect(response?.status(), "GET /fr/zzz (after the redirect)").toBe(404);
    await expect(page).toHaveURL(/\/zzz$/);
  });
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layout: runs in the phone project (Pixel 7)");

  test("the phone viewport shows the stacked scanner", async ({ page, landing }) => {
    // 1. Open the landing page at Pixel 7 size: no horizontal scroll, 16px gutters.
    await landing.goto();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // 2. Header: logo + flag, "FR" and the menu button; no desktop pill nav.
    await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
    await expect(page.getByRole("button", { name: /langue/i })).toHaveText("FR");

    // 3. Hero: title, Derja line, the mode switch, then the paste box.
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Vérifiez avant de payer.");
    await expect(page.getByText("ثبّت قبل ما تحصل").locator("visible=true")).toBeVisible();
    await expect(landing.buyerModeButton).toBeVisible();

    // 4. Stacked scanner: the "Scanner" button sits below the input, both full width.
    const input = await landing.input.boundingBox();
    const button = await landing.scanButton.boundingBox();
    expect(input && button).toBeTruthy();
    if (input && button) {
      expect(button.y).toBeGreaterThanOrEqual(input.y + input.height);
      expect(Math.abs(button.width - input.width)).toBeLessThan(4);
      expect(input.width).toBeGreaterThan(300);
      expect(button.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByText("Boutiques : sans inscription · Numéros : code SMS")).toBeVisible();

    // 5. The console is stacked under the box, full width (no side-by-side layout).
    const consoleBox = await landing.console.boundingBox();
    expect(consoleBox).toBeTruthy();
    if (input && consoleBox) {
      expect(consoleBox.y).toBeGreaterThan(input.y + input.height);
      expect(Math.abs(consoleBox.width - input.width)).toBeLessThan(40);
    }

    // 6. No radar on a phone (landing-mobile has none): the idle checks take the full width.
    await expect(landing.console).toHaveAttribute("data-phase", "idle");
    await expect(landing.console.locator("[data-slot='console-radar']")).toBeHidden();

    // 7. Bottom tab bar: Scanner, Communautés, Livraison, Compte (44px targets).
    for (const name of ["Scanner", "Communautés", "Livraison", "Compte"]) {
      const tab = page.getByRole("link", { name, exact: true }).last();
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
    }

    // 8. No floating assistant button on a phone (landing-mobile has none: at this width it sat
    //    on the end of « Partager » in the "Dernier scan" card). The assistant is a row of the
    //    menu sheet instead: it closes the sheet and opens the chat as a bottom sheet, and the
    //    focus goes back to the Menu button when the chat closes.
    const menuButton = page.getByRole("button", { name: "Menu", exact: true });
    await menuButton.click();
    const sheet = page.getByRole("dialog", { name: "Menu" });
    const assistantEntry = sheet.getByRole("button", { name: "Assistant", exact: true });
    await expect(assistantEntry).toBeVisible();
    const launcher = page.locator("[data-slot='assistant-launcher']");
    await expect(launcher).toBeAttached();
    await expect(launcher).toBeHidden();
    await assistantEntry.click();
    await expect(sheet).toBeHidden();
    await expect(landing.assistantPanel).toBeVisible();
    await expect(landing.assistantInput).toBeFocused();
    const viewport = page.viewportSize();
    const panelBox = await landing.assistantPanel.boundingBox();
    expect(viewport && panelBox).toBeTruthy();
    if (viewport && panelBox) expect(Math.abs(panelBox.width - viewport.width)).toBeLessThan(2);
    await page.keyboard.press("Escape");
    await expect(landing.assistantPanel).toBeHidden();
    await expect(menuButton).toBeFocused();
  });

  test("nothing floats over the 'Dernier scan' actions", async ({ landing, backend }) => {
    requireBackend(backend);
    // landing-mobile: the result card's two 44 px actions end 16 px from the screen edge, right
    // above the tab bar. Each of them must receive a tap over its whole width, the last pixels
    // of « Partager » included (a fixed button used to sit there).
    await landing.goto();
    await landing.scan(demo.stores.corroborated);
    await expect(landing.console).toHaveAttribute("data-phase", "report", { timeout: 15_000 });
    const card = landing.console.locator("[data-slot='last-scan']");
    for (const action of [
      card.getByRole("link", { name: "Rapport complet" }),
      card.getByRole("link", { name: /whatsapp|partager/i }),
    ]) {
      await action.scrollIntoViewIfNeeded();
      const box = await action.boundingBox();
      expect(box).toBeTruthy();
      if (!box) continue;
      const y = box.y + box.height / 2;
      for (const x of [box.x + 4, box.x + box.width / 2, box.x + box.width - 4]) {
        const hit = await action.evaluate(
          (el, [px, py]) => {
            const top = document.elementFromPoint(px, py);
            if (top && (top === el || el.contains(top))) return "action";
            return top?.closest("[data-slot]")?.getAttribute("data-slot") ?? top?.tagName ?? "";
          },
          [x, y] as const,
        );
        expect.soft(hit, `what a tap at x=${Math.round(x)} of the action hits`).toBe("action");
      }
    }
  });

  test("the phone title never leaves a full stop alone on a line", async ({ page, landing }) => {
    // landing-mobile: "Vérifiez avant de payer." / "Vérifiez avant d'expédier." at 36 px. The
    // title may wrap, but every visual line must carry a word: a line made of "." alone means the
    // punctuation was separated from its word.
    await landing.goto();
    const lines = await page.getByRole("heading", { level: 1 }).evaluate((h1) => {
      const range = document.createRange();
      const out: string[] = [];
      const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
      let last: number | null = null;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? "";
        for (let i = 0; i < text.length; i += 1) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const rect = range.getClientRects()[0];
          if (!rect) continue;
          const top = Math.round(rect.top);
          if (last === null || Math.abs(top - last) > 8) {
            out.push("");
            last = top;
          }
          out[out.length - 1] += text[i];
        }
      }
      return out.map((line) => line.trim()).filter((line) => line !== "");
    });
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      expect(line, `title lines: ${JSON.stringify(lines)}`).toMatch(/[\p{L}\p{N}]/u);
    }
  });

  test("a scan on the phone shows the compact 'Dernier scan' card", async ({
    page,
    landing,
    backend,
    request,
  }) => {
    requireBackend(backend);
    // 0. The truth for the corroborated demo store.
    const truth = await lookupStore(request, demo.stores.corroborated);
    const side = truth.claims_by_buyers;
    const store = truth.store;
    expect(side.tier).toBe("corroborated");
    if (!store) return;

    // 1. Scan: the theatre runs in the console frame, then the phone card replaces it.
    await landing.goto();
    await landing.scan(demo.stores.corroborated);
    await expect(landing.console).toHaveAttribute("data-phase", "report", { timeout: 15_000 });
    await expect(landing.console).toHaveAttribute("data-layout", "compact");
    const card = landing.console.locator("[data-slot='last-scan']");
    await expect(card.getByText("Dernier scan")).toBeVisible();

    // 2. Handle, platform + former name, level chip, one line of facts (claims, replies).
    await expect(card.locator("[data-slot='handle']")).toHaveText(truth.display);
    if (store.previous_handles.length) {
      await expect(card.locator("[data-slot='report-meta']")).toContainText(
        `ancien nom ${store.previous_handles[0]}`,
      );
    }
    await expect(card.getByText("Signalements corroborés", { exact: true })).toBeVisible();
    const reviewedWords =
      side.reviewed_total === 1
        ? "1 signalement examiné"
        : `${side.reviewed_total} signalements examinés`;
    const replyWords =
      store.answered === 0
        ? "0 réponse"
        : store.answered === 1
          ? "1 réponse"
          : `${store.answered} réponses`;
    await expect(card.getByText(`${reviewedWords} · ${replyWords}`, { exact: true })).toBeVisible();

    // 3. Two 44 px actions: the full report (store link in the query) and the WhatsApp share.
    const full = card.getByRole("link", { name: "Rapport complet" });
    await expect(full).toHaveAttribute(
      "href",
      `/check?q=${encodeURIComponent(demo.stores.corroborated)}`,
    );
    const share = card.getByRole("link", { name: /whatsapp|partager/i });
    expect((await share.getAttribute("href")) ?? "").toContain("https://wa.me/?text=");
    for (const action of [full, share]) {
      const box = await action.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // 4. Still a phone page: no horizontal scroll, no evidence image, no label, map marked.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect(await landing.console.locator("img").count()).toBe(0);
    await expectNoLabels(page);
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "corroborated");

    // 5. The next scan starts from the same box (the card has no "Nouveau scan"): a number
    //    opens the sign-up gate in the console frame again.
    await landing.scan(demo.numbers.anyTunisian);
    await expect(landing.console).toHaveAttribute("data-phase", "phone-gate");
    await expect(landing.console).toHaveAttribute("data-layout", "console");
    await expect(landing.console.getByText("Vérifier un numéro demande un compte")).toBeVisible();
  });

  test("nothing covers the bottom tab bar", async ({ page, landing }) => {
    // Every tab must receive its own tap: a fixed overlay on a tab (e.g. the Next.js dev
    // indicator, bottom-left) makes it unreachable on a phone.
    await landing.goto();
    for (const name of ["Scanner", "Communautés", "Livraison", "Compte"]) {
      const tab = page.getByRole("link", { name, exact: true }).last();
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box).toBeTruthy();
      if (!box) continue;
      const hit = await page.evaluate(
        ([x, y, label]) => {
          const el = document.elementFromPoint(x, y);
          const link = el?.closest("a");
          return link?.textContent?.includes(label) ? "tab" : (el?.tagName ?? "");
        },
        [box.x + box.width / 2, box.y + box.height / 2, name] as const,
      );
      expect.soft(hit, `what a tap on "${name}" hits`).toBe("tab");
    }
  });
});

test.describe("sign-in (not built yet)", () => {
  test.skip(true, "the sign-in / sign-up pages are not built in this run");

  test("sign in with the demo OTP", async () => {
    // Placeholder for the auth flow (docs/frontend-api-map.md 4.1): request an OTP for a demo
    // persona, enter the code, land on the account home.
  });
});
