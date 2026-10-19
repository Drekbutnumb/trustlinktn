// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  // eslint-plugin-react's version detection crashes under ESLint 10
  { settings: { react: { version: "19.2" } } },
  {
    ignores: ["dist/*", ".expo/*", "src/lib/api/schema.d.ts", "src/shared/*"],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/__tests__/**", "src/**/*.test.{ts,tsx}"],
    rules: { "max-lines": ["warn", { max: 600, skipBlankLines: true, skipComments: true }] },
  },
]);
