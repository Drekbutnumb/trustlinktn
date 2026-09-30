import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { DEMO_NUMBERS, DEMO_STORES, withoutCountryCode } from "@/lib/demo";
import { detect } from "@/lib/scan";

describe("demo inputs", () => {
  it("are fictional stores the scanner reads as store links", () => {
    for (const [name, link] of Object.entries(DEMO_STORES)) {
      // Demo data never names a real company: every handle ends with `.demo`.
      expect(link, name).toMatch(/\.demo$/);
      expect(detect(link, "buyer"), name).toMatchObject({ kind: "link", value: link });
    }
  });

  it("are numbers written the way the paste box shows them", () => {
    for (const [name, number] of Object.entries(DEMO_NUMBERS)) {
      expect(number, name).toMatch(/^\+216 \d{2} \d{3} \d{3}$/);
      for (const mode of ["buyer", "store"] as const) {
        expect(detect(number, mode), `${name} (${mode})`).toMatchObject({
          kind: "phone",
          value: number.replaceAll(" ", ""),
          display: number,
        });
      }
    }
  });

  it("drops the country code for the number as written in a chat", () => {
    expect(withoutCountryCode(DEMO_NUMBERS.anyTunisian)).toBe("22 123 456");
    expect(withoutCountryCode("22 123 456")).toBe("22 123 456");
  });

  it("match the Playwright fixture, which checks the pages against the real seed", () => {
    // e2e/fixtures.ts keeps its own copy (it imports Playwright, so it is read as text here).
    // Vitest runs from frontend/ (vitest.config.mts).
    const fixture = readFileSync(resolve(process.cwd(), "e2e/fixtures.ts"), "utf8");
    for (const value of [...Object.values(DEMO_STORES), ...Object.values(DEMO_NUMBERS)]) {
      expect(fixture, value).toContain(`"${value}"`);
    }
  });
});
