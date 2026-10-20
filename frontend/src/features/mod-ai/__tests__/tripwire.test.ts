import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { CLAIM_CHECKS, FEEDBACK_SIGNALS, TRIPWIRE_PLACES } from "../data";

type Words = {
  modAi: {
    overview: {
      signals: Record<string, string>;
      tripwire: { places: Record<string, string> } & Record<string, unknown>;
    };
    checks: { code: Record<string, string> };
  };
};

describe("the prompt-injection tripwire on the AI dashboard", () => {
  it("lists the new check and signal", () => {
    expect(CLAIM_CHECKS).toContain("no_instruction_text");
    expect(CLAIM_CHECKS).toContain("screenshot_signs");
    expect(FEEDBACK_SIGNALS).toContain("instruction_text");
  });

  it("has its words in every language", () => {
    for (const m of [fr, ar, en] as unknown as Words[]) {
      const o = m.modAi.overview;
      expect(o.signals.instruction_text).toBeTruthy();
      for (const k of ["title", "rule", "total", "week", "where", "none"])
        expect(o.tripwire[k]).toBeTruthy();
      for (const p of TRIPWIRE_PLACES) expect(o.tripwire.places[p]).toBeTruthy();
      expect(m.modAi.checks.code.no_instruction_text).toBeTruthy();
    }
  });
});
