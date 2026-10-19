import type { ConsoleMessage, Page } from "@playwright/test";

import { ids, pagesFor, PERSONA, VISITORS } from "./crawl-pages";
import { expect, requireBackend, signInAs, test } from "./fixtures";

const LOCALES = ["ar", "en"] as const;
const WORD_ERROR = /MISSING_MESSAGE|INSUFFICIENT_PATH|INVALID_KEY|FORMATTING_ERROR/;

async function missingWords(page: Page, path: string): Promise<string[]> {
  const found: string[] = [];
  const onConsole = (m: ConsoleMessage) => {
    if (WORD_ERROR.test(m.text())) found.push(m.text().slice(0, 200));
  };
  page.on("console", onConsole);
  try {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  } finally {
    page.off("console", onConsole);
  }
  return found;
}

for (const locale of LOCALES) {
  for (const visitor of VISITORS) {
    test(`every page has all its words in ${locale} for a ${visitor}`, async ({
      page,
      request,
      backend,
    }, testInfo) => {
      test.skip(testInfo.project.name !== "chromium", "the words crawl runs once, at desktop size");
      test.setTimeout(8 * 60_000);
      requireBackend(backend);
      if (visitor !== "guest") await signInAs(page, PERSONA[visitor]);
      const found: string[] = [];
      for (const path of pagesFor(visitor, await ids(request))) {
        const target = `/${locale}${path === "/" ? "" : path}`;
        for (const p of await missingWords(page, target)) found.push(`${target} — ${p}`);
      }
      expect(found, `${found.length} missing words in ${locale}`).toEqual([]);
    });
  }
}
