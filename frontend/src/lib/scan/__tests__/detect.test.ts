import { describe, expect, it } from "vitest";

import {
  detect,
  formatPhoneInput,
  isDetectedPlatform,
  parseTunisianPhone,
  PLATFORM_CODES,
  PLATFORM_RULES,
} from "../detect";

/** Types a string one character at a time through the formatter, as the box does. */
function typeInto(text: string, start = ""): string {
  let value = start;
  for (const char of text) value = formatPhoneInput(value + char, value);
  return value;
}

describe("platform codes", () => {
  it("lists every rule plus the generic link and the phone, once each", () => {
    expect(PLATFORM_CODES).toEqual([...PLATFORM_RULES.map((r) => r.platform), "link", "phone"]);
    expect(new Set(PLATFORM_CODES).size).toBe(PLATFORM_CODES.length);
    expect(isDetectedPlatform("tiktokShare")).toBe(true);
    expect(isDetectedPlatform("phone")).toBe(true);
    expect(isDetectedPlatform("whatsapp")).toBe(false);
    expect(isDetectedPlatform(null)).toBe(false);
  });
});

describe("parseTunisianPhone", () => {
  it.each([
    ["+216 22 123 456", "22123456"],
    ["22123456", "22123456"],
    ["22 123 456", "22123456"],
    ["22.123.456", "22123456"],
    ["(22) 123-456", "22123456"],
    ["(216) 29-510-107", "29510107"],
    ["+21622123456", "22123456"],
    ["0021622123456", "22123456"],
    ["21622123456", "22123456"],
    ["  +216 29 510 107  ", "29510107"],
  ])("accepts %s as a Tunisian number", (raw, national) => {
    expect(parseTunisianPhone(raw)).toEqual({
      national,
      e164: `+216${national}`,
      display: `+216 ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`,
    });
  });

  it("keeps a number that starts with the digits 216 when it has eight digits and no prefix", () => {
    expect(parseTunisianPhone("21612345")?.national).toBe("21612345");
  });

  it.each([
    ["", "empty"],
    ["2212345", "seven digits"],
    ["221234567", "nine digits"],
    ["22 123 456 789 01", "far too many digits"],
    ["+33 6 12 34 56 78", "a foreign prefix"],
    ["0033612345678", "a foreign 00 prefix"],
    ["+2 16", "a plus with too few digits"],
    ["22 12 34 5a", "letters"],
    ["instagram.com/22123456", "a link"],
  ])("rejects %s (%s)", (raw) => {
    expect(parseTunisianPhone(raw)).toBeNull();
  });
});

describe("formatPhoneInput", () => {
  it("formats digits as +216 XX XXX XXX while typing", () => {
    expect(typeInto("2")).toBe("+216 2");
    expect(typeInto("22")).toBe("+216 22");
    expect(typeInto("221")).toBe("+216 22 1");
    expect(typeInto("22123")).toBe("+216 22 123");
    expect(typeInto("221234")).toBe("+216 22 123 4");
    expect(typeInto("22123456")).toBe("+216 22 123 456");
  });

  it("accepts the prefix typed by hand", () => {
    expect(typeInto("+21622123456")).toBe("+216 22 123 456");
    expect(typeInto("0021622123456")).toBe("+216 22 123 456");
  });

  it("formats a pasted number in one go", () => {
    expect(formatPhoneInput("22 123 456")).toBe("+216 22 123 456");
    expect(formatPhoneInput("+216-22-123-456")).toBe("+216 22 123 456");
  });

  it("leaves links, spaces, a lone plus and foreign prefixes untouched", () => {
    expect(formatPhoneInput("instagram.com/chic.store.demo")).toBe("instagram.com/chic.store.demo");
    expect(formatPhoneInput("vm.tiktok.com/ZM123")).toBe("vm.tiktok.com/ZM123");
    expect(formatPhoneInput(" ")).toBe(" ");
    expect(formatPhoneInput("+")).toBe("+");
    expect(formatPhoneInput("+3")).toBe("+3");
    expect(formatPhoneInput("+33 6 12 34")).toBe("+33 6 12 34");
    expect(formatPhoneInput("")).toBe("");
  });

  it("leaves an over-long number as typed so the detection can refuse it", () => {
    expect(formatPhoneInput("221234567")).toBe("221234567");
    expect(typeInto("221234567")).toBe("+216 22 123 4567");
  });

  it("empties the box when the last national digit is erased", () => {
    expect(formatPhoneInput("+216 ", "+216 2")).toBe("");
    expect(formatPhoneInput("+216", "+216 2")).toBe("");
  });

  it("keeps a bare +216 while it is being typed forward", () => {
    expect(formatPhoneInput("+216", "+21")).toBe("+216");
    expect(formatPhoneInput("+216")).toBe("+216");
  });
});

describe("detect (buyer mode)", () => {
  it("returns null for an empty box", () => {
    expect(detect("", "buyer")).toBeNull();
    expect(detect("   ", "buyer")).toBeNull();
  });

  it.each([
    ["instagram.com/chic.store.demo", "instagram"],
    ["https://www.instagram.com/chic.store.demo/", "instagram"],
    ["INSTAGRAM.COM/Chic.Store", "instagram"],
    ["tiktok.com/@bestdeals.tn.demo", "tiktok"],
    ["https://www.tiktok.com/@bestdeals.tn.demo", "tiktok"],
    ["vm.tiktok.com/ZMabc123", "tiktokShare"],
    ["https://vt.tiktok.com/ZSabc/", "tiktokShare"],
    ["facebook.com/bestdeals.tn.demo", "facebook"],
    ["https://www.facebook.com/share/p/abc123/", "facebook"],
    ["fb.me/abc123", "facebookShare"],
    ["https://fb.com/xyz", "facebookShare"],
    ["fb.watch/abc", "facebookShare"],
    ["tayara.tn/item/123456", "tayara"],
    ["https://www.tayara.tn/item/abc", "tayara"],
  ])("recognises %s as %s", (text, platform) => {
    expect(detect(text, "buyer")).toEqual({
      kind: "link",
      platform,
      value: text,
      display: text,
    });
  });

  it("trims the text it sends", () => {
    expect(detect("  instagram.com/x  ", "buyer")?.value).toBe("instagram.com/x");
  });

  it("recognises a Tunisian number and sends it as E.164", () => {
    expect(detect("+216 22 123 456", "buyer")).toEqual({
      kind: "phone",
      platform: "phone",
      value: "+21622123456",
      display: "+216 22 123 456",
    });
    expect(detect("22123456", "buyer")?.value).toBe("+21622123456");
    expect(detect("29510107", "buyer")?.value).toBe("+21629510107");
  });

  it("reads the number inside a WhatsApp link", () => {
    expect(detect("https://wa.me/21622123456", "buyer")).toMatchObject({
      kind: "phone",
      value: "+21622123456",
    });
    expect(
      detect("https://api.whatsapp.com/send?phone=21629510107&text=hi", "buyer"),
    ).toMatchObject({
      kind: "phone",
      value: "+21629510107",
    });
  });

  it("calls any other address a link", () => {
    expect(detect("bestdeals.tn", "buyer")).toMatchObject({ kind: "link", platform: "link" });
    expect(detect("https://example.com/shop", "buyer")).toMatchObject({
      kind: "link",
      platform: "link",
    });
    expect(detect("@bestdeals.tn.demo", "buyer")).toMatchObject({ kind: "link", platform: "link" });
  });

  it("is unknown for plain words, a short number or a foreign number", () => {
    expect(detect("bestdeals", "buyer")).toEqual({
      kind: "unknown",
      platform: null,
      value: "bestdeals",
      display: "bestdeals",
    });
    expect(detect("2212345", "buyer")?.kind).toBe("unknown");
    expect(detect("+33612345678", "buyer")?.kind).toBe("unknown");
  });
});

describe("detect (store mode)", () => {
  it("accepts a full Tunisian number", () => {
    expect(detect("+216 29 510 107", "store")).toEqual({
      kind: "phone",
      platform: "phone",
      value: "+21629510107",
      display: "+216 29 510 107",
    });
    expect(detect("wa.me/21629510107", "store")?.kind).toBe("phone");
  });

  it("refuses everything else, links included", () => {
    expect(detect("instagram.com/chic.store.demo", "store")).toMatchObject({
      kind: "unknown",
      platform: null,
    });
    expect(detect("2951010", "store")?.kind).toBe("unknown");
    expect(detect("bestdeals", "store")?.kind).toBe("unknown");
    expect(detect("", "store")).toBeNull();
  });
});
