// Chapter 5 screenshots (Sprint 5: the Marché, orders, messages, the proof locker, the guide, the phone app).
// For every website shot it saves four files: <name>.png (website, light), <name>-dark.png (website, dark),
// <name>-app.png (the same feature in the phone app, light) and <name>-app-dark.png (dark).
// Usage, from D:\trustlinktn:   node docs/report/tools/shots/shots-c5.mjs [name ...]
// Ids (orders, conversations, products) are read at run time from the API or the UI, never hard-coded.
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

const APP_DEV = ['[data-testid="demo-personas"]'];

/** Opens a phone-app route, hides the dev box, waits for the page. */
async function openApp(page, route, ms = 1500) {
  await page.goto(route);
  await settle(page, ms);
  await hideDevPanels(page, APP_DEV);
}

/** An API read as `persona` (ids that change with each seed). */
async function apiGet(browser, persona, path, client = "web") {
  const ctx = await browser.newContext();
  try {
    const t = await token(ctx.request, persona, client);
    const res = await ctx.request.get(`${API}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${t}`, "X-Client-Type": client },
    });
    if (!res.ok()) throw new Error(`GET ${path} as ${persona}: ${res.status()} ${await res.text()}`);
    return await res.json();
  } finally {
    await ctx.close();
  }
}


/** An authenticated API call as `persona`; returns the parsed JSON (null for 204). */
async function apiCall(browser, persona, method, path, data, client = "web") {
  const ctx = await browser.newContext();
  try {
    const t = await token(ctx.request, persona, client);
    const res = await ctx.request.fetch(`${API}/api/v1${path}`, {
      method,
      data,
      headers: { Authorization: `Bearer ${t}`, "X-Client-Type": client },
    });
    if (!res.ok()) throw new Error(`${method} ${path} as ${persona}: ${res.status()} ${await res.text()}`);
    return res.status() === 204 ? null : await res.json();
  } finally {
    await ctx.close();
  }
}

/** Amira's basket lines, flat: what a capture must give back as it found it. */
export async function basketLines(browser, persona = "buyer_amira") {
  const b = await apiGet(browser, persona, "/me/basket");
  return b.groups.flatMap((g) =>
    g.lines.map((l) => ({
      id: l.id,
      product_id: l.product.id,
      name: l.product.name,
      options: l.options,
      quantity: l.quantity,
      store: g.store.name,
    })),
  );
}

/** Puts a basket back to `saved` (from basketLines): extra lines removed, changed ones patched, missing ones added. */
export async function restoreBasket(browser, saved, persona = "buyer_amira") {
  const now = await basketLines(browser, persona);
  const keep = new Map(saved.map((l) => [l.id, l]));
  for (const l of now) {
    const want = keep.get(l.id);
    if (!want) {
      await apiCall(browser, persona, "DELETE", `/me/basket/lines/${l.id}`);
    } else if (JSON.stringify(want.options) !== JSON.stringify(l.options) || want.quantity !== l.quantity) {
      await apiCall(browser, persona, "PATCH", `/me/basket/lines/${l.id}`, {
        options: want.options,
        quantity: want.quantity,
      });
    }
  }
  const present = new Set(now.map((l) => l.id));
  for (const l of saved)
    if (!present.has(l.id))
      await apiCall(browser, persona, "PUT", "/me/basket/lines", {
        product_id: l.product_id,
        options: l.options,
        quantity: l.quantity,
      });
}

/** c5-market: the Marché in feed view, newest first, delivered to Tunis, the strip and the first cards. */
export async function market(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "buyer_amira" });
  try {
    await page.goto("/market");
    await settle(page);
    await page.getByTestId("market-governorate").selectOption("tunis");
    await settle(page, 1200);
    await page.getByTestId("market-card").first().waitFor();
    await page.evaluate(() => {
      const top = document.getElementById("recent-title").getBoundingClientRect().top;
      window.scrollTo(0, window.scrollY + top - 18);
    });
    await page.waitForTimeout(700);
    await shot(page, outFile("c5-market", { theme }));
  } finally {
    await context.close();
  }

  const app = await appPage(browser, { theme, persona: "buyer_amira" });
  try {
    await openApp(app.page, "/market");
    const gov = app.page.getByTestId("market-governorate");
    if (!/Tunis/.test((await gov.getAttribute("aria-label")) ?? "")) {
      await gov.click();
      await app.page.getByText("Tunis", { exact: true }).first().click();
      await settle(app.page, 1200);
    }
    await shot(app.page, outFile("c5-market", { theme, device: "app" }));
  } finally {
    await app.context.close();
  }
}


const ROBE = "Robe lin beige, coupe droite";
const CHIC_PROFILE_PATH = "/public/stores/chic-store";

/** The ordering page of Chic Store, from the robe's window, up to step 3 with the consent not ticked. */
async function webCheckoutToStep3(context, page) {
  await page.goto("/market");
  await settle(page);
  await page.getByTestId("market-governorate").selectOption("tunis");
  await settle(page, 800);
  await page
    .getByTestId("market")
    .getByRole("button", { name: new RegExp(`^Ouvrir ${ROBE}`) })
    .first()
    .click();
  const win = page.getByTestId("product-window");
  await win.waitFor();
  await page.waitForTimeout(1200);
  await win.getByTestId("axis-colour").getByRole("button", { name: "Beige" }).click();
  await win.getByTestId("axis-size_clothes").getByRole("button", { name: "M", exact: true }).click();
  const [co] = await Promise.all([context.waitForEvent("page"), win.getByTestId("order-now").click()]);
  await co.waitForURL(/\/checkout\?store=/);
  await co.getByTestId("checkout").waitFor();
  await settle(co, 1000);
  // 1 - the product: the shirt still needs its size
  await co.getByTestId("checkout").getByRole("button", { name: "M", exact: true }).first().click();
  await co.getByTestId("checkout-next").click();
  // 2 - the delivery
  await co.getByTestId("checkout-governorate").selectOption("tunis");
  await co.getByTestId("checkout-city").fill("Le Lac 2");
  await co.getByTestId("checkout-address").fill("Rue du Lac Turkana, immeuble 12");
  await co.getByTestId("checkout-recipient").fill("Amira Trabelsi");
  await co.getByTestId("checkout-next").click();
  // 3 - what the store will see: open, consent not ticked
  await co.getByTestId("checkout-consent").waitFor();
  await settle(co, 1200);
  return co;
}

/** c5-checkout: step 3 open, steps 1 and 2 in one line each, the slip filled; nothing is confirmed. */
export async function checkout(browser, theme) {
  const saved = await basketLines(browser);
  // exactly one robe in the basket when the capture starts
  for (const l of saved.filter((l) => l.name === ROBE))
    await apiCall(browser, "buyer_amira", "DELETE", `/me/basket/lines/${l.id}`);
  const base = saved.filter((l) => l.name !== ROBE);
  try {
    const { context, page } = await webPage(browser, { theme, persona: "buyer_amira" });
    try {
      const co = await webCheckoutToStep3(context, page);
      const y = await co.evaluate(() => {
        const slip = document.querySelector('[data-testid="order-slip"]');
        let el = slip;
        while (el && !(parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 12 && el.getBoundingClientRect().width > 1000))
          el = el.parentElement;
        return Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - 6));
      });
      await shot(co, outFile("c5-checkout", { theme }), {
        clip: { x: 160, y, width: 1120, height: 900 - y },
      });
    } finally {
      await context.close();
    }

    // the same page in the phone app: the basket now holds the shirt and the robe, with their sizes
    const basket = await apiGet(browser, "buyer_amira", "/me/basket");
    const chic = basket.groups.find((g) => g.store.slug === "chic-store");
    const app = await appPage(browser, { theme, persona: "buyer_amira" });
    try {
      await openApp(app.page, `/checkout?store=${chic.store.profile_id}`, 2000);
      await app.page.getByTestId("checkout-governorate").click();
      await app.page.getByTestId("gov-tunis").click();
      await app.page.getByTestId("checkout-city").fill("Le Lac 2");
      await app.page.getByTestId("checkout-address").fill("Rue du Lac Turkana, immeuble 12");
      await app.page.getByTestId("checkout-recipient").fill("Amira Trabelsi");
      await app.page.getByTestId("checkout-next").click();
      await app.page.getByTestId("checkout-consent").waitFor();
      await settle(app.page, 1500);
      await app.page.getByTestId("checkout-consent").scrollIntoViewIfNeeded();
      await app.page.waitForTimeout(600);
      await shot(app.page, outFile("c5-checkout", { theme, device: "app" }));
    } finally {
      await app.context.close();
    }
  } finally {
    await restoreBasket(browser, saved);
  }
}

/** Amira's confirmed order at Chic Store (the camel bag), read at run time. */
async function amiraChicOrder(browser) {
  const orders = await apiGet(browser, "buyer_amira", "/me/orders");
  const o = orders.find((x) => x.status === "confirmed" && x.store?.name === "Chic Store");
  if (!o) throw new Error("no confirmed order of buyer_amira at Chic Store");
  return o;
}

/** c5-order: the buyer's view of her confirmed order, with "Vos données, pour cette commande". */
export async function order(browser, theme) {
  const o = await amiraChicOrder(browser);
  const { context, page } = await webPage(browser, { theme, persona: "buyer_amira" });
  try {
    await page.goto(`/orders/${o.id}`);
    await page.locator('[data-testid="my-data"]:visible').waitFor();
    await settle(page, 1500);
    await shot(page, outFile("c5-order", { theme }), { clip: { x: 355, y: 0, width: 1040, height: 760 } });
  } finally {
    await context.close();
  }
  const app = await appPage(browser, { theme, persona: "buyer_amira" });
  try {
    await openApp(app.page, `/orders/${o.id}`, 2000);
    await app.page.getByTestId("my-data").scrollIntoViewIfNeeded();
    await app.page.waitForTimeout(700);
    await shot(app.page, outFile("c5-order", { theme, device: "app" }));
  } finally {
    await app.context.close();
  }
}

/** c5-board: Chic Store's order board in its five columns, the toolbar with "+ Commande hors Marché". */
export async function board(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "chic_owner" });
  try {
    await page.goto("/dashboard/orders");
    await page.getByTestId("orders-board").waitFor();
    await page.getByTestId("store-order-row").first().waitFor();
    await settle(page, 1800);
    await shot(page, outFile("c5-board", { theme }), { clip: { x: 358, y: 78, width: 1012, height: 620 } });
  } finally {
    await context.close();
  }
  // the app shows the five columns as a strip of tabs: the first one, "À confirmer", with its cards
  const app = await appPage(browser, { theme, persona: "chic_owner" });
  try {
    await openApp(app.page, "/dashboard/orders", 2500);
    await app.page.getByTestId("board-card").first().waitFor();
    await shot(app.page, outFile("c5-board", { theme, device: "app" }));
  } finally {
    await app.context.close();
  }
}

/** c5-messages: Youssef's question to Mode Sfax, with the store's message asking to be paid first and the warning. */
export async function messages(browser, theme) {
  const list = await apiGet(browser, "buyer_youssef", "/me/conversations");
  const c = list.items.find((x) => x.kind === "question" && x.other?.name === "Mode Sfax");
  if (!c) throw new Error("no question of buyer_youssef to Mode Sfax");
  const { context, page } = await webPage(browser, { theme, persona: "buyer_youssef" });
  try {
    await page.goto("/messages");
    await page.getByTestId("conversation-row").first().waitFor();
    const row = page.getByTestId("conversation-row").filter({ hasText: "Mode Sfax" }).first();
    await row.click();
    await page.getByTestId("pay-first-warning").waitFor();
    await settle(page, 1500);
    await shot(page, outFile("c5-messages", { theme }), { clip: { x: 364, y: 84, width: 996, height: 796 } });
  } finally {
    await context.close();
  }
  const app = await appPage(browser, { theme, persona: "buyer_youssef" });
  try {
    await openApp(app.page, `/messages/${c.id}`, 2500);
    await app.page.getByTestId("pay-first-warning").waitFor();
    await shot(app.page, outFile("c5-messages", { theme, device: "app" }));
  } finally {
    await app.context.close();
  }
}

const COMPOSER_TEXT = "Page electro.bizerte.demo na9ab, khallast w ma jani chay";

/** c5-composer: the writing box of "Avant d'acheter" refusing a label word, with the link to the claim window. */
export async function composer(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "buyer_karim" });
  try {
    await page.goto("/home?feed=community");
    const box = page.getByTestId("composer");
    await box.waitFor();
    await settle(page, 1200);
    await box.locator("select").first().selectOption({ label: "Avant d'acheter" });
    await box.getByLabel("Titre").fill(COMPOSER_TEXT);
    await box.getByTestId("text-check").waitFor();
    await page.evaluate(() => document.activeElement?.blur());
    await settle(page, 1200);
    const b = await box.boundingBox();
    const limits = await box.getByTestId("limits-line").boundingBox();
    await shot(page, outFile("c5-composer", { theme }), {
      clip: {
        x: Math.round(b.x) - 6,
        y: Math.round(b.y) - 6,
        width: Math.round(b.width) + 12,
        height: Math.round(limits.y + limits.height - b.y) + 16,
      },
    });
  } finally {
    await context.close();
  }
  const app = await appPage(browser, { theme, persona: "buyer_karim" });
  try {
    await openApp(app.page, "/communities", 2500);
    await app.page.getByTestId("composer-open").click();
    await app.page.getByTestId("composer-title").waitFor();
    await app.page.getByTestId("composer").getByText("Avant d'acheter").first().click();
    await app.page.getByTestId("composer-title").fill(COMPOSER_TEXT);
    await app.page.getByTestId("text-check").waitFor();
    await settle(app.page, 1200);
    await shot(app.page, outFile("c5-composer", { theme, device: "app" }));
  } finally {
    await app.context.close();
  }
}

/** c5-recorder: Chic Store's "Mes envois": the packing video filmed in the app, level 2, server times and fingerprint. */
export async function recorder(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "chic_owner" });
  try {
    await page.goto("/proofs");
    await page.getByRole("button", { name: "Mes envois" }).waitFor();
    await settle(page, 1000);
    await page.getByRole("button", { name: "Mes envois" }).click();
    const card = page.getByTestId("proof-purchase").first();
    await card.waitFor();
    await card.getByTestId("proof-captured").waitFor();
    await settle(page, 1500);
    const b = await card.boundingBox();
    await shot(page, outFile("c5-recorder", { theme }), {
      clip: { x: Math.round(b.x) - 4, y: Math.round(b.y) - 4, width: Math.round(b.width) + 8, height: Math.round(b.height) + 8 },
    });
  } finally {
    await context.close();
  }
  const app = await appPage(browser, { theme, persona: "chic_owner" });
  try {
    await openApp(app.page, "/proofs", 2500);
    await app.page.getByTestId("proofs-tabs-store").click();
    await app.page.getByTestId("proof-captured").waitFor();
    await settle(app.page, 1500);
    await shot(app.page, outFile("c5-recorder", { theme, device: "app" }));
  } finally {
    await app.context.close();
  }
}

/** Gives the guide back closed for `persona` (a capture must never leave it open on shared data). */
async function closeGuide(browser, persona) {
  await apiCall(browser, persona, "PUT", "/me/guide", { action: "dismiss" });
}

/** c5-guide-step: the first step of the guide on Vérifier (web: from the account menu; app: from Profil). */
export async function guideStep(browser, theme) {
  const persona = "buyer_salma";
  try {
    const { context, page } = await webPage(browser, { theme, persona });
    try {
      await page.goto("/home");
      await settle(page, 1500);
      await page.getByRole("button", { name: /@salma/ }).first().click();
      await page.getByTestId("account-guide").click();
      await page.getByTestId("guide-start").click();
      await page.waitForURL(/[/]check/);
      await page.getByTestId("guide-popover").waitFor();
      await page.getByTestId("guide-ring").waitFor();
      await settle(page, 1800);
      await shot(page, outFile("c5-guide-step", { theme }), {
        clip: { x: 300, y: 0, width: 1140, height: 640 },
      });
      // afterwards: Quitter, then the choice not to see it again
      await page.getByTestId("guide-quit").click();
      const dismiss = page.getByRole("button", { name: /Ne plus afficher/ });
      if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
    } finally {
      await context.close();
    }
    const app = await appPage(browser, { theme, persona });
    try {
      await openApp(app.page, "/profile", 2500);
      await app.page.getByTestId("menu-guide").click();
      await app.page.getByTestId("guide-start").click();
      await app.page.waitForURL(/[/]check/);
      await app.page.getByTestId("guide-popover").waitFor();
      await app.page.getByTestId("guide-phase-shown").waitFor({ state: "attached" });
      await settle(app.page, 1800);
      await shot(app.page, outFile("c5-guide-step", { theme, device: "app" }));
      await app.page.getByTestId("guide-quit").click();
      const dismiss = app.page.getByTestId("guide-quit-dismiss");
      if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
    } finally {
      await app.context.close();
    }
  } finally {
    await closeGuide(browser, persona);
  }
}

/** c5-app-market: phone only. The Marché feed, delivered to Tunis, the first cards with their total for the courier. */
export async function appMarket(browser, theme) {
  const app = await appPage(browser, { theme, persona: "buyer_amira" });
  try {
    await openApp(app.page, "/market");
    const gov = app.page.getByTestId("market-governorate");
    if (!/Tunis/.test((await gov.getAttribute("aria-label")) ?? "")) {
      await gov.click();
      await app.page.getByText("Tunis", { exact: true }).first().click();
      await settle(app.page, 1200);
    }
    await app.page.getByTestId("market-card").first().waitFor();
    await shot(app.page, outFile("c5-app-market", { theme }));
  } finally {
    await app.context.close();
  }
}

/** c5-app-proofs: phone only. Mes preuves, reached from Mes commandes: the purchase made outside, its files, "Filmer le déballage". */
export async function appProofs(browser, theme) {
  const app = await appPage(browser, { theme, persona: "buyer_amira" });
  try {
    await openApp(app.page, "/orders", 2000);
    await app.page.getByText("Mes preuves", { exact: true }).first().click();
    await app.page.waitForURL(/[/]proofs/);
    await app.page.getByTestId("proof-purchase").first().waitFor();
    await settle(app.page, 1800);
    await hideDevPanels(app.page, APP_DEV);
    await shot(app.page, outFile("c5-app-proofs", { theme }));
  } finally {
    await app.context.close();
  }
}

/** c5-app-ar-orders: phone only, in Arabic in both themes. Mes commandes right to left. */
export async function appArOrders(browser, theme) {
  const app = await appPage(browser, { theme, persona: "buyer_amira", locale: "ar" });
  try {
    await openApp(app.page, "/orders", 2500);
    await app.page.getByTestId("orders").waitFor().catch(() => {});
    await settle(app.page, 1500);
    await shot(app.page, outFile("c5-app-ar-orders", { theme }));
  } finally {
    await app.context.close();
  }
}

const SHOTS = { "c5-market": market, "c5-checkout": checkout, "c5-order": order, "c5-board": board, "c5-messages": messages, "c5-composer": composer, "c5-recorder": recorder, "c5-guide-step": guideStep,
  "c5-app-market": appMarket,
  "c5-app-proofs": appProofs,
  "c5-app-ar-orders": appArOrders,
};

// Runner: `node docs/report/tools/shots/shots-c5.mjs [name ...]` captures the named shots (or all), light then dark.
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("shots-c5.mjs")) {
  const wanted = process.argv.slice(2);
  const names = wanted.length ? wanted : Object.keys(SHOTS);
  const browser = await chromium.launch();
  let failed = 0;
  for (const name of names) {
    const fn = SHOTS[name];
    if (!fn) {
      console.error(`unknown shot ${name}`);
      failed++;
      continue;
    }
    for (const theme of ["light", "dark"]) {
      try {
        await fn(browser, theme);
        console.log(`ok   ${name} (${theme})`);
      } catch (e) {
        failed++;
        console.error(`FAIL ${name} (${theme}): ${e.message}`);
      }
    }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
}
