import { describe, expect, it } from "vitest";

import { lookupDescription, lookupName, wordIn } from "../lookups";

const ref = {
  names: {
    claim_types: {
      parcel_lost: { fr: "Colis perdu", ar: "طرد مفقود", en: "Parcel lost" },
      new_type: { fr: null, ar: " ", en: "New type" },
    },
    claim_outcomes: {
      dismissed: { fr: "Classée par la modération", ar: "حفظها الإشراف", en: "Dismissed" },
    },
    evidence_kinds: {},
  },
  claim_types: [
    {
      code: "parcel_lost",
      descriptions: {
        fr: "Colis perdu par la société de livraison",
        ar: "طرد ضاع لدى شركة التوصيل",
        en: "Parcel lost by the delivery company",
      },
    },
  ],
} as unknown as Parameters<typeof lookupName>[0] & Parameters<typeof lookupDescription>[0];

describe("lookup words", () => {
  it("reads the word of the page's locale, never a blank or another language", () => {
    expect(wordIn({ fr: "Colis perdu", ar: "طرد مفقود" }, "ar")).toBe("طرد مفقود");
    expect(wordIn({ fr: "Colis perdu", en: "  " }, "en")).toBeNull();
    expect(wordIn({ fr: "Colis perdu" }, "de")).toBeNull();
    expect(wordIn(null, "fr")).toBeNull();
  });

  it("names every code, inactive ones included, in the locale", () => {
    expect(lookupName(ref, "claimTypes", "parcel_lost", "fr")).toBe("Colis perdu");
    expect(lookupName(ref, "outcomes", "dismissed", "ar")).toBe("حفظها الإشراف");
    // not worded yet in that language, an unknown code, no code, no reference yet
    expect(lookupName(ref, "claimTypes", "new_type", "fr")).toBeNull();
    expect(lookupName(ref, "claimTypes", "new_type", "ar")).toBeNull();
    expect(lookupName(ref, "evidenceKinds", "voice_note", "fr")).toBeNull();
    expect(lookupName(ref, "claimTypes", null, "fr")).toBeNull();
    expect(lookupName(null, "claimTypes", "parcel_lost", "fr")).toBeNull();
  });

  it("describes an active code in the locale", () => {
    expect(lookupDescription(ref, "claimTypes", "parcel_lost", "en")).toBe(
      "Parcel lost by the delivery company",
    );
    expect(lookupDescription(ref, "outcomes", "dismissed", "fr")).toBeNull();
  });
});
