import { describe, expect, it } from "@jest/globals";

import { ROUTES } from "@/lib/routes";

import {
  absUrl,
  chipToneOf,
  errorLineOf,
  FIRST_POST_HREF,
  feePlanLabel,
  feeText,
  heroToneOf,
  mixHex,
  modeShortLabel,
  openErrorKey,
  otherErrorOf,
  platformName,
  previewFee,
  retryLeft,
  stepErrorKey,
  stepSummaries,
  storePathOf,
  tintColors,
  tintTokenNames,
  type SummaryWords,
} from "../logic";
import type {
  DeliveryDraft,
  DetailsDraft,
  SetupStep,
  StoreReference,
} from "../web/components/steps/types";
import { LATER_LINKS } from "../web/components/steps/data";
import { OPEN_LINKS } from "../web/data";

const L = (fr: string, ar = fr, en = fr) => ({ fr, ar, en });

const reference = {
  store_types: [{ code: "make", name: L("Je fabrique", "أصنع بنفسي", "I make"), hint: null }],
  categories: [
    { code: "fashion", name: L("Fashion"), parent: null },
    { code: "beauty", name: L("Beauté et soins"), parent: null },
  ],
  governorates: [
    { code: "tunis", name: L("Tunis", "تونس", "Tunis"), region: "north", lat: 36.8, lng: 10.18 },
    { code: "gabes", name: L("Gabès"), region: "south", lat: 33.88, lng: 10.1 },
  ],
  return_policies: [{ code: "exchange_7d", title: L("Échange à 7 jours"), text: L("…") }],
  delivery_modes: [
    { code: "carrier", name: L("Transporteur") },
    { code: "own", name: L("Moi-même") },
    { code: "courier_x", name: L("Coursier") },
  ],
  fee_plans: [
    { code: "flat", name: L("Forfait") },
    { code: "flat_south", name: L("Forfait + Sud") },
    { code: "per_governorate", name: L("Je règle par gouvernorat") },
  ],
  tints: ["sable", "ocean"],
  layouts: [],
  limits: { default_flat_fee: 7, default_south_fee: 9 },
} as unknown as StoreReference;

const words: SummaryWords = {
  from: (place) => `depuis ${place}`,
  ownRule: "votre règle",
  modeShort: (code) => ({ carrier: "un transporteur", own: "vous-même", pickup: "retrait" })[code],
  plan: (code, fee, south) =>
    code === "flat" ? `${fee} DT partout` : `${fee} DT, ${south} DT au Sud`,
};

const steps = (done: string[]): SetupStep[] =>
  (["identity", "delivery", "returns", "first_product"] as const).map((key) => ({
    key,
    done: done.includes(key),
    skipped: false,
  }));

/** An empty draft (the website hook's `draftOf(null)`), with changes. */
function details(over: Partial<DetailsDraft> = {}): DetailsDraft {
  return {
    name: "",
    tagline: "",
    description: "",
    store_type: null,
    categories: [],
    hashtags: [],
    has_shop: null,
    shop_address: "",
    shop_governorate: null,
    shop_hours: null,
    maps_url: "",
    logo: null,
    tint: null,
    return_policy: null,
    return_policy_text: "",
    ...over,
  };
}

/** An empty delivery (the website hook's `deliveryDraftOf(null)`), with changes. */
function delivery(over: Partial<DeliveryDraft> = {}): DeliveryDraft {
  return {
    ships_from: null,
    modes: [],
    fee_plan: null,
    flat_fee: null,
    south_fee: null,
    default_delay_days: null,
    zones: [],
    parcel_supplements: {},
    ...over,
  };
}

describe("absUrl", () => {
  it("prefixes a path with the API's origin and keeps full URLs", () => {
    expect(absUrl("/api/v1/media/1.png", "http://127.0.0.1:8001/")).toBe(
      "http://127.0.0.1:8001/api/v1/media/1.png",
    );
    expect(absUrl("https://cdn.example/x.png", "http://a")).toBe("https://cdn.example/x.png");
    expect(absUrl("data:image/png;base64,AA", "http://a")).toBe("data:image/png;base64,AA");
    expect(absUrl(null, "http://a")).toBeNull();
  });
});

describe("the store's tint", () => {
  const colors = {
    text: "#ffffff",
    tintSable: "#dcc6a6",
    tintSableDeep: "#9c7b55",
    tintOcean: "#8db4e3",
    tintOceanDeep: "#3b5d97",
  };

  it("names the tokens of a code", () => {
    expect(tintTokenNames("ocean")).toEqual({ light: "tintOcean", deep: "tintOceanDeep" });
    expect(tintTokenNames(null)).toEqual({ light: "tintSable", deep: "tintSableDeep" });
    expect(tintTokenNames("Bad-Code")).toEqual({ light: "tintSable", deep: "tintSableDeep" });
  });

  it("gives the light tint as text on dark, the deep one towards the text on light", () => {
    expect(tintColors("ocean", colors, "dark")).toEqual({
      st: "#3b5d97",
      stx: "#8db4e3",
      light: "#8db4e3",
    });
    const light = tintColors("ocean", { ...colors, text: "#000000" }, "light");
    expect(light.st).toBe("#3b5d97");
    expect(light.stx).toBe(mixHex("#3b5d97", "#000000", 0.8));
  });

  it("falls back to the default tint for a code the theme does not have", () => {
    expect(tintColors("plum", colors, "dark").st).toBe("#9c7b55");
  });

  it("mixes two hex colours", () => {
    expect(mixHex("#ffffff", "#000000", 0.5)).toBe("#808080");
    expect(mixHex("#ff0000", "#0000ff", 1)).toBe("#ff0000");
    expect(mixHex("rgb(1,2,3)", "#000000", 0.5)).toBe("rgb(1,2,3)");
  });
});

describe("names and tones", () => {
  const ref = {
    platforms: [
      {
        code: "instagram",
        name: "Instagram",
        names: { fr: null, ar: "إنستغرام", en: "Instagram" },
      },
    ],
  } as never;

  it("names a platform in the locale, else its name, else the code", () => {
    expect(platformName(ref, "instagram", "ar")).toBe("إنستغرام");
    expect(platformName(ref, "instagram", "fr")).toBe("Instagram");
    expect(platformName(ref, "tayara", "fr")).toBe("Tayara");
    expect(platformName(ref, null, "fr")).toBe("");
  });

  it("colours the chips and the hero as the website", () => {
    expect(chipToneOf("open")).toBe("green");
    expect(chipToneOf("preparing")).toBe("stepBlue");
    expect(chipToneOf("review")).toBe("warnText");
    expect(chipToneOf("locked")).toBe("warnText");
    expect(heroToneOf("review")).toBe("stepBlue");
    expect(heroToneOf("refused")).toBe("warnText");
  });

  it("words the refusals of 'Lever le rideau'", () => {
    expect(openErrorKey("setup_incomplete")).toBe("setupIncomplete");
    expect(openErrorKey("already_open")).toBe("alreadyOpen");
    expect(openErrorKey("store_not_verified")).toBe("notVerified");
    expect(openErrorKey("boom")).toBe("generic");
  });
});

describe("step summaries", () => {
  it("say nothing while a step is to do", () => {
    const out = stepSummaries(
      { details: details(), delivery: delivery(), reference, steps: steps([]) },
      "fr",
      words,
    );
    expect(out).toEqual({ identity: null, delivery: null, returns: null, first_product: null });
  });

  it("say what was chosen once done", () => {
    const out = stepSummaries(
      {
        details: details({
          store_type: "make",
          categories: ["fashion"],
          tagline: " Robes en lin ",
          return_policy: "exchange_7d",
        }),
        delivery: delivery({
          ships_from: "tunis",
          modes: ["carrier", "courier_x"],
          fee_plan: "flat",
          flat_fee: 7,
        }),
        reference,
        steps: steps(["identity", "delivery", "returns"]),
      },
      "fr",
      words,
    );
    expect(out.identity).toBe("Je fabrique · Fashion · Robes en lin");
    expect(out.delivery).toBe("depuis Tunis · un transporteur, coursier · 7 DT partout");
    expect(out.returns).toBe("Échange à 7 jours");
    expect(out.first_product).toBeNull();
  });

  it("says 'votre règle' for the store's own words", () => {
    const out = stepSummaries(
      {
        details: details({ return_policy_text: "x".repeat(30) }),
        delivery: delivery(),
        reference,
        steps: steps(["returns"]),
      },
      "fr",
      words,
    );
    expect(out.returns).toBe("votre règle");
  });

  it("labels the fee plans with the store's fees or the starting ones", () => {
    expect(feePlanLabel("flat", delivery(), reference, "fr", words)).toBe("7 DT partout");
    expect(
      feePlanLabel("flat_south", delivery({ flat_fee: 6.5, south_fee: 8 }), reference, "fr", words),
    ).toBe("6,5 DT, 8 DT au Sud");
    expect(feePlanLabel("per_governorate", delivery(), reference, "fr", words)).toBe(
      "Je règle par gouvernorat",
    );
    expect(modeShortLabel("own", reference, "fr", words)).toBe("vous-même");
    expect(modeShortLabel("unknown", reference, "fr", words)).toBe("unknown");
  });
});

describe("the live copy", () => {
  it("picks the fee line of the plan", () => {
    expect(previewFee(delivery())).toBeNull();
    expect(
      previewFee(delivery({ fee_plan: "flat", flat_fee: "7.000" as unknown as number })),
    ).toEqual({
      key: "fee",
      fee: 7,
      south: null,
    });
    expect(previewFee(delivery({ fee_plan: "flat_south", flat_fee: 7, south_fee: 9 }))).toEqual({
      key: "feeRange",
      fee: 7,
      south: 9,
    });
    expect(previewFee(delivery({ fee_plan: "per_governorate" }))?.key).toBe("feeByRegion");
    expect(feeText(7.5, "fr")).toBe("7,5");
    expect(feeText(null, "fr")).toBe("");
  });
});

describe("the verification sheet", () => {
  it("turns backend codes into the window's lines", () => {
    expect(errorLineOf("rate_limited")).toBe("rate_limited");
    expect(errorLineOf("email_code_invalid")).toBe("email_code_invalid");
    expect(errorLineOf("upload_mismatch")).toBe("upload_failed");
    expect(errorLineOf("invalid_kind")).toBe("invalid_file_type");
    expect(errorLineOf("something_new")).toBe("generic");
  });

  it("counts a rate limit down in seconds, then minutes", () => {
    expect(retryLeft(10_000, 0)).toEqual({ unit: "seconds", n: 10 });
    expect(retryLeft(60_000, 0)).toEqual({ unit: "seconds", n: 60 });
    expect(retryLeft(61_000, 0)).toEqual({ unit: "minutes", n: 2 });
    expect(retryLeft(1_000, 1_000)).toBeNull();
  });
});

describe("the set-up card's errors", () => {
  it("words the known codes, the network, and anything else as unknown", () => {
    expect(stepErrorKey("hashtag_invalid")).toBe("hashtag_invalid");
    expect(stepErrorKey("network_error")).toBe("network");
    expect(stepErrorKey("teapot")).toBe("unknown");
  });

  it("says in the header a refused field no step shows", () => {
    expect(otherErrorOf({ tagline: "accusation_not_allowed" })).toBeNull();
    expect(otherErrorOf({ _: "network_error" })).toBe("network_error");
    expect(otherErrorOf({ description: "invalid_input", tagline: undefined })).toBe(
      "invalid_input",
    );
  });
});

describe("'Publier ma première annonce'", () => {
  it("opens the Communautés tab writing as the store, the phone's form of the website's feed", () => {
    expect(OPEN_LINKS.firstPost).toBe("/home?feed=community&compose=store");
    expect(FIRST_POST_HREF).toBe(`${ROUTES.communities}?compose=store`);
    expect(FIRST_POST_HREF).toBe("/communities?compose=store");
  });
});

describe("the set-up's later links", () => {
  it("'Réponses toutes prêtes' opens the ready replies of Ma boutique › Réglages", () => {
    expect(LATER_LINKS.find((l) => l.id === "replies")?.href).toBe(
      "/dashboard/settings?sub=replies",
    );
  });
});

describe("the open store's page", () => {
  it("finds the app path of the backend's link", () => {
    expect(storePathOf("http://127.0.0.1:3000/stores/chic-store")).toBe("/stores/chic-store");
    expect(storePathOf("https://trustlink.tn/stores/chic-store/?x=1")).toBe("/stores/chic-store");
    expect(storePathOf("/stores/dar-rayhana")).toBe("/stores/dar-rayhana");
    expect(storePathOf("https://trustlink.tn/market")).toBeNull();
    expect(storePathOf(null)).toBeNull();
  });
});
