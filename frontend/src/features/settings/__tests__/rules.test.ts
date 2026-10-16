import { describe, expect, it } from "vitest";

import { sectionsFor } from "../data";
import {
  deviceLabel,
  dialPoint,
  neighbours,
  protectionCount,
  quietLength,
  search,
  sectionOf,
} from "../rules";

describe("the settings page", () => {
  it("reads the section from the URL, the first one otherwise", () => {
    expect(sectionOf("security")).toBe("security");
    expect(sectionOf("nope")).toBe("account");
    expect(sectionOf(null)).toBe("account");
  });

  it("knows the section before and after", () => {
    expect(neighbours("account")).toEqual({ prev: null, next: "privacy" });
    expect(neighbours("help")).toEqual({ prev: "tickets", next: null });
  });

  it("gives a store its own sections (Boutique, Vente et livraison)", () => {
    expect(sectionOf("shop")).toBe("shop");
    expect(neighbours("account", "store")).toEqual({ prev: null, next: "shop" });
    expect(neighbours("notifications", "store")).toEqual({ prev: "privacy", next: "selling" });
    expect(neighbours("selling", "buyer")).toEqual({ prev: null, next: null });
    expect(sectionsFor("buyer").some((s) => s.key === "shop")).toBe(false);
  });

  it("finds lines in every section, accents ignored", () => {
    const lines = [
      { section: "account" as const, key: "phone", text: "Numéro de téléphone Compte" },
      { section: "security" as const, key: "devices", text: "Appareils connectés Sécurité" },
    ];
    expect(search("telephone", lines).map((l) => l.key)).toEqual(["phone"]);
    expect(search("securite appareils", lines).map((l) => l.key)).toEqual(["devices"]);
    expect(search("  ", lines)).toEqual([]);
  });

  it("counts quiet hours across midnight and places them on the dial", () => {
    expect(quietLength(22, 7)).toBe(9);
    expect(quietLength(0, 8)).toBe(8);
    const top = dialPoint(0, 10, 10);
    expect(top.x).toBeCloseTo(10);
    expect(top.y).toBeCloseTo(0);
  });

  it("counts the account's own protections (not a score of trust)", () => {
    expect(protectionCount({ phone: true, email: false, password: true, alert: true })).toBe(3);
    expect(protectionCount(null)).toBe(0);
  });
});

describe("deviceLabel", () => {
  it("names a device, never '? sur ?'", () => {
    expect(deviceLabel({ browser: "Chrome", system: "Windows" })).toEqual({
      key: "deviceName",
      values: { browser: "Chrome", system: "Windows" },
    });
    expect(deviceLabel({ browser: null, system: "Android" })).toEqual({
      key: "deviceOne",
      values: { name: "Android" },
    });
    expect(deviceLabel({})).toEqual({ key: "deviceUnknown", values: {} });
    expect(deviceLabel(undefined)).toEqual({ key: "deviceUnknown", values: {} });
  });
});
