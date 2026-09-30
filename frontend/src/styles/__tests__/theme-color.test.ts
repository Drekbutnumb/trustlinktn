/**
 * The <meta name="theme-color"> mirror (src/styles/theme-color.ts) must equal `--bg` of
 * src/styles/tokens.css for both themes: a token change without the mirror would leave the
 * phone's browser chrome in the old colour.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { THEME_COLOR } from "../theme-color";

const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** `--bg` declared in the first block whose selector list contains `selectorPart`. */
function backgroundOf(selectorPart: string): string {
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(tokensCss)) !== null) {
    if (!m[1].includes(selectorPart)) continue;
    const bg = /--bg\s*:\s*([^;]+);/.exec(m[2]);
    if (bg) return bg[1].trim().toLowerCase();
  }
  throw new Error(`No --bg in the ${selectorPart} block of tokens.css`);
}

describe("THEME_COLOR", () => {
  it("mirrors --bg of the dark theme", () => {
    expect(THEME_COLOR.dark.toLowerCase()).toBe(backgroundOf('[data-theme="dark"]'));
  });

  it("mirrors --bg of the light theme", () => {
    expect(THEME_COLOR.light.toLowerCase()).toBe(backgroundOf('[data-theme="light"]'));
  });

  it("holds opaque 6-digit hex values (what a <meta> accepts)", () => {
    for (const value of Object.values(THEME_COLOR)) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
