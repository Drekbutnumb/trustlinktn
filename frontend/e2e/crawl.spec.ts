import type { ConsoleMessage, Page } from "@playwright/test";

import { ids, pagesFor, PERSONA, VISITORS } from "./crawl-pages";
import { expect, requireBackend, signInAs, test } from "./fixtures";

const PHONE_SKIP = "the crawl runs once, at desktop size";

const EXPECTED = [/status of 40[134]/, /Download the React DevTools/];

async function visit(page: Page, path: string): Promise<string[]> {
  const problems: string[] = [];
  const onConsole = (m: ConsoleMessage) => {
    if (m.type() === "error" && !EXPECTED.some((re) => re.test(m.text())))
      problems.push(`console: ${m.text().slice(0, 300)}`);
  };
  const onPageError = (e: Error) => problems.push(`page error: ${e.message.slice(0, 300)}`);
  const onResponse = (r: { status(): number; url(): string; request(): { method(): string } }) => {
    if (r.status() >= 500)
      problems.push(
        `API ${r.status()}: ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, "")}`,
      );
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);
  try {
    const res = await page.goto(path, { waitUntil: "domcontentloaded" });
    if (res && res.status() >= 500) problems.push(`page ${res.status()}`);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    if (await page.getByText(/Application error|Unhandled Runtime Error/).count())
      problems.push("error screen shown");
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
  }
  return problems;
}

for (const visitor of VISITORS) {
  test(`every page opens cleanly for a ${visitor}`, async ({
    page,
    request,
    backend,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", PHONE_SKIP);
    test.setTimeout(8 * 60_000);
    requireBackend(backend);
    if (visitor !== "guest") await signInAs(page, PERSONA[visitor]);
    const found: string[] = [];
    for (const path of pagesFor(visitor, await ids(request))) {
      for (const p of await visit(page, path)) found.push(`${path} — ${p}`);
    }
    if (found.length) console.log(`\n[crawl ${visitor}]\n${found.join("\n")}\n`);
    expect(found, `${found.length} problems as a ${visitor}`).toEqual([]);
  });
}
