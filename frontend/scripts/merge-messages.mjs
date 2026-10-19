import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const locales = ["fr", "ar", "en"];
const featuresDir = join(root, "src", "features");

const parts = [];
for (const feature of readdirSync(featuresDir)) {
  const dir = join(featuresDir, feature, "messages");
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()) {
    parts.push(JSON.parse(readFileSync(join(dir, file), "utf8")));
  }
}

function merge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== "object") target[key] = {};
      merge(target[key], value);
    } else {
      target[key] = value;
    }
  }
}

const GLOBAL_ERROR_KEYS = [
  "errors.generic.title",
  "errors.generic.text",
  "common.actions.retry",
  "common.actions.backHome",
];

function pickKeys(messages, keys) {
  const out = {};
  for (const key of keys) {
    const path = key.split(".");
    let value = messages;
    for (const part of path) value = value?.[part];
    if (typeof value !== "string") throw new Error(`global-error words: ${key} is missing`);
    let target = out;
    for (const part of path.slice(0, -1)) target = target[part] ??= {};
    target[path.at(-1)] = value;
  }
  return out;
}

const globalError = {};
for (const locale of locales) {
  const path = join(root, "messages", `${locale}.json`);
  const messages = JSON.parse(readFileSync(path, "utf8"));
  for (const part of parts) if (part[locale]) merge(messages, part[locale]);
  writeFileSync(path, JSON.stringify(messages, null, 2) + "\n", "utf8");
  globalError[locale] = pickKeys(messages, GLOBAL_ERROR_KEYS);
}
writeFileSync(
  join(root, "messages", "global-error.json"),
  JSON.stringify(globalError, null, 2) + "\n",
  "utf8",
);
console.log(`merged ${parts.length} part files into ${locales.length} locales`);
