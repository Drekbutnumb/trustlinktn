import { describe, expect, it } from "vitest";

import { currentStep, slipFilled, stepReady, type CheckoutState } from "../rules";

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
