import { describe, expect, it } from "vitest";

import { LOOKUP_LISTS, lookupDescription, lookupName, MORE_LOOKUP_LISTS, wordIn } from "../lookups";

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
    payment_methods: {
      cod: { fr: "Paiement à la livraison", ar: "الدفع عند الاستلام", en: "Cash on delivery" },
    },
    platforms: { facebook: { fr: "Facebook", ar: "فيسبوك", en: "Facebook" } },
    content_report_reasons: {
      spam: { fr: "Publicité ou spam", ar: null, en: "Advertising or spam" },
    },
  },
  descriptions: {
    store_statuses: {
      paused: {
        fr: "En pause par la boutique : visible, pas de nouvelle commande.",
        ar: "أوقفه المتجر مؤقتًا: يبقى ظاهرًا، دون طلبيات جديدة.",
        en: "Paused by the store: visible, no new orders.",
      },
    },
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

  it("names the other lists (payment methods, platforms, report reasons...) the same way", () => {
    expect(lookupName(ref, "paymentMethods", "cod", "ar")).toBe("الدفع عند الاستلام");
    expect(lookupName(ref, "platforms", "facebook", "ar")).toBe("فيسبوك");
    expect(lookupName(ref, "reportReasons", "spam", "fr")).toBe("Publicité ou spam");
    // not worded yet in Arabic: the feature's own word or the API's label takes over
    expect(lookupName(ref, "reportReasons", "spam", "ar")).toBeNull();
    // a list the reference does not carry yet (an older backend)
    expect(lookupName(ref, "roles", "admin", "fr")).toBeNull();
  });

  it("describes any code of the worded lists from `descriptions`", () => {
    expect(lookupDescription(ref, "storeStatuses", "paused", "en")).toBe(
      "Paused by the store: visible, no new orders.",
    );
    expect(lookupDescription(ref, "storeStatuses", "closed", "fr")).toBeNull();
    expect(lookupDescription(ref, "roles", "admin", "fr")).toBeNull();
  });

  it("knows where every list sits in the reference", () => {
    for (const list of [...LOOKUP_LISTS, ...MORE_LOOKUP_LISTS]) {
      expect(lookupName(ref, list, "missing_code", "fr")).toBeNull();
    }
  });
});
