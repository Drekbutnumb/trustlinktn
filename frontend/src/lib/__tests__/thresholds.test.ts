import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { DEFAULT_THRESHOLDS, thresholdsOf } from "../thresholds";

describe("thresholdsOf", () => {
  it("reads the settings GET /reference gives", () => {
    expect(thresholdsOf({ ai_fast_track_threshold: 0.85, corroboration_min_reporters: 3 })).toEqual(
      { fastTrack: 85, minReporters: 3 },
    );
  });

  it("keeps today's defaults while the reference has not answered, or for odd values", () => {
    expect(thresholdsOf(null)).toEqual(DEFAULT_THRESHOLDS);
    expect(thresholdsOf({ ai_fast_track_threshold: 90, corroboration_min_reporters: 0 })).toEqual(
      DEFAULT_THRESHOLDS,
    );
    expect(thresholdsOf({ ai_fast_track_threshold: "0.9" })).toEqual(DEFAULT_THRESHOLDS);
  });
});

describe("the landing words take the thresholds", () => {
  it("say today's text with today's settings, and follow a change", () => {
    const t = createTranslator({ locale: "fr", messages: fr });
    expect(t("journey.steps.review.text", { fastTrack: 90 })).toContain("Voie rapide ≥ 90 %");
    expect(t("levels.tiers.multiple_reports.count", { minReporters: 2 })).toBe("≥ 2 indépendants");
    expect(t("levels.tiers.corroborated.text", { minReporters: 3 })).toBe(
      "≥ 3 signalements indépendants, confirmés par un modérateur",
    );
    const tEn = createTranslator({ locale: "en", messages: en });
    expect(tEn("levels.tiers.corroborated.count", { minReporters: 2 })).toBe("≥ 2 · confirmed");
    const tAr = createTranslator({ locale: "ar", messages: ar });
    // two keeps its dual form, as before the setting
    expect(tAr("levels.tiers.multiple_reports.text", { minReporters: 2 })).toBe(
      "تبليغان مستقلّان أو أكثر، دون العتبة",
    );
  });
});
