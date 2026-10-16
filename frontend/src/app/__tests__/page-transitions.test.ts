/**
 * Every page moves the same way: each `page.tsx` under src/app/[locale] draws itself inside
 * `<PageTransition>` (components/motion), so a navigation crossfades its content while the frame
 * stays still. The only pages without it draw nothing: they send on to another page (`redirect`)
 * or to the 404 (`notFound`), and that page carries the transition.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = resolve(process.cwd(), "src/app/[locale]");

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : pages(path);
    return name === "page.tsx" ? [path] : [];
  });
}

/** The page's own body draws nothing: it only redirects or calls notFound(). */
function drawsNothing(source: string): boolean {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  return !/return\s*\(?\s*</.test(code) && /\b(redirect|notFound)\(/.test(code);
}

describe("page transitions", () => {
  const all = pages(ROOT);

  it("finds the pages", () => {
    expect(all.length).toBeGreaterThan(60);
  });

  it("wraps every page that draws something in <PageTransition>", () => {
    const missing = all.filter((path) => {
      const source = readFileSync(path, "utf8");
      return !source.includes("<PageTransition>") && !drawsNothing(source);
    });
    expect(missing.map((path) => relative(ROOT, path))).toEqual([]);
  });

  it("leaves out only the pages that send on elsewhere", () => {
    const without = all
      .filter((path) => !readFileSync(path, "utf8").includes("<PageTransition>"))
      .map((path) => relative(ROOT, path).replaceAll("\\", "/"));
    expect(without.sort()).toEqual(
      [
        "(app)/communities/page.tsx",
        "(app)/dashboard/page.tsx",
        "(app)/moderation/appeals/[id]/page.tsx",
        "(app)/moderation/stores/[id]/page.tsx",
        "(site)/[...rest]/page.tsx",
      ].sort(),
    );
  });
});
