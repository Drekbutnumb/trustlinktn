/**
 * Test helper: the pages that exist today, read from the folders under src/app/[locale]/.
 *
 * Used by the tests that guard "a link never opens the 404 page": `BUILT_ROUTES`
 * (src/lib/__tests__/routes.test.ts) and the assistant's action buttons
 * (src/features/assistant/__tests__/actionRoutes.test.ts). Never imported by the app.
 */
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/** Vitest runs from frontend/ (vitest.config.mts). */
export const APP_PAGES_DIR = resolve(process.cwd(), "src/app/[locale]");

const PAGE_FILE = /^page\.(?:tsx|ts|jsx|js)$/;

/**
 * The app paths (locale-free, as in `ROUTES`) that have a `page` file: `/` for
 * src/app/[locale]/page.tsx, `/sign-in` for src/app/[locale]/sign-in/page.tsx...
 *
 * Next.js folder conventions: a route group `(name)` adds no segment; dynamic segments
 * (`[id]`, the `[...rest]` catch-all that renders the 404), private folders (`_name`) and
 * parallel slots (`@name`) are not fixed pages and are skipped.
 */
export function appPagePaths(dir: string = APP_PAGES_DIR): Set<string> {
  const paths = new Set<string>();
  if (!existsSync(dir)) return paths;

  const walk = (folder: string, segments: readonly string[]) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isFile()) {
        if (PAGE_FILE.test(entry.name)) paths.add(`/${segments.join("/")}`);
        continue;
      }
      if (!entry.isDirectory()) continue;
      const name = entry.name;
      if (name.startsWith("[") || name.startsWith("_") || name.startsWith("@")) continue;
      const isGroup = name.startsWith("(") && name.endsWith(")");
      walk(resolve(folder, name), isGroup ? segments : [...segments, name]);
    }
  };

  walk(dir, []);
  return paths;
}
