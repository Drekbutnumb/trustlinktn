import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

export const APP_PAGES_DIR = resolve(process.cwd(), "src/app/[locale]");

const PAGE_FILE = /^page\.(?:tsx|ts|jsx|js)$/;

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
