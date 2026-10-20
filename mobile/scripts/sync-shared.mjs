#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.resolve(MOBILE, "../frontend");
const CHECK = process.argv.includes("--check");

const FILES = [
  "src/components/ui/icons.ts",
  "src/lib/api/client-errors.ts",
  "src/lib/api/dev.ts",
  "src/lib/api/errors.ts",
  "src/lib/api/frame.ts",
  {
    file: "src/lib/api/hooks.ts",
    replace: [
      [
        'import { useCallback, useEffect, useSyncExternalStore } from "react";',
        'import { useCallback, useEffect, useSyncExternalStore } from "react";\n' +
          'import { AppState } from "react-native";',
      ],
      [
        '    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;\n' +
          '    window.addEventListener("focus", onFocus);\n' +
          '    return () => window.removeEventListener("focus", onFocus);\n',
        '    const subscription = AppState.addEventListener("change", (next) => {\n' +
          '      if (next === "active") onFocus();\n' +
          "    });\n" +
          "    return () => subscription.remove();\n",
      ],
    ],
  },
  "src/lib/api/lookup.ts",
  "src/lib/api/reference.ts",
  "src/lib/api/resource.ts",
  "src/lib/api/uploads.ts",
  "src/lib/auth/session.ts",
  "src/lib/auth/store.ts",
  "src/lib/demo.ts",
  "src/lib/governorates.ts",
  {
    file: "src/lib/lookups.ts",
    replace: [['from "next-intl";', 'from "@/lib/i18n";']],
  },
  "src/lib/scan/detect.ts",
  "src/lib/scan/index.ts",
  "src/lib/ids.ts",
  "src/lib/masked-text.ts",
  "src/lib/money.ts",
  "src/lib/routes.ts",
  "src/lib/tiers.ts",
  "src/lib/thresholds.ts",
  {
    file: "src/lib/api/auth.ts",
    replace: [
      [
        'import { getDeviceKey } from "@/lib/auth/device";',
        'import { APP_PLATFORM, getDeviceKey } from "@/lib/auth/device";',
      ],
      ['platform: "web"', "platform: APP_PLATFORM"],
    ],
  },
];
const LOCALES = ["fr", "ar", "en"];

const FEATURES = path.join(MOBILE, "src/features");
for (const feature of fs.existsSync(FEATURES) ? fs.readdirSync(FEATURES) : []) {
  const manifest = path.join(FEATURES, feature, "shared.json");
  if (!fs.existsSync(manifest)) continue;
  for (const rel of JSON.parse(fs.readFileSync(manifest, "utf8"))) {
    FILES.push({
      file: `src/features/${feature}/${rel}`,
      to: `src/features/${feature}/web/${rel}`,
    });
  }
}

const header = () => "";

const outputs = new Map();

for (const entry of FILES) {
  const { file, replace = [], to = file } = typeof entry === "string" ? { file: entry } : entry;
  let source = fs.readFileSync(path.join(WEB, file), "utf8").replace(/\r\n/g, "\n");
  for (const [from, to] of replace) {
    if (!source.includes(from)) {
      console.error(
        `frontend/${file} no longer contains: ${from}\nUpdate FILES in scripts/sync-shared.mjs.`,
      );
      process.exit(1);
    }
    source = source.split(from).join(to);
  }
  outputs.set(to, header(file) + source);
}
const HOOK = /useTranslations\(\s*["'`]([A-Za-z0-9_]+)/g;
const SKIP_DIRS = new Set(["node_modules", "__tests__", "shared"]);

function appSources(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) appSources(full, acc);
    } else if (/\.(tsx?|m?js)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

function usedNamespaces() {
  const texts = [
    ...appSources(path.join(MOBILE, "src")).map((f) => fs.readFileSync(f, "utf8")),
    ...outputs.values(),
  ];
  const used = new Set();
  for (const text of texts) for (const m of text.matchAll(HOOK)) used.add(m[1]);
  used.delete("app");
  return used;
}

const used = usedNamespaces();
for (const locale of LOCALES) {
  const all = JSON.parse(fs.readFileSync(path.join(WEB, "messages", `${locale}.json`), "utf8"));
  const kept = Object.fromEntries(Object.entries(all).filter(([ns]) => used.has(ns)));
  outputs.set(`src/shared/messages/${locale}.json`, JSON.stringify(kept, null, 2) + "\n");
}
outputs.set("src/shared/tokens.ts", tokensModule());

let stale = [];
for (const [rel, content] of outputs) {
  const target = path.join(MOBILE, rel);
  const current = fs.existsSync(target)
    ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n")
    : null;
  if (current === content) continue;
  if (CHECK) {
    stale.push(rel);
    continue;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  console.log(`synced ${rel}`);
}
if (CHECK && stale.length) {
  console.error(`Stale copies of the website (run \`pnpm sync\`):\n  ${stale.join("\n  ")}`);
  process.exit(1);
}
if (!CHECK) console.log("shared files up to date");

function tokensModule() {
  const css = fs
    .readFileSync(path.join(WEB, "src/styles/tokens.css"), "utf8")
    .replace(/\r\n/g, "\n");
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim(),
    vars: Object.fromEntries(
      [...m[2].replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((v) => [
        v[1],
        v[2].trim().replace(/\s+/g, " "),
      ]),
    ),
  }));
  const pick = (test) =>
    blocks.filter((b) => test(b.selector)).reduce((a, b) => ({ ...a, ...b.vars }), {});
  const dark = pick((s) => s.includes('[data-theme="dark"]'));
  const light = pick((s) => s.includes('[data-theme="light"]'));
  const shared = pick((s) => s === ":root");

  const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  const resolve = (value, scope) =>
    value.replace(/var\(--([\w-]+)\)/g, (whole, name) =>
      name in scope ? resolve(scope[name], scope) : whole,
    );

  const theme = (vars) => {
    const scope = { ...shared, ...vars };
    const colors = {};
    const shadows = {};
    for (const [name, value] of Object.entries({ ...vars, ...pickSharedColors(shared) })) {
      if (name === "color-scheme") continue;
      const v = resolve(value, scope);
      if (name.startsWith("shadow")) shadows[camel(name.replace(/^shadow-?/, "")) || "base"] = v;
      else colors[camel(name)] = v;
    }
    for (const [name, value] of Object.entries(shared)) {
      if (name.startsWith("shadow"))
        shadows[camel(name.replace(/^shadow-?/, ""))] = resolve(value, scope);
    }
    return { colors, shadows };
  };

  const radii = {};
  const durations = {};
  const easings = {};
  for (const [name, value] of Object.entries(shared)) {
    if (name.startsWith("r-")) radii[camel(name.slice(2))] = parseFloat(value);
    else if (name.startsWith("dur"))
      durations[camel(name.replace(/^dur-?/, "")) || "base"] = parseFloat(value);
    else if (name.startsWith("ease-")) {
      const m = value.match(/cubic-bezier\(([^)]+)\)/);
      if (m) easings[camel(name.slice(5))] = m[1].split(",").map((n) => parseFloat(n));
    }
  }

  const json = (o) => JSON.stringify(o, null, 2);
  return (
    header("src/styles/tokens.css") +
    `export const dark = ${json(theme(dark))} as const;\n\n` +
    `export const light = ${json(theme(light))} as const;\n\n` +
    `export const radii = ${json(radii)} as const;\n\n` +
    `export const durations = ${json(durations)} as const;\n\n` +
    `export const easings = ${json(easings)} as const;\n\n` +
    `export type ThemeColors = { [K in keyof typeof dark.colors]: string };\n` +
    `export type ThemeShadows = { [K in keyof typeof dark.shadows]: string };\n`
  );
}

function pickSharedColors(shared) {
  return Object.fromEntries(
    Object.entries(shared).filter(
      ([name, value]) =>
        !name.startsWith("r-") &&
        !name.startsWith("dur") &&
        !name.startsWith("ease-") &&
        !name.startsWith("shadow") &&
        /^(#|rgba?\(|hsla?\(|var\(--)/.test(value.trim()),
    ),
  );
}
