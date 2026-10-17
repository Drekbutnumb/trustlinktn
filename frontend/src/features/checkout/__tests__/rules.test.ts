import { describe, expect, it } from "vitest";

import {
  confirmedAtOnce,
  currentStep,
  defaultMode,
  missingOf,
  slipFilled,
  stepReady,
  type CheckoutState,
} from "../rules";

const empty: CheckoutState = {
  lines: [{ optionsComplete: false, quantity: 1, inStock: true }],
  mode: null,
  governorate: null,
  city: "",
  address: "",
  recipient: "",
  delivered: false,
  consent: false,
  commitment: false,
};

const full: CheckoutState = {
  lines: [{ optionsComplete: true, quantity: 1, inStock: true }],
  mode: "carrier",
  governorate: "sfax",
  city: "Sakiet Ezzit",
  address: "route de Tunis, km 4",
  recipient: "Amira B.",
  delivered: true,
  consent: true,
  commitment: true,
};

describe("the ordering steps", () => {
  it("opens on the first step that is not ready", () => {
    expect(currentStep(empty)).toBe("product");
    expect(currentStep({ ...full, consent: false })).toBe("data");
    expect(currentStep(full)).toBe("confirm");
  });

  it("needs the options, then where, then the consent, then the promise", () => {
    expect(stepReady("product", empty)).toBe(false);
    expect(stepReady("delivery", { ...full, delivered: false })).toBe(false);
    expect(stepReady("delivery", { ...full, mode: "pickup", address: "", governorate: null })).toBe(
      true,
    );
    expect(stepReady("confirm", { ...full, commitment: false })).toBe(false);
    expect(stepReady("confirm", full)).toBe(true);
  });

  it("fills the slip part by part", () => {
    expect(slipFilled(empty)).toBe(1);
    expect(slipFilled(full)).toBe(4);
  });
});

describe("what a step still waits for", () => {
  it("names one missing thing, the first, beside the disabled button", () => {
    expect(missingOf("product", empty)).toBe("options");
    expect(missingOf("product", { ...full, lines: [{ ...full.lines[0]!, inStock: false }] })).toBe(
      "stock",
    );
    expect(missingOf("delivery", { ...full, mode: null })).toBe("mode");
    expect(missingOf("delivery", { ...full, governorate: null })).toBe("governorate");
    expect(missingOf("delivery", { ...full, delivered: false })).toBe("notDelivered");
    expect(missingOf("delivery", { ...full, city: "" })).toBe("city");
    expect(missingOf("delivery", { ...full, address: "  " })).toBe("address");
    // begun but too short for the server: said as such, with the minimum
    expect(missingOf("delivery", { ...full, address: "x" })).toBe("addressShort");
    expect(missingOf("delivery", { ...full, address: "12 ru" })).toBeNull(); // 5: enough
    expect(missingOf("delivery", { ...full, recipient: "" })).toBe("recipient");
    expect(missingOf("data", { ...full, consent: false })).toBe("consent");
    expect(missingOf("confirm", { ...full, commitment: false })).toBe("commitment");
    expect(missingOf("confirm", { ...full, consent: false })).toBe("consent");
    expect(missingOf("confirm", full)).toBeNull();
  });
});

describe("the delivery mode at the start", () => {
  it("is the store's only mode, so the slip's total has the fee from the start", () => {
    expect(defaultMode([{ code: "carrier" }])).toBe("carrier");
    expect(defaultMode([{ code: "carrier" }, { code: "pickup" }])).toBeNull();
    expect(defaultMode([])).toBeNull();
  });
});

describe("the thanks screen", () => {
  it("knows an order the store confirmed by itself (in stock): no 24-hour wait", () => {
    expect(confirmedAtOnce("confirmed")).toBe(true);
    expect(confirmedAtOnce("pending_confirmation")).toBe(false);
    expect(confirmedAtOnce(null)).toBe(false);
  });
});
