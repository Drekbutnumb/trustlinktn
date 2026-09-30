/**
 * Guards the three message catalogs (messages/{fr,ar,en}.json):
 *
 * 1. the three files have the same set of leaf keys (fr.json is the source catalog: next-intl's
 *    typed `t()` is checked against it, so a key missing from ar/en would silently render the
 *    key path in that language);
 * 2. every leaf is a non-empty string (next-intl treats an empty string as a missing message);
 * 3. every ICU message compiles and formats in its own locale (plural/selectordinal syntax,
 *    the mandatory `other` branch, balanced braces, rich-text tags);
 * 4. a message uses the same ICU arguments and rich-text tags in the three languages (a
 *    forgotten `{count}` in one language would throw at render time in that language only).
 *
 * Keys still being added by a feature agent can be listed in ALLOWED_MISSING (with the reason)
 * so the suite stays green while the translation catches up; the diff is still printed.
 */
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../ar.json";
import en from "../en.json";
import fr from "../fr.json";

type Catalog = Record<string, unknown>;
type Locale = "fr" | "ar" | "en";

const catalogs: Record<Locale, Catalog> = { fr, ar, en };
const locales = Object.keys(catalogs) as Locale[];

/**
 * Leaf keys allowed to be missing from some catalogs, with the reason. Keep it empty in a
 * healthy tree; entries are temporary and must name the agent/feature that will fill them.
 */
const ALLOWED_MISSING: ReadonlyArray<{ key: string; reason: string }> = [];

/** Top-level keys that are not messages (e.g. a `_review` notes array) are ignored. */
const isMetaKey = (key: string): boolean => key.startsWith("_");

const isObject = (value: unknown): value is Catalog =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function flatten(
  catalog: Catalog,
  prefix = "",
  acc = new Map<string, unknown>(),
): Map<string, unknown> {
  for (const [key, value] of Object.entries(catalog)) {
    if (!prefix && isMetaKey(key)) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (isObject(value)) flatten(value, path, acc);
    else acc.set(path, value);
  }
  return acc;
}

const flat: Record<Locale, Map<string, unknown>> = {
  fr: flatten(catalogs.fr),
  ar: flatten(catalogs.ar),
  en: flatten(catalogs.en),
};

const allKeys = [...new Set(locales.flatMap((locale) => [...flat[locale].keys()]))].sort();
const allowed = new Set(ALLOWED_MISSING.map((entry) => entry.key));

/**
 * Top-level ICU arguments (`{name}` / `{name, plural, ...}`) and rich-text tags (`<b>`) of a
 * message. Only depth-0 arguments count: plural option bodies are language-specific text.
 */
function signature(message: string): { args: string[]; tags: string[] } {
  const args = new Set<string>();
  let depth = 0;
  for (let i = 0; i < message.length; i++) {
    const char = message[i];
    if (char === "{") {
      if (depth === 0) {
        const match = /^\{\s*([A-Za-z0-9_]+)\s*[,}]/.exec(message.slice(i));
        if (match) args.add(match[1]);
      }
      depth++;
    } else if (char === "}") {
      depth = Math.max(0, depth - 1);
    }
  }
  const tags = new Set<string>();
  for (const match of message.matchAll(/<([A-Za-z][A-Za-z0-9]*)>/g)) tags.add(match[1]);
  return { args: [...args].sort(), tags: [...tags].sort() };
}

describe("message catalogs", () => {
  it("have the same leaf keys in fr, ar and en", () => {
    const diff: string[] = [];
    const tolerated: string[] = [];
    for (const key of allKeys) {
      const missing = locales.filter((locale) => !flat[locale].has(key));
      if (missing.length === 0) continue;
      const line = `${key} — missing in ${missing.join(", ")}`;
      if (allowed.has(key)) tolerated.push(line);
      else diff.push(line);
    }
    if (tolerated.length) {
      console.warn(`Tolerated (ALLOWED_MISSING):\n  ${tolerated.join("\n  ")}`);
    }
    expect(diff, `Keys that differ between the catalogs:\n  ${diff.join("\n  ")}`).toEqual([]);
  });

  it("list only keys that are really missing in ALLOWED_MISSING", () => {
    const stale = ALLOWED_MISSING.filter(({ key }) =>
      locales.every((locale) => flat[locale].has(key)),
    );
    expect(stale, "these allow-list entries are complete now: remove them").toEqual([]);
  });

  it.each(locales)("%s: every leaf is a non-empty string", (locale) => {
    const bad = [...flat[locale]]
      .filter(([, value]) => typeof value !== "string" || value.trim() === "")
      .map(([key]) => key);
    expect(bad).toEqual([]);
  });

  it.each(locales)("%s: every message formats in its locale", (locale) => {
    const t = createTranslator({
      locale,
      // Cast: next-intl types `messages` as the fr.json shape; the key-set test above is the
      // real check, this one only needs the runtime object.
      messages: catalogs[locale] as unknown as typeof fr,
      onError: (error) => {
        throw error;
      },
    }) as unknown as {
      markup: (key: string, values: Record<string, unknown>) => string;
    };
    const failures: string[] = [];
    for (const [key, message] of flat[locale]) {
      if (typeof message !== "string") continue;
      const { args, tags } = signature(message);
      // 0, 1, 2, 3, 11 and 100 cover every CLDR plural category (zero/one/two/few/many/other).
      for (const n of [0, 1, 2, 3, 11, 100]) {
        const values: Record<string, unknown> = {};
        for (const tag of tags) values[tag] = (chunks: string) => `<${tag}>${chunks}</${tag}>`;
        for (const arg of args) values[arg] = n;
        try {
          t.markup(key, values);
        } catch (error) {
          failures.push(`${key} (n=${n}): ${(error as Error).message}`);
          break;
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("use the same ICU arguments and rich-text tags in every language", () => {
    const mismatches: string[] = [];
    for (const key of allKeys) {
      const present = locales.filter((locale) => typeof flat[locale].get(key) === "string");
      if (present.length < 2) continue;
      const reference = signature(flat[present[0]].get(key) as string);
      for (const locale of present.slice(1)) {
        const other = signature(flat[locale].get(key) as string);
        if (
          other.args.join() !== reference.args.join() ||
          other.tags.join() !== reference.tags.join()
        ) {
          mismatches.push(
            `${key}: ${present[0]} {${reference.args.join(", ")}} <${reference.tags.join(", ")}> ≠ ` +
              `${locale} {${other.args.join(", ")}} <${other.tags.join(", ")}>`,
          );
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});
