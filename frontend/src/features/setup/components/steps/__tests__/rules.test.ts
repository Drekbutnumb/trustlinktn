import { describe, expect, it } from "vitest";

import { deliveryOf, reference, stepsOf } from "./fixtures";
import { hoursPresets } from "../data";
import {
  charsMissing,
  checkHashtag,
  dotLook,
  dotPosition,
  feeNumber,
  formatFee,
  hashtagIdeas,
  hoursOfPreset,
  hoursPresetOf,
  isMapsLink,
  limitOf,
  mapsStateOf,
  normaliseHashtag,
  normaliseMapsLink,
  parseFeeInput,
  progressStage,
  stepStateOf,
  withMode,
  withPlan,
  withZoneFee,
  withZoneServed,
  zonesToStart,
} from "../rules";

describe("limits", () => {
  it("reads the reference, else the server's default", () => {
    expect(limitOf(reference, "hashtags_max")).toBe(5);
    expect(limitOf({ ...reference, limits: { hashtags_max: 8 } }, "hashtags_max")).toBe(8);
    expect(limitOf({ ...reference, limits: {} }, "tagline_min_length")).toBe(10);
    expect(
      limitOf({ ...reference, limits: { tagline_min_length: "12" } }, "tagline_min_length"),
    ).toBe(10);
  });
});

describe("steps", () => {
  it("says to do, done or skipped from the server's steps", () => {
    const steps = stepsOf({ identity: true, first_product: "skipped" });
    expect(stepStateOf(steps, "identity")).toBe("done");
    expect(stepStateOf(steps, "delivery")).toBe("todo");
    expect(stepStateOf(steps, "first_product")).toBe("skipped");
    expect(stepStateOf([], "returns")).toBe("todo");
  });

  it("picks the title's words by how many are done", () => {
    expect([0, 1, 2, 3, 4].map((done) => progressStage(done, 4))).toEqual([
      "start",
      "early",
      "half",
      "last",
      "ready",
    ]);
  });

  it("counts what a text lacks (nothing for an empty text)", () => {
    expect(charsMissing("", 10)).toBe(0);
    expect(charsMissing("   ", 10)).toBe(0);
    expect(charsMissing("Lin cousu", 10)).toBe(1);
    expect(charsMissing("Vêtements en lin", 10)).toBe(0);
  });
});

describe("hashtags", () => {
  it("normalises like the server: no #, lower case, letters and digits only", () => {
    expect(normaliseHashtag("#Lin")).toBe("lin");
    expect(normaliseHashtag("  ##Fait-Main! ")).toBe("faitmain");
    expect(normaliseHashtag("Été_2026")).toBe("été_2026");
    expect(normaliseHashtag("#فستان")).toBe("فستان");
    expect(normaliseHashtag("ＬＩＮ")).toBe("lin");
  });

  it("accepts a word, refuses what the server refuses", () => {
    expect(checkHashtag("#Robe", [], 5)).toEqual({ ok: true, tag: "robe" });
    expect(checkHashtag("#", [], 5)).toEqual({ ok: false, problem: "empty" });
    expect(checkHashtag("robe", ["robe"], 5)).toEqual({ ok: false, problem: "duplicate" });
    expect(checkHashtag("robe", ["a1", "b1", "c1", "d1", "e1"], 5)).toEqual({
      ok: false,
      problem: "too_many_hashtags",
    });
    expect(checkHashtag("a", [], 5)).toEqual({ ok: false, problem: "hashtag_invalid" });
    expect(checkHashtag("2026", [], 5)).toEqual({ ok: false, problem: "hashtag_invalid" });
    expect(checkHashtag("x".repeat(41), [], 5)).toEqual({ ok: false, problem: "hashtag_invalid" });
    expect(checkHashtag("tel22123456", [], 5)).toEqual({
      ok: false,
      problem: "phone_number_not_allowed",
    });
  });

  it("offers ideas by category, never one already there", () => {
    expect(hashtagIdeas(["fashion"], [])).toEqual(["lin", "faitmain", "robe", "tunis"]);
    expect(hashtagIdeas(["beauty"], ["soins"])).toEqual(["parfum", "naturel", "nabeul"]);
    expect(hashtagIdeas([], [])).toEqual(["faitmain", "artisanat", "petitesseries", "tunisie"]);
  });
});

describe("the Google Maps link", () => {
  it("accepts the Maps links the server accepts", () => {
    expect(isMapsLink("https://maps.app.goo.gl/demoChicStore")).toBe(true);
    expect(isMapsLink("https://goo.gl/maps/abc")).toBe(true);
    expect(isMapsLink("https://www.google.com/maps/place/Tunis")).toBe(true);
    expect(isMapsLink("https://www.google.tn/maps/@36.8,10.1,15z")).toBe(true);
    expect(isMapsLink("https://maps.google.com.tn/maps")).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isMapsLink("http://maps.app.goo.gl/x")).toBe(false);
    expect(isMapsLink("https://maps.app.goo.gl/")).toBe(false);
    expect(isMapsLink("https://goo.gl/abc")).toBe(false);
    expect(isMapsLink("https://www.google.com/search?q=maps")).toBe(false);
    expect(isMapsLink("https://evil.com/maps")).toBe(false);
    expect(isMapsLink("https://user:pw@maps.app.goo.gl/x")).toBe(false);
    expect(isMapsLink("https://maps.app.goo.gl:8443/x")).toBe(false);
    expect(isMapsLink("https://maps.app.goo.gl/a b")).toBe(false);
    expect(isMapsLink("")).toBe(false);
  });

  it("adds https:// to a pasted link without it, and says the field's state", () => {
    expect(normaliseMapsLink(" maps.app.goo.gl/abc ")).toBe("https://maps.app.goo.gl/abc");
    expect(normaliseMapsLink("https://maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(mapsStateOf("")).toBe("empty");
    expect(mapsStateOf("maps.app.goo.gl/abc")).toBe("ok");
    expect(mapsStateOf("ma page facebook")).toBe("bad");
  });
});

describe("opening hours", () => {
  it("saves each ready choice as ShopHours and reads it back", () => {
    for (const preset of hoursPresets) {
      expect(hoursPresetOf(hoursOfPreset(preset.id))).toBe(preset.id);
    }
    expect(hoursOfPreset("mon_sat").days.sat).toEqual([["09:00", "19:00"]]);
    expect(hoursOfPreset("mon_sat").days.sun).toBeUndefined();
    expect(hoursOfPreset("appointment")).toEqual({ days: {}, appointment: true });
  });

  it("knows no ready choice for hours set another way", () => {
    expect(hoursPresetOf(null)).toBeNull();
    expect(hoursPresetOf({ days: { mon: [["08:00", "12:00"]] }, appointment: false })).toBeNull();
  });
});

describe("delivery", () => {
  it("reads and writes fees", () => {
    expect(feeNumber("7.000")).toBe(7);
    expect(feeNumber(9)).toBe(9);
    expect(feeNumber(null)).toBeNull();
    expect(feeNumber("abc")).toBeNull();
    expect(parseFeeInput("7,5")).toBe(7.5);
    expect(parseFeeInput(" 12 ")).toBe(12);
    expect(parseFeeInput("")).toBeNull();
    expect(parseFeeInput("-3")).toBeNull();
    expect(parseFeeInput("7 DT")).toBeNull();
    expect(formatFee(7.5, "fr")).toBe("7,5");
    expect(formatFee(7, "ar")).toBe("7");
  });

  it("gives a priced plan its fees: the settings' starting fees, or the store's own", () => {
    expect(withPlan(deliveryOf(), "flat", reference)).toMatchObject({
      fee_plan: "flat",
      flat_fee: 7,
    });
    expect(withPlan(deliveryOf(), "flat_south", reference)).toMatchObject({
      fee_plan: "flat_south",
      flat_fee: 7,
      south_fee: 9,
    });
    expect(withPlan(deliveryOf({ flat_fee: "8.000" }), "flat", reference).flat_fee).toBe(8);
    const changed = { ...reference, limits: { default_flat_fee: 6, default_south_fee: 8 } };
    expect(withPlan(deliveryOf(), "flat_south", changed)).toMatchObject({
      flat_fee: 6,
      south_fee: 8,
    });
  });

  it("starts the per-governorate plan with every governorate served at the current fees", () => {
    const next = withPlan(
      deliveryOf({ fee_plan: "flat_south", flat_fee: "6.000", south_fee: "10.000" }),
      "per_governorate",
      reference,
    );
    expect(next.fee_plan).toBe("per_governorate");
    expect(next.zones).toHaveLength(24);
    expect(next.zones.find((z) => z.governorate === "tunis")).toMatchObject({
      served: true,
      fee: 6,
    });
    expect(next.zones.find((z) => z.governorate === "gabes")).toMatchObject({
      served: true,
      fee: 10,
    });
    // saved zones are kept as they are
    const saved = [{ governorate: "sfax", served: true, fee: "8.000" }];
    expect(zonesToStart(deliveryOf({ zones: saved }), reference)).toBe(saved);
  });

  it("serves, stops and prices one governorate", () => {
    const start = deliveryOf({ fee_plan: "per_governorate", flat_fee: 7, zones: [] });
    const served = withZoneServed(start, "sfax", true, reference);
    expect(served.zones).toEqual([{ governorate: "sfax", served: true, fee: 7, delay_days: null }]);
    const stopped = withZoneServed(served, "sfax", false, reference);
    expect(stopped.zones[0].served).toBe(false);
    expect(withZoneFee(served, "sfax", 11).zones[0].fee).toBe(11);
  });

  it("adds and removes modes in the reference's order", () => {
    const order = ["carrier", "own", "pickup"];
    const one = withMode(deliveryOf(), "pickup", true, order);
    const two = withMode(one, "carrier", true, order);
    expect(two.modes).toEqual(["carrier", "pickup"]);
    expect(withMode(two, "carrier", false, order).modes).toEqual(["pickup"]);
  });

  it("lights the dots like the drawing", () => {
    const from = deliveryOf({ ships_from: "tunis" });
    expect(dotLook("tunis", from)).toBe("from");
    expect(dotLook("sfax", from)).toBe("off");
    expect(dotLook("sfax", { ...from, modes: ["carrier"] })).toBe("served");
  });

  it("places a governorate on the small map from its latitude and longitude", () => {
    // Tunis (36.8, 10.18): drawing left 65.3 %, top 17.3 %
    expect(dotPosition(36.8, 10.18)).toEqual({ left: 65.3, top: 17.3 });
    // Tataouine, the southernmost: low on the map
    expect(dotPosition(32.6, 10.2).top).toBeGreaterThan(85);
  });
});
