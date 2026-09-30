// ESLint for the TrustLinkTN web app.
//
// Base: eslint-config-next (core-web-vitals + typescript). On top of it, the rules that keep the
// architecture in docs/frontend-architecture.md true:
//   1. features are black boxes: only `@/features/<name>` (their index.ts) may be imported;
//   2. shared layers (src/components, src/lib, src/i18n) never depend on a feature;
//   3. colours come from src/styles/tokens.css, never from a literal in a component
//      (except src/components/brand and src/styles); a Tailwind default that globals.css wiped
//      (rounded-2xl, shadow-xl, bg-red-500) or a literal that has a token (rounded-[10px]) fails;
//   4. navigation, the API client and Lenis have one entry point each;
//   5. imports are grouped and sorted (auto-fixable: `pnpm lint --fix`).
//
// Run: `pnpm lint` (`eslint .`), `pnpm lint --fix` to apply the auto-fixes.

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// --- 3. Raw colours -----------------------------------------------------------------------------
// Matches "#RGB", "#RGBA", "#RRGGBB", "#RRGGBBAA" and "rgb(/rgba(/hsl(/hsla(/oklch(/oklab(" inside a
// string or template literal (className="bg-[#E70013]", style={{ color: "#fff" }}, `rgba(0,0,0,.4)`).
const HEX_COLOUR = String.raw`#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b`;
const FN_COLOUR = String.raw`\b(?:rgba?|hsla?|oklch|oklab)\(`;
const COLOUR_MESSAGE =
  "Colours come from src/styles/tokens.css: use a Tailwind token utility (bg-panel, text-muted, " +
  "border-line, text-red-text...) or var(--token). Raw colours are allowed only in " +
  "src/components/brand/** and src/styles/**.";

const noRawColours = [
  { selector: `Literal[value=/${HEX_COLOUR}/]`, message: COLOUR_MESSAGE },
  { selector: `TemplateElement[value.raw=/${HEX_COLOUR}/]`, message: COLOUR_MESSAGE },
  { selector: `Literal[value=/${FN_COLOUR}/]`, message: COLOUR_MESSAGE },
  { selector: `TemplateElement[value.raw=/${FN_COLOUR}/]`, message: COLOUR_MESSAGE },
];

// --- 3b. Tailwind classes that produce no CSS, and literals that have a token ---------------------
// globals.css wipes Tailwind's default colours, shadows, radii and fonts, so `rounded-2xl`,
// `shadow-xl`, `bg-red-500` or `font-serif` compile to nothing (the element silently loses its
// corners / shadow / colour). And a value that exists as a token is written with its utility:
// `rounded-md`, not `rounded-[10px]`. (esquery regexes cannot contain a slash.)
const CLASS_START = String.raw`(?<![\w-])`;
const SIDE = String.raw`(?:-[a-z]{1,2})?`;
const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|" +
  "indigo|violet|purple|fuchsia|pink|rose";
const WIPED_CLASS = [
  String.raw`rounded${SIDE}-(?:2xl|3xl|4xl)`,
  String.raw`shadow-(?:2xs|xs|sm|xl|2xl)`,
  String.raw`font-serif`,
  String.raw`(?:bg|text|border|outline|ring|fill|stroke|decoration|divide|from|via|to|shadow|accent|caret|placeholder)-(?:${PALETTE})-(?:50|[1-9]00|950)`,
].join("|");
const WIPED_PATTERN = String.raw`${CLASS_START}(?:${WIPED_CLASS})\b`;
const WIPED_MESSAGE =
  "This Tailwind default does not exist here (globals.css wipes the default colours, shadows, " +
  "radii and fonts): the class produces no CSS. Use a token utility: rounded-bar|tag|xs|sm|pill|" +
  "md|tile|strip|lg|xl, shadow-md|lg|hover|..., bg-panel, text-muted, font-display|sans|mono.";

// radius tokens (px): bar 3, tag 5, xs 6, sm 8, pill 9, md 10, tile 12, strip 14, lg 16, xl 18
const TOKEN_LITERAL = [
  String.raw`${CLASS_START}rounded${SIDE}-\[(?:3|5|6|8|9|10|12|14|16|18)px\]`,
  String.raw`\[box-shadow:var\(--shadow-[a-z-]+\)\]`,
  String.raw`${CLASS_START}ease-\[cubic-bezier\(0?\.2,0?\.8,0?\.2,1\)\]`,
  String.raw`${CLASS_START}duration-\[(?:120|250|500)ms\]`,
].join("|");
const TOKEN_LITERAL_MESSAGE =
  "A token exists for this value: use its utility (rounded-[10px] -> rounded-md, rounded-[12px] -> " +
  "rounded-tile, [box-shadow:var(--shadow-lg)] -> shadow-lg, the (.2,.8,.2,1) curve -> ease-out, " +
  "120 / 250 / 500 ms -> duration-fast / duration-normal / duration-slow). See the list at the " +
  "top of src/app/globals.css.";

const noDeadOrLiteralClasses = [
  { selector: `Literal[value=/${WIPED_PATTERN}/]`, message: WIPED_MESSAGE },
  { selector: `TemplateElement[value.raw=/${WIPED_PATTERN}/]`, message: WIPED_MESSAGE },
  { selector: `Literal[value=/${TOKEN_LITERAL}/]`, message: TOKEN_LITERAL_MESSAGE },
  { selector: `TemplateElement[value.raw=/${TOKEN_LITERAL}/]`, message: TOKEN_LITERAL_MESSAGE },
];

// --- 1. Feature boundaries ----------------------------------------------------------------------
const featureBoundaries = [
  {
    // "../../features/x/..." or "./features/x" from anywhere.
    regex: String.raw`^\.{1,2}/(?:.*/)?features/`,
    message:
      "Never reach into src/features with a relative path. Import the feature's public entry: " +
      "@/features/<name>.",
  },
  {
    // "@/features/x/components/Foo" (anything deeper than the feature folder, except its index).
    regex: String.raw`^@/features/[^/]+/(?!index$).+`,
    message:
      "Import only a feature's public entry (@/features/<name>, its index.ts), never its internals.",
  },
];

// --- 4. One entry point each --------------------------------------------------------------------
const navigationPaths = [
  {
    name: "next/link",
    message: "Use Link from @/i18n/navigation (locale-aware, keeps /ar and /en).",
  },
  {
    name: "next/navigation",
    importNames: ["useRouter", "usePathname", "redirect", "permanentRedirect", "getPathname"],
    message:
      "Use useRouter / usePathname / redirect from @/i18n/navigation (locale-aware). " +
      "useSearchParams and useParams from next/navigation stay allowed.",
  },
];
const apiClientPaths = [
  {
    name: "openapi-fetch",
    message:
      "The typed client is created once in src/lib/api/client.ts. Import the helpers from @/lib/api.",
  },
];
const lenisPaths = [
  { name: "lenis", message: "Lenis is wrapped once by SmoothScroll in @/components/motion." },
  { name: "lenis/react", message: "Lenis is wrapped once by SmoothScroll in @/components/motion." },
];

const restrictedImports = (paths, patterns = featureBoundaries) => ["error", { paths, patterns }];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  // Everything the project writes in TypeScript.
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    settings: {
      "import/internal-regex": "^@/",
    },
    rules: {
      // 5. Import order (auto-fixable).
      "import/order": [
        "error",
        {
          groups: ["builtin", "external", "internal", ["parent", "sibling", "index"]],
          pathGroups: [{ pattern: "@/**", group: "internal" }],
          pathGroupsExcludedImportTypes: ["builtin"],
          "newlines-between": "always",
          alphabetize: { order: "asc", caseInsensitive: true },
        },
      ],
      "import/first": "error",
      "import/newline-after-import": "error",
      "import/no-duplicates": "error",
      // `_foo` marks something intentionally unused.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },

  // The app's source: architecture rules.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrictedImports([
        ...navigationPaths,
        ...apiClientPaths,
        ...lenisPaths,
      ]),
      "no-restricted-syntax": ["error", ...noRawColours, ...noDeadOrLiteralClasses],
    },
  },

  // 2. Shared layers never depend on a feature (src/app composes features; features use the layers).
  {
    files: ["src/components/**/*.{ts,tsx}", "src/lib/**/*.{ts,tsx}", "src/i18n/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrictedImports(
        [...navigationPaths, ...apiClientPaths, ...lenisPaths],
        [
          ...featureBoundaries,
          {
            regex: String.raw`^@/features(?:/|$)`,
            message:
              "Shared layers (src/components, src/lib, src/i18n) never import a feature. " +
              "Move the shared piece down, or compose in src/app.",
          },
        ],
      ),
    },
  },

  // The single entry points themselves.
  {
    files: ["src/i18n/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": restrictedImports([...apiClientPaths, ...lenisPaths]) },
  },
  {
    files: ["src/lib/api/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": restrictedImports([...navigationPaths, ...lenisPaths]) },
  },
  {
    files: ["src/components/motion/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrictedImports([...navigationPaths, ...apiClientPaths]),
    },
  },

  // 3. Where raw colours are allowed: the brand marks (flag SVG, WhatsApp green) and the token
  // mirrors. Tests may assert on computed colours.
  {
    files: [
      "src/components/brand/**/*.{ts,tsx}",
      "src/styles/**/*.{ts,tsx}",
      "src/**/__tests__/**/*.{ts,tsx}",
      "src/**/*.test.{ts,tsx}",
    ],
    rules: { "no-restricted-syntax": "off" },
  },

  // Playwright and tooling are not React code: no hook rules there (a fixture's `use` callback is
  // not React's `use`).
  {
    files: ["e2e/**/*.ts", "playwright.config.ts", "vitest.config.*", "next.config.*"],
    rules: {
      "react-hooks/rules-of-hooks": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },

  // Generated and tool output.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated from docs/design/openapi.json (pnpm gen:api): never edited by hand.
    "src/lib/api/schema.d.ts",
    // Test output.
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
