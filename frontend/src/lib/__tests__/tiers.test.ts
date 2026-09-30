import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { TIERS } from "@/lib/api";
import { TIER_LOOK, tierLook } from "@/lib/tiers";

import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";

// Vitest runs from the frontend root (vitest.config.mts).
const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8");
const globalsCss = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

describe("shared tier look", () => {
  it("has exactly one row per tier the API can return", () => {
    expect(Object.keys(TIER_LOOK).sort()).toEqual([...TIERS].sort());
    for (const code of TIERS) expect(tierLook(code)).toBe(TIER_LOOK[code]);
  });

  it("uses colour tokens that exist, and chip classes that match the token and the ink", () => {
    for (const code of TIERS) {
      const look = TIER_LOOK[code];
      const name = look.color.slice(2); // "--tier-none" -> "tier-none"
      expect(tokensCss, look.color).toContain(`${look.color}:`);
      // The token is exposed to Tailwind (`bg-tier-none`) in globals.css.
      expect(globalsCss, look.color).toContain(`--color-${name}: var(${look.color})`);
      expect(look.chipClassName, code).toBe(`bg-${name} text-${look.ink}`);
    }
  });

  it("keeps white text for the flag red only; every other fill takes black", () => {
    for (const code of TIERS) {
      expect(TIER_LOOK[code].ink, code).toBe(code === "corroborated" ? "white" : "black");
    }
    // Both review stages sit on the same dot of the level map.
    expect(TIER_LOOK.under_final_review).toEqual(TIER_LOOK.under_review);
  });

  it("has a short name for every tier in the three catalogs (`tiers.<code>.label`)", () => {
    for (const [locale, catalog] of Object.entries({ fr, ar, en })) {
      const names = catalog.tiers as Record<string, { label?: string } | undefined>;
      expect(Object.keys(names).sort(), locale).toEqual([...TIERS].sort());
      for (const code of TIERS) {
        expect(Object.keys(names[code] ?? {}), `${locale} ${code}`).toEqual(["label"]);
        expect(names[code]?.label?.trim(), `${locale} ${code}`).toBeTruthy();
      }
    }
  });
});
