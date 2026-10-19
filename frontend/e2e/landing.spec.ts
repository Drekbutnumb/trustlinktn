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

test.describe("scan console (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("scan the demo store -> corroborated report", async ({
    page,
    landing,
    backend,
    request,
  }) => {
    requireBackend(backend);
    const truth = await lookupStore(request, demo.stores.corroborated);
    const side = truth.claims_by_buyers;
    const store = truth.store;
    const photos = truth.photos;
    expect(side.tier, "the seed's corroborated store").toBe("corroborated");
    expect(store, "store facts come with a store lookup").not.toBeNull();
    expect(photos, "photo facts come with a store lookup").not.toBeNull();
    if (!store || !photos) return;

    await landing.goto();
    await expect(landing.console).toBeVisible();
    await landing.expectIdle();
    await expect(landing.console.getByText("Essayer :")).toBeVisible();
    await expect(landing.levelMap).not.toHaveAttribute("data-current-tier", /./);

    await landing.input.fill(demo.stores.corroborated);
    await expect(landing.detected).toContainText(/tiktok/i);

    await landing.scanButton.click();
    await expect(landing.console.getByText(/reconnu/i).first()).toBeVisible();
    await expect(landing.console.getByText("Rapport prêt", { exact: true })).toBeVisible({
      timeout: 15_000,
    });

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

    const typeChips = landing.console.locator("[data-slot='claim-types']");
    for (const [code, count] of Object.entries(side.by_type)) {
      await expect(typeChips.getByText(`${frConsole.claimType(code)} · ${count}`)).toBeVisible();
    }
    expect(await typeChips.locator("> *").count()).toBe(Object.keys(side.by_type).length);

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

    expect(await landing.console.locator("img").count()).toBe(0);
    expect(await page.content()).not.toContain(":8333/");
    await expectNoLabels(page);

    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "corroborated");
    await expect(page.getByText(/r[ée]sultat du scan/i).locator("visible=true")).toBeVisible();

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

    await landing.console.getByRole("tab", { name: "Historique" }).click();
    if (store.first_seen) {
      await expect(landing.console.getByText("Première fois vue sur TrustLinkTN")).toBeVisible();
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

    await landing.console.getByRole("button", { name: "Nouveau scan" }).click();
    await landing.expectIdle();
    await expect(landing.input).toHaveValue("");
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "corroborated");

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
    const truth = await lookupStore(request, demo.stores.unknown);
    expect(truth.claims_by_buyers.tier).toBe("no_reports");
    expect(truth.claims_by_buyers.reviewed_total).toBe(0);
    expect(truth.store?.owner_verified ?? false).toBe(false);

    await landing.goto();
    await landing.scan(demo.stores.unknown);

    await expect(
      landing.console.getByText("Aucun signalement pour l'instant", { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      landing.console.getByText("Nouvelle sur notre radar — ça ne veut pas dire sans risque."),
    ).toBeVisible();
    await expect(landing.console.getByText(truth.display, { exact: true })).toBeVisible();

    await expect(
      landing.console.getByRole("link", { name: /ajoutez votre reçu/i }),
    ).toHaveAttribute("href", /\/check\?q=[^&]+&receipt=1$/);
    await expect(
      landing.console.getByRole("link", { name: /déposez une réclamation/i }),
    ).toHaveAttribute("href", /\/disputes\/new$/);
    await expect(page.getByText(/\b(sûre?|fiable|clean)\b/i)).toHaveCount(0);
    await expectNoLabels(page);

    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "no_reports");
  });

  test("scan the resolved demo store -> resolved report", async ({
    page,
    landing,
    backend,
    request,
  }) => {
    requireBackend(backend);
    const truth = await lookupStore(request, demo.stores.resolved);
    const side = truth.claims_by_buyers;
    const store = truth.store;
    const photos = truth.photos;
    expect(side.tier, "the seed's resolved store").toBe("resolved");
    expect(store).not.toBeNull();
    if (!store || !photos) return;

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

    const typeChips = landing.console.locator("[data-slot='claim-types']");
    for (const [code, count] of Object.entries(side.by_type)) {
      await expect(typeChips.getByText(`${frConsole.claimType(code)} · ${count}`)).toBeVisible();
    }
    await expect(landing.tile("replies")).toHaveAttribute(
      "data-value",
      `${store.answered}/${side.reviewed_total}`,
    );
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
    const truth = await lookupStore(request, demo.stores.underFinalReview);
    const side = truth.claims_by_buyers;
    expect(side.tier, "the seed's fast-tracked store").toBe("under_final_review");
    expect(side.reviewed_total).toBe(0);
    expect(side.under_final_review).toBeGreaterThan(0);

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

    const pending: Record<string, number> = {};
    for (const map of [side.under_review_by_type, side.under_final_review_by_type]) {
      for (const [code, count] of Object.entries(map)) pending[code] = (pending[code] ?? 0) + count;
    }
    const typeChips = landing.console.locator("[data-slot='claim-types']");
    for (const [code, count] of Object.entries(pending)) {
      await expect(typeChips.getByText(`${frConsole.claimType(code)} · ${count}`)).toBeVisible();
    }
    expect(await typeChips.locator("> *").count()).toBe(Object.keys(pending).length);
    await expect(landing.tile("replies")).toHaveAttribute("data-value", "0");
    await expect(landing.console.locator("[data-value$='/0']")).toHaveCount(0);
    await expectNoLabels(page);

    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "under_review");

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
    const urls: string[] = [];
    page.on("request", (req) => urls.push(req.url()));

    await landing.goto();
    await expect(landing.buyerModeButton).toBeVisible();
    await landing.input.fill(demo.numbers.anyTunisian);
    await expect(landing.detected).toContainText(/num[ée]ro tunisien/i);

    await landing.scanButton.click();
    await expect(landing.console.getByText("Vérifier un numéro demande un compte")).toBeVisible();
    await expect(landing.console.getByText(/code SMS/i)).toBeVisible();
    await expect(
      landing.console.getByText(demo.numbers.anyTunisian, { exact: true }),
    ).toBeVisible();

    await expect(landing.console).toHaveAttribute("data-phase", "phone-gate");
    await expect(landing.console.locator("[data-fill='done']")).toHaveCount(4);
    await expect(landing.console.getByText(/^#[a-z0-9]{5}$/)).toBeVisible();
    await expect(landing.console.getByRole("button", { name: "Nouveau scan" })).toBeVisible();

    await expect(landing.console.getByRole("link", { name: /créer un compte/i })).toHaveAttribute(
      "href",
      /\/sign-up$/,
    );
    await expect(landing.console.getByRole("link", { name: /se connecter/i })).toHaveAttribute(
      "href",
      /\/sign-in$/,
    );

    expect(urls.filter((u) => u.includes("22123456"))).toEqual([]);
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);

    await landing.scan("https://wa.me/21622123456");
    await expect(landing.console.getByText("Vérifier un numéro demande un compte")).toBeVisible();
    await expect(
      landing.console.getByText(demo.numbers.anyTunisian, { exact: true }),
    ).toBeVisible();
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);

    await page.goto(`/?q=${encodeURIComponent(demo.numbers.anyTunisian)}`);
    await landing.expectIdle();
    await expect(landing.input).toHaveValue("");
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);
  });

  test("store mode + a number -> store gate (blurred buyer report)", async ({ page, landing }) => {
    const urls: string[] = [];
    page.on("request", (req) => urls.push(req.url()));

    await landing.goto();
    await landing.setMode("store");
    await expect(landing.scanButton).toHaveText(/vérifier/i);
    await expect(
      page.getByText(/boutiques vérifiées · connexion requise/i).locator("visible=true"),
    ).toBeVisible();
    await expect(landing.console.getByText("Rapport acheteur")).toBeVisible();

    await landing.scan(demo.stores.resolved);
    await expect(landing.console.getByText("Entrez le numéro complet")).toBeVisible();
    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);

    await landing.scan(demo.numbers.buyerWithRefusals);
    await expect(landing.console.getByText("Réservé aux boutiques vérifiées")).toBeVisible();
    await expect(landing.console.getByText(/vérification de votre boutique/i)).toBeVisible();
    await expect(
      landing.console.getByText("Aperçu flouté d'un rapport de démonstration."),
    ).toBeVisible();

    await expect(landing.console.getByRole("link", { name: /créer un compte/i })).toHaveAttribute(
      "href",
      /\/sign-up$/,
    );
    await expect(landing.console.getByRole("link", { name: /se connecter/i })).toHaveAttribute(
      "href",
      /\/sign-in$/,
    );

    await expect(landing.console.locator("[aria-hidden='true']").first()).toBeAttached();
    await expectNoLabels(page);

    expect(urls.filter((u) => u.includes(LOOKUP_ENDPOINT))).toEqual([]);
    expect(urls.filter((u) => u.includes(demo.numbers.buyerWithRefusalsDigits))).toEqual([]);

    await landing.setMode("buyer");
    await expect(landing.scanButton).toHaveText(/scanner/i);
    await landing.expectIdle();
  });
});

test.describe("assistant (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("the assistant bubble opens and answers", async ({ page, landing, backend }) => {
    requireBackend(backend);
    await landing.goto();
    await expect(landing.assistantButton).toBeVisible();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "false");
    await landing.assistantButton.click();
    await expect(landing.assistantPanel).toBeVisible();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "true");
    await expect(landing.assistantPanel.getByText("Besoin d'aide ?")).toBeVisible();
    await expect(landing.assistantPanel.getByText(/suggestion seulement/i)).toBeVisible();
    await expect(landing.assistantInput).toBeFocused();

    const question = "Comment vérifier une boutique ?";
    const firstCall = page.waitForResponse(
      (res) => res.url().includes(ASSISTANT_ENDPOINT) && res.request().method() === "POST",
    );
    await landing.assistantInput.fill(question);
    await landing.assistantInput.press("Enter");
    await expect(landing.assistantInput).toHaveValue("");
    const first = await firstCall;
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

    await expect(landing.assistantPanel.locator("[data-role='user']")).toContainText(question);
    const reply = landing.assistantPanel.locator("[data-role='assistant']").last();
    await expect(reply).toContainText(answer.answer.slice(0, 40));
    await expect(reply.locator("[data-slot='assistant-engine']")).toContainText(/^Suggestion/);
    const actions = reply.getByRole("group", { name: "Liens proposés" }).getByRole("link");
    const shown = await actions.count();
    expect(shown).toBeLessThanOrEqual(answer.actions.length);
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
      const opened = await page.request.get(target.toString());
      expect(opened.status(), `${href} opens the 404 page`).toBe(200);
    }
    const chips = reply.getByRole("group", { name: "Questions suggérées" }).getByRole("button");
    await expect(chips).toHaveCount(answer.suggestions.length);
    await expect(reply.getByRole("button", { name: "Oui, utile" })).toBeVisible();
    await expectNoLabels(page);

    await landing.assistantInput.focus();
    await page.keyboard.press("Escape");
    await expect(landing.assistantPanel).toBeHidden();
    await expect(landing.assistantButton).toBeFocused();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "false");
    await landing.assistantButton.click();
    await expect(landing.assistantPanel).toBeVisible();
    await expect(landing.assistantPanel.locator("[data-role='assistant']")).toHaveCount(1);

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

      const focusInPanel = await page.evaluate(
        () => document.activeElement?.closest("[data-slot='assistant-panel']") !== null,
      );
      expect(
        focusInPanel,
        "the focus left the assistant panel after clicking a suggestion chip",
      ).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(landing.assistantPanel).toBeHidden();
    await expect(landing.assistantButton).toBeFocused();
    await expect(landing.assistantButton).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("theme and languages (desktop)", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop layout: runs in the chromium project");

  test("the theme toggle persists across reloads and tabs", async ({ landing, context }) => {
    await landing.goto();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "dark");

    const darkBg = await landing.page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    await landing.themeToggle.click();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "light");
    const lightBg = await landing.page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(lightBg).not.toBe(darkBg);

    await landing.page.reload();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "light");

    const other = await context.newPage();
    await other.goto("/");
    await expect(other.locator("html")).toHaveAttribute("data-theme", "light");
    await other.close();

    await landing.themeToggle.click();
    await landing.page.reload();
    await expect(landing.page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("dark is the default even on a light OS", async ({ browser }) => {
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
    await landing.goto("ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/[؀-ۿ]/);
    await expect(page.getByRole("textbox").first()).toBeVisible();

    await expect(landing.console).toBeVisible();
    const consoleBox = await landing.console.boundingBox();
    const heroBox = await page.locator("[data-slot='hero']").boundingBox();
    expect(consoleBox && heroBox).toBeTruthy();
    if (consoleBox && heroBox) expect(consoleBox.x).toBeLessThan(heroBox.x);
    await expect(page.locator("[data-layout='map']")).toHaveAttribute("dir", "ltr");

    await expect(page.locator('a[hreflang="fr"]')).toBeVisible();
    await expect(page.locator('a[hreflang="en"]')).toBeVisible();

    await page.getByRole("textbox").first().fill(demo.numbers.anyTunisian);
    await page.getByRole("textbox").first().press("Enter");
    await expect(landing.console).toHaveAttribute("data-phase", "phone-gate");
    const number = landing.console.getByText(demo.numbers.anyTunisian, { exact: true });
    await expect(number).toBeVisible();
    await expect(number).toHaveAttribute("dir", "ltr");
    await expect(landing.console.getByRole("link").first()).toHaveAttribute("href", /^\/ar\//);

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
    const query = `?q=${encodeURIComponent(demo.stores.corroborated)}`;
    await page.goto(`/${query}`);
    await expect(landing.console).toHaveAttribute("data-phase", "report", { timeout: 15_000 });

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
    await signInAs(page, demo.personas.verifiedStoreOwner);
    await landing.goto();
    await expect(page.locator(accountButton)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("banner").getByRole("link", { name: "Se connecter" })).toHaveCount(
      0,
    );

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
    for (const path of ["/zzz", "/signin", "/help/tiers"]) {
      const response = await page.goto(path);
      expect(response?.status(), `GET ${path}`).toBe(404);
    }

    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page introuvable");
    await expect(page.getByText("404", { exact: true })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("banner")).toBeVisible();
    await expectNoLabels(page);
    await page.getByRole("link", { name: "Retour à l'accueil", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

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
    await landing.goto();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
    await expect(page.getByRole("button", { name: /langue/i })).toHaveText("FR");

    await expect(page.getByRole("heading", { level: 1 })).toContainText("Vérifiez avant de payer.");
    await expect(page.getByText("ثبّت قبل ما تحصل").locator("visible=true")).toBeVisible();
    await expect(landing.buyerModeButton).toBeVisible();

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

    const consoleBox = await landing.console.boundingBox();
    expect(consoleBox).toBeTruthy();
    if (input && consoleBox) {
      expect(consoleBox.y).toBeGreaterThan(input.y + input.height);
      expect(Math.abs(consoleBox.width - input.width)).toBeLessThan(40);
    }

    await expect(landing.console).toHaveAttribute("data-phase", "idle");
    await expect(landing.console.locator("[data-slot='console-radar']")).toBeHidden();

    for (const name of ["Scanner", "Communautés", "Livraison", "Compte"]) {
      const tab = page.getByRole("link", { name, exact: true }).last();
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
    }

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
    const truth = await lookupStore(request, demo.stores.corroborated);
    const side = truth.claims_by_buyers;
    const store = truth.store;
    expect(side.tier).toBe("corroborated");
    if (!store) return;

    await landing.goto();
    await landing.scan(demo.stores.corroborated);
    await expect(landing.console).toHaveAttribute("data-phase", "report", { timeout: 15_000 });
    await expect(landing.console).toHaveAttribute("data-layout", "compact");
    const card = landing.console.locator("[data-slot='last-scan']");
    await expect(card.getByText("Dernier scan")).toBeVisible();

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

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect(await landing.console.locator("img").count()).toBe(0);
    await expectNoLabels(page);
    await expect(landing.levelMap).toHaveAttribute("data-current-tier", "corroborated");

    await landing.scan(demo.numbers.anyTunisian);
    await expect(landing.console).toHaveAttribute("data-phase", "phone-gate");
    await expect(landing.console).toHaveAttribute("data-layout", "console");
    await expect(landing.console.getByText("Vérifier un numéro demande un compte")).toBeVisible();
  });

  test("nothing covers the bottom tab bar", async ({ page, landing }) => {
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

  test("sign in with the demo OTP", async () => {});
});
