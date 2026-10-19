import fs from "node:fs";
import path from "node:path";

import { builtLocales, messagesFor } from "@/lib/i18n";

const MOBILE = path.resolve(__dirname, "../../..");
const HOOK = /useTranslations\(\s*["'`]([A-Za-z0-9_]+)/g;

function sources(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!["__tests__", "shared", "node_modules"].includes(entry.name)) sources(full, acc);
    } else if (/\.(tsx?|m?js)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

const used = new Set<string>();
for (const file of sources(path.join(MOBILE, "src")))
  for (const m of fs.readFileSync(file, "utf8").matchAll(HOOK)) used.add(m[1]);
used.delete("app");

describe("the app's words", () => {
  it("builds only the catalog of the language in use", () => {
    expect(builtLocales()).toEqual([]);
    const fr = messagesFor("fr");
    expect(builtLocales()).toEqual(["fr"]);
    expect(messagesFor("fr")).toBe(fr);
    expect(fr).toHaveProperty("app");
    expect(fr).not.toHaveProperty("_review");
    messagesFor("ar");
    expect(builtLocales()).toEqual(["fr", "ar"]);
  });

  it.each(["fr", "ar", "en"] as const)("%s has every namespace the app reads", (locale) => {
    const words = messagesFor(locale) as Record<string, unknown>;
    for (const ns of used) expect(words).toHaveProperty(ns);
  });

  it("does not carry the website's moderator and landing words", () => {
    const words = messagesFor("en") as Record<string, unknown>;
    const extra = Object.keys(words).filter((ns) => ns !== "app" && !used.has(ns));
    expect(extra).toEqual([]);
    expect(Object.keys(words).some((ns) => ns.startsWith("mod"))).toBe(false);
  });
});
