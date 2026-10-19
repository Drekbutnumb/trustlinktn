// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import fr from "../fr.json";

type Catalog = Record<string, unknown>;

const RESERVED: ReadonlyArray<{ prefix: string; reason: string }> = [
  {
    prefix: "auth.",
    reason: "sign-in / sign-up / profile screens (api map 4) are not built yet",
  },
  {
    prefix: "errors.codes.",
    reason:
      "one message per backend error code (api map 2.2), read by code when a screen shows an ApiError",
  },
  {
    prefix: "common.status.loading",
    reason:
      "the shared loading line: `loadingLabel` of LoadMore (components/ui/pagination.tsx) and the " +
      "per-route loading.tsx of the list screens not built yet. Its only reader was the " +
      "locale-level loading.tsx, removed because it turned every unknown URL into a soft 404",
  },
];

const SRC_DIR = fileURLToPath(new URL("../../src", import.meta.url));
const SOURCE_FILE = /\.(?:ts|tsx|mts|js|mjs|jsx)$/;
const TEST_FILE = /\.(?:test|spec)\./;
const SKIPPED_DIRS = new Set(["__tests__", "node_modules"]);

const isObject = (value: unknown): value is Catalog =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function leafKeys(catalog: Catalog, prefix = "", acc: string[] = []): string[] {
  for (const [key, value] of Object.entries(catalog)) {
    if (!prefix && key.startsWith("_")) continue;
    const full = prefix ? `${prefix}.${key}` : key;
    if (isObject(value)) leafKeys(value, full, acc);
    else acc.push(full);
  }
  return acc;
}

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) sourceFiles(full, acc);
    } else if (SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[\s;,{}()])\/\/[^\n]*/g, "$1");
}

const KEY_LIKE = /^[\w.]+$/;
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Pattern = RegExp;

function templatePattern(body: string): Pattern | null {
  let regex = "";
  let staticText = "";
  let i = 0;
  while (i < body.length) {
    const start = body.indexOf("${", i);
    if (start < 0) {
      staticText += body.slice(i);
      regex += escapeRegExp(body.slice(i));
      break;
    }
    staticText += body.slice(i, start);
    regex += escapeRegExp(body.slice(i, start));
    let depth = 1;
    let end = start + 2;
    while (end < body.length && depth > 0) {
      if (body[end] === "{") depth++;
      else if (body[end] === "}") depth--;
      end++;
    }
    regex += "(\\w+)";
    i = end;
  }
  if (!staticText || !KEY_LIKE.test(staticText)) return null;
  return new RegExp(`^${regex}$`);
}

function firstArgument(source: string, open: number): string {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const char = source[i];
    if (char === "(" || char === "[" || char === "{") depth++;
    else if (char === ")" || char === "]" || char === "}") {
      depth--;
      if (depth === 0) return source.slice(open + 1, i);
    } else if (char === "," && depth === 1) {
      return source.slice(open + 1, i);
    }
  }
  return source.slice(open + 1);
}

interface FileScan {
  namespaces: Set<string>;
  literals: Set<string>;
  patterns: Pattern[];
  dynamic: boolean;
}

const NAMESPACE_CALL =
  /(?:useTranslations|getTranslations)\s*(?:<[^<>()]*>)?\s*\(\s*(?:["'`]([\w.]+)["'`]|\))/g;
const NAMESPACE_OPTION = /\bnamespace\s*:\s*["'`]([\w.]+)["'`]/g;
const NAMESPACE_TYPE = /useTranslations\s*<\s*["']([\w.]+)["']\s*>/g;
const TRANSLATOR_BINDING =
  /\b(?:const|let|var)\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\b/g;
const STRING_LITERAL = /(["'])((?:\\.|(?!\1)[^\\\n])*)\1/g;
const TEMPLATE_LITERAL = /`((?:\\.|[^`\\])*)`/g;

function scanFile(source: string): FileScan {
  const scan: FileScan = {
    namespaces: new Set(),
    literals: new Set(),
    patterns: [],
    dynamic: false,
  };
  for (const match of source.matchAll(NAMESPACE_CALL)) scan.namespaces.add(match[1] ?? "");
  for (const regex of [NAMESPACE_OPTION, NAMESPACE_TYPE]) {
    for (const match of source.matchAll(regex)) scan.namespaces.add(match[1]);
  }
  for (const match of source.matchAll(STRING_LITERAL)) {
    if (KEY_LIKE.test(match[2])) scan.literals.add(match[2]);
  }
  for (const match of source.matchAll(TEMPLATE_LITERAL)) {
    const body = match[1];
    if (!body.includes("${")) {
      if (KEY_LIKE.test(body)) scan.literals.add(body);
      continue;
    }
    const pattern = templatePattern(body);
    if (pattern) scan.patterns.push(pattern);
  }
  for (const binding of source.matchAll(TRANSLATOR_BINDING)) {
    const calls = new RegExp(`\\b${binding[1]}(?:\\.(?:rich|raw|has|markup))?\\(`, "g");
    for (const call of source.matchAll(calls)) {
      const argument = firstArgument(source, call.index + call[0].length - 1).trim();
      if (argument && !/["'`]/.test(argument)) scan.dynamic = true;
    }
  }
  return scan;
}

const files = sourceFiles(SRC_DIR).map((file) =>
  scanFile(stripComments(fs.readFileSync(file, "utf8"))),
);
const allLiterals = new Set(files.flatMap((file) => [...file.literals]));
const namespaces = new Set(files.flatMap((file) => [...file.namespaces]));

const matchesPattern = (patterns: Pattern[], candidate: string): boolean =>
  patterns.some((pattern) => {
    const match = pattern.exec(candidate);
    return match !== null && match.slice(1).every((segment) => allLiterals.has(segment));
  });

const restOf = (key: string, namespace: string): string | null =>
  namespace === "" ? key : key.startsWith(`${namespace}.`) ? key.slice(namespace.length + 1) : null;

function isReferenced(key: string): boolean {
  if (allLiterals.has(key)) return true;
  for (const namespace of namespaces) {
    const rest = restOf(key, namespace);
    if (rest !== null && rest.includes(".") && allLiterals.has(rest)) return true;
  }
  return files.some((file) => {
    if (file.namespaces.size === 0) return matchesPattern(file.patterns, key);
    for (const namespace of file.namespaces) {
      const rest = restOf(key, namespace);
      if (rest === null) continue;
      if (file.literals.has(rest) || matchesPattern(file.patterns, rest)) return true;
      if (file.dynamic && !rest.includes(".") && allLiterals.has(rest)) return true;
    }
    return false;
  });
}

const reservedEntry = (key: string) => RESERVED.find(({ prefix }) => key.startsWith(prefix));
const unreferenced = leafKeys(fr).filter((key) => !isReferenced(key));

describe("message keys", () => {
  it("are all referenced from src, or reserved for screens not built yet", () => {
    expect(
      namespaces.size,
      "no translator namespace found under src: the scan is broken",
    ).toBeGreaterThan(0);
    const dead = unreferenced.filter((key) => !reservedEntry(key));
    expect(
      dead,
      "Keys that nothing under src reads: delete them from messages/{fr,ar,en}.json " +
        "(or reserve their namespace in RESERVED with the reason):\n  " +
        dead.join("\n  "),
    ).toEqual([]);
  });

  it("list only namespaces that still have unreferenced keys in RESERVED", () => {
    const stale = RESERVED.filter(
      ({ prefix }) => !unreferenced.some((key) => key.startsWith(prefix)),
    ).map(({ prefix }) => prefix);
    expect(stale, "every key of these namespaces is referenced now: remove the entries").toEqual(
      [],
    );
  });
});
