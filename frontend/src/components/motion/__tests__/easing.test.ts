/**
 * The constants of src/components/motion/easing.ts must equal their tokens in
 * src/styles/tokens.css: CSS transitions read the tokens, `motion` transitions read the numbers,
 * and both must move alike.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { DUR_WIN, DUR_WIN_OUT, EASE_EMPH, EASE_EXIT, EASE_OUT } from "../easing";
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

function secondsOf(token: string): number {
  const match = new RegExp(`${token}\\s*:\\s*(\\d+)ms`).exec(tokensCss);
  if (!match) throw new Error(`No ${token} in ms in tokens.css`);
  return Number(match[1]) / 1000;
}

describe("motion constants", () => {
  it("mirror the easing tokens of tokens.css", () => {
    expect(EASE_OUT).toEqual(cubicBezierOf("--ease-out"));
    expect(EASE_EMPH).toEqual(cubicBezierOf("--ease-emph"));
    expect(EASE_EXIT).toEqual(cubicBezierOf("--ease-exit"));
  });

  it("mirror the window durations of tokens.css", () => {
    expect(DUR_WIN).toBe(secondsOf("--dur-win"));
    expect(DUR_WIN_OUT).toBe(secondsOf("--dur-win-out"));
  });

  it("are exported by @/components/motion", () => {
    expect(EASE_OUT_FROM_INDEX).toBe(EASE_OUT);
  });
});
