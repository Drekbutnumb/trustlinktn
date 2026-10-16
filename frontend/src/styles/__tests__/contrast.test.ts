/**
 * WCAG 2.1 contrast check of the design tokens, both themes.
 *
 * Reads src/styles/tokens.css (the real file, no copied values), composites
 * translucent surfaces over --bg and asserts:
 *   - text, muted, faint, red-text on bg / panel / panel2 / input / console
 *     >= 4.5:1 (normal text, AA)
 *   - the status colours on their own surfaces >= 4.5:1
 *   - white on the flag red (CTA buttons) and on the WhatsApp share button
 *     surface >= 4.5:1
 *   - the tier chips (`TIER_LOOK` in src/lib/tiers.ts): the chip's text colour
 *     on its `--tier-*` fill >= 4.5:1, "Aucun signalement" included
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { TIER_LOOK } from "@/lib/tiers";

type Rgb = { r: number; g: number; b: number; a: number };
type Vars = Record<string, string>;

const AA_NORMAL = 4.5;

// Vitest runs from the frontend root (vitest.config.ts).
const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** Collect `--name: value;` of every block whose selector list matches. */
function readBlock(matches: (selector: string) => boolean): Vars {
  const vars: Vars = {};
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(tokensCss)) !== null) {
    const selector = m[1].trim();
    if (!matches(selector)) continue;
    const declRe = /(--[\w-]+)\s*:\s*([^;]+);/g;
    let d: RegExpExecArray | null;
    while ((d = declRe.exec(m[2])) !== null) {
      vars[d[1]] = d[2].replace(/\s+/g, " ").trim();
    }
  }
  return vars;
}

const shared = readBlock((s) => s === ":root");
const dark = { ...shared, ...readBlock((s) => s.includes('[data-theme="dark"]')) };
const light = { ...shared, ...readBlock((s) => s.includes('[data-theme="light"]')) };

function parseColor(raw: string | undefined, vars: Vars, depth = 0): Rgb {
  if (raw === undefined) throw new Error("Missing token");
  const value = raw.trim();
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref) {
    if (depth > 5) throw new Error(`var() loop at ${value}`);
    const target = vars[ref[1]];
    if (target === undefined) throw new Error(`Unknown token ${ref[1]}`);
    return parseColor(target, vars, depth + 1);
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(value);
  if (rgba) {
    return {
      r: Number(rgba[1]),
      g: Number(rgba[2]),
      b: Number(rgba[3]),
      a: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  throw new Error(`Unsupported colour: ${raw}`);
}

/** Flatten a translucent colour over an opaque backdrop. */
function over(top: Rgb, backdrop: Rgb): Rgb {
  const a = top.a;
  return {
    r: top.r * a + backdrop.r * (1 - a),
    g: top.g * a + backdrop.g * (1 - a),
    b: top.b * a + backdrop.b * (1 - a),
    a: 1,
  };
}

function luminance({ r, g, b }: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(fg: Rgb, bg: Rgb): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/** Opaque colour of a surface token as painted on the page. */
function surface(name: string, vars: Vars): Rgb {
  const page = parseColor(vars["--bg"], vars);
  return over(parseColor(vars[name], vars), page);
}

/** Text colour flattened over a surface (text tokens are opaque anyway). */
function ink(name: string, vars: Vars, on: Rgb): Rgb {
  return over(parseColor(vars[name], vars), on);
}

const TEXT = ["--text", "--muted", "--faint", "--red-text"];
const SURFACES = ["--bg", "--panel", "--panel2", "--input", "--console", "--paper", "--strip", "--frame"];

describe.each([
  ["dark", dark],
  ["light", light],
] as const)("%s theme", (_name, vars) => {
  it("parses every token used by the check", () => {
    for (const token of [...TEXT, ...SURFACES]) {
      expect(vars[token], token).toBeDefined();
    }
  });

  describe.each(SURFACES)("on %s", (surfaceName) => {
    const bg = surface(surfaceName, vars);

    it.each(TEXT)("%s >= 4.5:1", (textName) => {
      const ratio = contrast(ink(textName, vars, bg), bg);
      expect(ratio, `${textName} on ${surfaceName}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    });
  });

  it("status colours read on their own surfaces", () => {
    // [text, chip background, surface the chip sits on]; translucent chips
    // are flattened over that surface (itself flattened over --bg).
    const pairs: Array<[string, string, string]> = [
      ["--green", "--panel2", "--bg"],
      ["--green", "--input", "--bg"],
      ["--green", "--green-bg", "--bg"],
      ["--green", "--green-bg", "--input"],
      ["--green", "--green-bg", "--panel2"],
      ["--warn-text", "--warn-bg", "--input"],
      ["--warn-text", "--warn-bg", "--panel2"],
      ["--red-text", "--red-bg", "--bg"],
      ["--red-text", "--acc-bg", "--input"],
      ["--su-text", "--su-hl", "--bg"],
      ["--muted", "--su-hl", "--bg"],
      ["--text", "--red-bg", "--console"],
    ];
    for (const [fg, chip, on] of pairs) {
      const bg = over(parseColor(vars[chip], vars), surface(on, vars));
      const ratio = contrast(ink(fg, vars, bg), bg);
      expect(ratio, `${fg} on ${chip} over ${on}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    }
  });

  it("green text on a 16% WhatsApp tint (bg-whatsapp/16) >= 4.5:1", () => {
    const whatsapp = { ...parseColor(vars["--whatsapp"], vars), a: 0.16 };
    // the "confirmé WhatsApp" chip sits on --input in the drawing
    for (const on of ["--input"]) {
      const bg = over(whatsapp, surface(on, vars));
      const ratio = contrast(ink("--green", vars, bg), bg);
      expect(
        ratio,
        `--green on whatsapp/16 over ${on}: ${ratio.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("a store tint as text (`--tint-*-ink`) reads on the page's surfaces", () => {
    // the hashtags and the facts record's label of the store page, the profile's labels
    for (const code of ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"]) {
      for (const on of ["--bg", "--panel", "--panel2"]) {
        const bg = surface(on, vars);
        const ratio = contrast(ink(`--tint-${code}-ink`, vars, bg), bg);
        expect(ratio, `--tint-${code}-ink on ${on}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
          AA_NORMAL,
        );
      }
    }
  });

  it("white on the flag red (CTA) >= 4.5:1", () => {
    const red = parseColor(vars["--red"], vars);
    const ratio = contrast(parseColor(vars["--on-red"], vars), red);
    expect(ratio, `on-red on red: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("tier chips: the chip text on its tier colour >= 4.5:1", () => {
    // The level chips of the scan console and the "Aucun signalement pour l'instant" chip
    // are 12-13px bold: normal text. Black on the light hues, white on the flag red; the
    // drawing's white on --faint for "no reports" was 3.15:1 in dark mode (decisions.md).
    const inks: Record<"black" | "white", Rgb> = {
      black: { r: 0, g: 0, b: 0, a: 1 },
      white: { r: 255, g: 255, b: 255, a: 1 },
    };
    for (const [code, look] of Object.entries(TIER_LOOK)) {
      const fill = parseColor(vars[look.color], vars);
      expect(fill.a, `${look.color} is opaque`).toBe(1);
      const ratio = contrast(inks[look.ink], fill);
      expect(
        ratio,
        `${code}: ${look.ink} on ${look.color}: ${ratio.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
    }
    // The pair this rule was written for: black on the grey of "no reports" (white fails).
    const none = parseColor(vars["--tier-none"], vars);
    expect(contrast(inks.black, none)).toBeGreaterThanOrEqual(AA_NORMAL);
    expect(contrast(inks.white, none)).toBeLessThan(AA_NORMAL);
  });

  it("white on the WhatsApp share button (--whatsapp-surface) >= 4.5:1", () => {
    // `Partager` is 14px bold: normal text, so the filled button needs the
    // darker surface token (plain --whatsapp #1fa855 gives 3.09:1).
    const surfaceColor = parseColor(vars["--whatsapp-surface"], vars);
    const ratio = contrast(parseColor(vars["--on-red"], vars), surfaceColor);
    expect(ratio, `on-red on whatsapp-surface: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
      AA_NORMAL,
    );
  });
});

describe("contrast()", () => {
  it("matches the WCAG reference values", () => {
    const black = { r: 0, g: 0, b: 0, a: 1 };
    const white = { r: 255, g: 255, b: 255, a: 1 };
    expect(contrast(black, white)).toBeCloseTo(21, 5);
    expect(contrast(white, white)).toBeCloseTo(1, 5);
    // #767676 on white is the classic 4.54:1 boundary
    expect(contrast({ r: 118, g: 118, b: 118, a: 1 }, white)).toBeCloseTo(4.54, 2);
  });
});
