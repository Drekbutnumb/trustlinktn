/**
 * `EASE_OUT` (src/components/motion/easing.ts) must equal `--ease-out` of src/styles/tokens.css:
 * CSS transitions read the token, `motion` transitions read the tuple, and both must move alike.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { EASE_OUT } from "../easing";
import { EASE_OUT as EASE_OUT_FROM_INDEX } from "../index";

const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

function cubicBezierOf(token: string): number[] {
  const match = new RegExp(`${token}\\s*:\\s*cubic-bezier\\(([^)]+)\\)`).exec(tokensCss);
  if (!match) throw new Error(`No cubic-bezier ${token} in tokens.css`);
  return match[1]!.split(",").map((part) => Number(part.trim()));
}

describe("EASE_OUT", () => {
  it("mirrors --ease-out of tokens.css", () => {
    expect(EASE_OUT).toEqual(cubicBezierOf("--ease-out"));
  });

  it("is exported by @/components/motion", () => {
    expect(EASE_OUT_FROM_INDEX).toBe(EASE_OUT);
  });
});
