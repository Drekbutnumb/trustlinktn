import { ids, PERSONA, screensFor, VISITORS } from "./crawl-screens";
import { signInAs } from "./helpers";
import { expect, test, type ConsoleMessage, type Page } from "./pw";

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
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
  }
  return problems;
}

for (const v of VISITORS) {
  test(`every screen opens cleanly for a ${v}`, async ({ page, request }) => {
    test.setTimeout(20 * 60_000);
    if (v !== "guest") await signInAs(page, PERSONA[v]);
    const found: string[] = [];
    for (const path of screensFor(v, await ids(request))) {
      for (const p of await visit(page, path)) found.push(`${path} — ${p}`);
    }
    if (found.length) console.log(`\n[app crawl ${v}]\n${found.join("\n")}\n`);
    expect(found, `${found.length} problems as a ${v}`).toEqual([]);
  });
}
