import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
export const APP = join(SRC, "app", "[locale]");
const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"];
const IMPORT = /(?:^|[\s;])(?:import|export)\s+(?!type\s)(?:[^'";]*?\sfrom\s+)?["']([^"']+)["']/g;
const DYNAMIC = /import\(\s*["']([^"']+)["']\s*\)/g;
const HOOK = /useTranslations\(\s*["'`]([A-Za-z0-9_]+)/g;
const ROUTE_FILES = new Set(["page.tsx", "layout.tsx", "error.tsx", "not-found.tsx"]);

function resolveImport(from, spec) {
  let base;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const ext of EXTENSIONS) {
    const file = base + ext;
    if (existsSync(file) && statSync(file).isFile() && /\.(tsx?|m?js)$/.test(file)) return file;
  }
  return null;
}

const cache = new Map();

function fileFacts(file) {
  if (cache.has(file)) return cache.get(file);
  const text = readFileSync(file, "utf8");
  const imports = new Set();
  for (const re of [IMPORT, DYNAMIC]) {
    for (const m of text.matchAll(re)) {
      const target = resolveImport(file, m[1]);
      if (target) imports.add(target);
    }
  }
  const namespaces = new Set([...text.matchAll(HOOK)].map((m) => m[1]));
  const facts = { imports, namespaces };
  cache.set(file, facts);
  return facts;
}

export function namespacesOf(entry) {
  const seen = new Set();
  const found = new Set();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const { imports, namespaces } = fileFacts(file);
    for (const ns of namespaces) found.add(ns);
    for (const next of imports) if (!seen.has(next)) stack.push(next);
  }
  return [...found].sort();
}

function routeFiles(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") routeFiles(full, acc);
    } else if (ROUTE_FILES.has(entry.name)) acc.push(full);
  }
  return acc;
}

export function keyOf(file) {
  return relative(APP, file)
    .replaceAll("\\", "/")
    .replace(/\.tsx$/, "");
}

export function fileOf(key) {
  return join(APP, `${key}.tsx`);
}

export function scanRouteFiles() {
  return Object.fromEntries(
    routeFiles(APP)
      .sort()
      .map((file) => [keyOf(file), namespacesOf(file)]),
  );
}

export function holderOf(key) {
  const parts = key.split("/");
  const name = parts.at(-1);
  if (name === "page" || name === "layout") return key;
  return [...parts.slice(0, -1), "layout"].join("/");
}

export function ancestorsOf(key) {
  const parts = key.split("/").slice(0, -1);
  const own = key.split("/").at(-1);
  const out = ["layout"];
  for (let i = 1; i <= parts.length; i++) {
    const candidate = [...parts.slice(0, i), "layout"].join("/");
    if (candidate !== key) out.push(candidate);
  }
  return own === "layout" && key === "layout" ? [] : out.filter((k) => k !== key);
}

export function computeWords() {
  const scanned = scanRouteFiles();
  const needs = {};
  for (const [key, namespaces] of Object.entries(scanned)) {
    const holder = holderOf(key);
    needs[holder] = [...new Set([...(needs[holder] ?? []), ...namespaces])].sort();
  }
  const words = {};
  const keys = Object.keys(needs).sort((a, b) => a.split("/").length - b.split("/").length);
  for (const key of keys) {
    const above = new Set(ancestorsOf(key).flatMap((a) => words[a] ?? []));
    const own = needs[key].filter((ns) => !above.has(ns));
    if (own.length || key.endsWith("layout")) words[key] = own;
  }
  return words;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const words = computeWords();
  const lines = Object.keys(words)
    .sort()
    .map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(words[key]).replaceAll(",", ", ")},`);
  console.log(`{\n${lines.join("\n")}\n}`);
}
