#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FEATURES = path.join(MOBILE, "src/features");
const LOCALES = ["fr", "ar", "en"];
const CHECK = process.argv.includes("--check");

const merged = Object.fromEntries(LOCALES.map((l) => [l, {}]));
const problems = [];

const keys = (o, p = "") =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`],
  );

for (const feature of fs.readdirSync(FEATURES).sort()) {
  const file = path.join(FEATURES, feature, "messages.json");
  if (!fs.existsSync(file)) continue;
  const part = JSON.parse(fs.readFileSync(file, "utf8"));
  const fr = new Set(keys(part.fr ?? {}));
  for (const l of LOCALES) {
    if (!part[l]) problems.push(`${feature}: no "${l}"`);
    const own = new Set(keys(part[l] ?? {}));
    for (const k of fr) if (!own.has(k)) problems.push(`${feature}: "${l}" misses ${k}`);
    Object.assign(merged[l], part[l] ?? {});
  }
}

let stale = false;
for (const l of LOCALES) {
  const target = path.join(MOBILE, "src/messages", `${l}.json`);
  const content = JSON.stringify(merged[l], null, 2) + "\n";
  const current = fs.existsSync(target)
    ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n")
    : null;
  if (current === content) continue;
  if (CHECK) stale = true;
  else fs.writeFileSync(target, content);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (CHECK && stale) {
  console.error("src/messages/*.json are stale: run `pnpm words`");
  process.exit(1);
}
console.log("words up to date");
