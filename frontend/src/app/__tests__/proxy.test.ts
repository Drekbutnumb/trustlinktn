// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(process.cwd(), "src/proxy.ts"), "utf8");
const literal = /matcher:\s*\[\s*"((?:[^"\\]|\\.)*)"/.exec(source)?.[1];
const matcher = new RegExp(`^${JSON.parse(`"${literal}"`) as string}$`);

describe("the locale proxy's matcher", () => {
  it("is read from src/proxy.ts", () => {
    expect(literal).toBeTruthy();
  });

  it("runs on pages, a dotted nickname or a store link in the query included", () => {
    for (const path of [
      "/",
      "/home",
      "/ar/check",
      "/profile/amira",
      "/profile/chic.shop",
      "/en/profile/rami.b",
      "/stores/chic-store",
      "/check",
    ]) {
      expect(matcher.test(path), path).toBe(true);
    }
  });

  it("lets the API, Next's files and the public files pass by", () => {
    for (const path of [
      "/api/v1/me",
      "/health",
      "/_next/static/chunks/main.js",
      "/favicon.svg",
      "/fonts/space-grotesk-latin.woff2",
      "/fonts/LICENSE.md",
      "/robots.txt",
      "/sitemap.xml",
    ]) {
      expect(matcher.test(path), path).toBe(false);
    }
  });
});
