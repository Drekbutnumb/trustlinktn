import { describe, expect, it } from "vitest";

import { TIERS, isTier } from "@/lib/api";
import { TIER_LOOK } from "@/lib/tiers";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { BUYER_EXAMPLES, STORE_EXAMPLES, TIER_TABLE, examplesFor, tierDef } from "../data";

const catalogs = { fr, ar, en } as const;
const ALL_EXAMPLES = [...BUYER_EXAMPLES, ...STORE_EXAMPLES];

describe("tier table", () => {
  it("has a row and its strings for every tier the API can return", () => {
    for (const code of TIERS) {
      expect(tierDef(code).code, code).toBe(code);
      for (const catalog of Object.values(catalogs)) {
        const strings = (
          catalog.console.tiers as Record<string, { label?: string; text?: string } | undefined>
        )[code];
        expect(strings?.label, code).toBeTruthy();
        expect(strings?.text, code).toBeTruthy();
        const shared = (catalog.tiers as Record<string, { label?: string } | undefined>)[code];
        expect(shared?.label, code).toBeTruthy();
      }
    }
    for (const row of TIER_TABLE) expect(isTier(row.code), row.code).toBe(true);
  });

  it("has no fallback row: an unknown code throws instead of showing another tier's chip", () => {
    expect(() => tierDef("whatever" as never)).toThrow(/whatever/);
  });

  it("takes every chip colour from the shared tier look, the console only adds to it", () => {
    for (const row of TIER_TABLE) {
      expect(row.chipClassName.startsWith(TIER_LOOK[row.code].chipClassName), row.code).toBe(true);
    }
    expect(tierDef("no_reports").chipClassName).toBe("bg-tier-none text-black");
    expect(tierDef("corroborated").chipClassName).toBe(
      "bg-tier-corroborated text-white shadow-chip",
    );
  });
});

describe("example chips", () => {
  it("every example has a label in the three catalogs", () => {
    for (const example of [...BUYER_EXAMPLES, ...STORE_EXAMPLES]) {
      for (const catalog of Object.values(catalogs)) {
        const label = catalog.console.examples[example.id];
        expect(typeof label).toBe("string");
        expect(label.trim()).not.toBe("");
      }
    }
    expect(examplesFor("buyer")).toBe(BUYER_EXAMPLES);
    expect(examplesFor("store")).toBe(STORE_EXAMPLES);
  });

  it("every chip that names a seeded reported party is labelled as a demo", () => {
    const reported = ALL_EXAMPLES.filter((example) => example.seedReported);
    expect(reported.map((example) => example.id).sort()).toEqual(["buyerNumber", "reportedStore"]);
    for (const example of reported) {
      for (const catalog of Object.values(catalogs)) {
        expect(catalog.console.examples[example.id], example.id).toContain(catalog.common.demo);
      }
    }
    expect(BUYER_EXAMPLES.find((example) => example.id === "reportedStore")?.input).toMatch(
      /\.demo$/,
    );
  });

  it("the other examples never name a reported party", () => {
    const digits = (input: string) => input.replace(/\D/g, "");
    for (const example of ALL_EXAMPLES) {
      const namesReportedParty =
        example.input.includes("bestdeals") || digits(example.input).endsWith("29510107");
      expect(example.seedReported === true, example.id).toBe(namesReportedParty);
    }
  });
});
