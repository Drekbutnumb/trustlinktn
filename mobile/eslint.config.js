// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  // eslint-plugin-react's version detection crashes under ESLint 10
  { settings: { react: { version: "19.2" } } },
  {
    ignores: [
      "dist/*",
      ".expo/*",
      "src/lib/api/schema.d.ts",
      // copies of the website (scripts/sync-shared.mjs): linted in frontend/
      "src/shared/*",
    ],
  },
]);
