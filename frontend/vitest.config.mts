// The single Vitest config of the web app (ESM: `.mts`, since package.json has no "type": "module").
//
// - jsdom + React plugin: components render like in the browser (automatic JSX runtime).
// - `@` alias mirrors tsconfig.json paths.
// - setupFiles: jest-dom matchers, Testing Library cleanup and the jsdom stubs (src/test/setup.ts).
// - next-intl ships ESM that imports "next/navigation" without an extension: Node cannot load it
//   directly, so Vite must transform it (needed by every test rendering Link / usePathname).
// - `src/**/*.{test,spec}.{ts,tsx}` and the message-catalog tests in `messages/__tests__` run
//   here; Playwright owns `e2e/**` (pnpm e2e).
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    server: { deps: { inline: ["next-intl"] } },
    setupFiles: ["src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "messages/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**", "e2e/**"],
    // CSS modules resolve to `{}`: tests assert on roles, data-* attributes and CSS variables,
    // never on class names.
    css: false,
    clearMocks: true,
  },
});
