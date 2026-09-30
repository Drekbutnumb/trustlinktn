import { describe, expect, it } from "vitest";

import { resolveRequest } from "../hooks/useScan";

describe("resolveRequest: the hero's detection is used as is", () => {
  it("keeps kind and platform, the value goes to the API and the display to the screen", () => {
    const fromHero = {
      kind: "phone" as const,
      platform: "phone" as const,
      value: "+21622123456",
      display: "+216 22 123 456",
      mode: "buyer" as const,
    };
    expect(resolveRequest(fromHero, "buyer")).toEqual({
      input: "+21622123456",
      display: "+216 22 123 456",
      kind: "phone",
      platform: "phone",
    });
    expect(resolveRequest({ input: "x.y", kind: "link", platform: "tayara" }, "buyer")).toEqual({
      input: "x.y",
      display: "x.y",
      kind: "link",
      platform: "tayara",
    });
  });

  it("does not detect again: a given kind wins even when the text says otherwise", () => {
    // A retry of an unknown input keeps its verdict; a missing platform is null.
    expect(resolveRequest({ input: "instagram.com/x", kind: "unknown" }, "buyer")).toEqual({
      input: "instagram.com/x",
      display: "instagram.com/x",
      kind: "unknown",
      platform: null,
    });
  });
});

describe("resolveRequest: a request without a detection runs the shared detect()", () => {
  it("classifies an example chip and trims it", () => {
    expect(resolveRequest({ input: "  tiktok.com/@bestdeals.tn.demo  " }, "buyer")).toEqual({
      input: "tiktok.com/@bestdeals.tn.demo",
      display: "tiktok.com/@bestdeals.tn.demo",
      kind: "link",
      platform: "tiktok",
    });
    expect(resolveRequest({ input: "vm.tiktok.com/ZMabc123" }, "buyer")?.platform).toBe(
      "tiktokShare",
    );
    expect(resolveRequest({ input: "bestdeals" }, "buyer")).toMatchObject({
      kind: "unknown",
      platform: null,
    });
  });

  it("sends a number as E.164 and shows it formatted", () => {
    expect(resolveRequest({ input: "+216 22 123 456" }, "buyer")).toEqual({
      input: "+21622123456",
      display: "+216 22 123 456",
      kind: "phone",
      platform: "phone",
    });
    expect(resolveRequest({ input: "29510107" }, "store")).toEqual({
      input: "+21629510107",
      display: "+216 29 510 107",
      kind: "phone",
      platform: "phone",
    });
  });

  it("follows the mode: a link in store mode is unknown", () => {
    expect(resolveRequest({ input: "instagram.com/chic.store.demo" }, "store")).toMatchObject({
      kind: "unknown",
      platform: null,
    });
    expect(resolveRequest({ input: "instagram.com/chic.store.demo" }, "buyer")).toMatchObject({
      kind: "link",
      platform: "instagram",
    });
  });

  it("keeps a display the caller chose", () => {
    expect(resolveRequest({ input: "22123456", display: "as typed" }, "buyer")?.display).toBe(
      "as typed",
    );
  });

  it("is null for nothing to scan", () => {
    expect(resolveRequest({ input: "" }, "buyer")).toBeNull();
    expect(resolveRequest({ input: "   " }, "buyer")).toBeNull();
    expect(resolveRequest({}, "buyer")).toBeNull();
  });
});
