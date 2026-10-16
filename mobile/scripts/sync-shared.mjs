#!/usr/bin/env node
/**
 * What the phone app shares with the website, brought into mobile/ (never edited by hand here):
 *
 * - the words: frontend/messages/{fr,ar,en}.json -> src/shared/messages/
 * - the design tokens: frontend/src/styles/tokens.css -> src/shared/tokens.ts
 * - the icon table and the pure helpers (no Next.js, no DOM), copied to the same path under
 *   mobile/src so their `@/...` imports resolve to the app's own modules (FILES below).
 *
 * The API types come from the same docs/design/openapi.json (`pnpm gen:api`).
 *
 *   node scripts/sync-shared.mjs          write the copies
 *   node scripts/sync-shared.mjs --check  exit 1 when a copy is stale (used by `pnpm check`)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.resolve(MOBILE, "../frontend");
const CHECK = process.argv.includes("--check");

/**
 * Website file -> the same path under mobile/ (adding one = one line). `replace`: the few
 * checked swaps that adapt a file to the phone (each `from` must still be in the website's
 * file, else the sync fails so the change is looked at).
 */
const FILES = [
  "src/components/ui/icons.ts",
  "src/lib/api/dev.ts",
  "src/lib/api/errors.ts",
  "src/lib/api/frame.ts",
  {
    // the phone has no window focus: the counters are read again when the app comes back to
    // the front (AppState "active"), the website's window focus
    file: "src/lib/api/hooks.ts",
    replace: [
      [
        'import { useCallback, useEffect, useSyncExternalStore } from "react";',
        'import { useCallback, useEffect, useSyncExternalStore } from "react";\n' +
          'import { AppState } from "react-native";',
      ],
      [
        "    // A runtime without window events (React Native's `window` is the bare global object) skips\n" +
          "    // the listener instead of throwing.\n" +
          '    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;\n' +
          '    window.addEventListener("focus", onFocus);\n' +
          '    return () => window.removeEventListener("focus", onFocus);\n',
        "    // The phone: the app back in front (AppState \"active\") stands for the window's focus.\n" +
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
    // the website's words for lookup codes; use-intl has the same hooks as next-intl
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
    // the same sign-in calls; the phone says which platform it is (Paramètres > Sessions)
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

/**
 * A feature's own shared files: `mobile/src/features/<f>/shared.json` lists pure files of
 * `frontend/src/features/<f>/` (logic, data arrays, types), copied into
 * `mobile/src/features/<f>/web/` with the same relative paths (their relative imports still work).
 */
const FEATURES = path.join(MOBILE, "src/features");
for (const feature of fs.existsSync(FEATURES) ? fs.readdirSync(FEATURES) : []) {
  const manifest = path.join(FEATURES, feature, "shared.json");
  if (!fs.existsSync(manifest)) continue;
  for (const rel of JSON.parse(fs.readFileSync(manifest, "utf8"))) {
    FILES.push({ file: `src/features/${feature}/${rel}`, to: `src/features/${feature}/web/${rel}` });
  }
}

const header = (from) =>
  `// SYNCED FROM frontend/${from} by mobile/scripts/sync-shared.mjs.\n` +
  `// Do not edit here: change the website's file, then run \`pnpm sync\`.\n`;

const outputs = new Map(); // mobile path -> content

for (const entry of FILES) {
  const { file, replace = [], to = file } = typeof entry === "string" ? { file: entry } : entry;
  let source = fs.readFileSync(path.join(WEB, file), "utf8").replace(/\r\n/g, "\n");
  for (const [from, to] of replace) {
    if (!source.includes(from)) {
      console.error(`frontend/${file} no longer contains: ${from}\nUpdate FILES in scripts/sync-shared.mjs.`);
      process.exit(1);
    }
    source = source.split(from).join(to);
  }
  outputs.set(to, header(file) + source);
}
for (const locale of LOCALES) {
  const source = fs.readFileSync(path.join(WEB, "messages", `${locale}.json`), "utf8");
  outputs.set(`src/shared/messages/${locale}.json`, source.replace(/\r\n/g, "\n"));
}
outputs.set("src/shared/tokens.ts", tokensModule());

let stale = [];
for (const [rel, content] of outputs) {
  const target = path.join(MOBILE, rel);
  const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : null;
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

/* ---------------------------------------------------------------- tokens */

/**
 * tokens.css has three blocks: the dark theme (`:root, [data-theme="dark"]`), the light theme
 * (`[data-theme="light"]`) and the theme-free values (`:root`: radii, motion, shared shadows).
 * Each `--name: value;` becomes `name` in camelCase (`--line-hi` -> `lineHi`); a value that
 * points to another token (`var(--x)`) is resolved in its own theme.
 */
function tokensModule() {
  const css = fs.readFileSync(path.join(WEB, "src/styles/tokens.css"), "utf8").replace(/\r\n/g, "\n");
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim(),
    vars: Object.fromEntries(
      [...m[2].replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((v) => [
        v[1],
        v[2].trim().replace(/\s+/g, " "),
      ]),
    ),
  }));
  const pick = (test) => blocks.filter((b) => test(b.selector)).reduce((a, b) => ({ ...a, ...b.vars }), {});
  const dark = pick((s) => s.includes('[data-theme="dark"]'));
  const light = pick((s) => s.includes('[data-theme="light"]'));
  const shared = pick((s) => s === ":root");

  const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  const resolve = (value, scope) =>
    value.replace(/var\(--([\w-]+)\)/g, (whole, name) => (name in scope ? resolve(scope[name], scope) : whole));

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
      if (name.startsWith("shadow")) shadows[camel(name.replace(/^shadow-?/, ""))] = resolve(value, scope);
    }
    return { colors, shadows };
  };

  const radii = {};
  const durations = {};
  const easings = {};
  for (const [name, value] of Object.entries(shared)) {
    if (name.startsWith("r-")) radii[camel(name.slice(2))] = parseFloat(value);
    else if (name.startsWith("dur")) durations[camel(name.replace(/^dur-?/, "")) || "base"] = parseFloat(value);
    else if (name.startsWith("ease-")) {
      const m = value.match(/cubic-bezier\(([^)]+)\)/);
      if (m) easings[camel(name.slice(5))] = m[1].split(",").map((n) => parseFloat(n));
    }
  }

  const json = (o) => JSON.stringify(o, null, 2);
  return (
    header("src/styles/tokens.css") +
    `/* Colours and shadows per theme (dark is the default), radii in px, motion in ms. */\n\n` +
    `export const dark = ${json(theme(dark))} as const;\n\n` +
    `export const light = ${json(theme(light))} as const;\n\n` +
    `export const radii = ${json(radii)} as const;\n\n` +
    `export const durations = ${json(durations)} as const;\n\n` +
    `/** cubic-bezier control points (x1, y1, x2, y2). */\n` +
    `export const easings = ${json(easings)} as const;\n\n` +
    `export type ThemeColors = { [K in keyof typeof dark.colors]: string };\n` +
    `export type ThemeShadows = { [K in keyof typeof dark.shadows]: string };\n`
  );
}

/** Colours declared once for both themes (the tier hues, the flag red...). */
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
