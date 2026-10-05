import { describe, expect, it } from "vitest";

import { canSend, checklist, directionOf, numbersIn, type ClaimDraftState } from "../rules";

const base: ClaimDraftState = {
  about: "store",
  targetOk: true,
  title: "Robe reçue dans une autre couleur",
  text: "Commandée beige le 12/09, reçue marron le 15/09, la boutique dit que c'est la lumière.",
  incidentDate: "2026-09-12",
  labels: [],
  required: [["chat_screenshot"]],
  proofs: [{ id: "e1", kind: "chat_screenshot", image: true, toMask: false, masked: false }],
  minPhotos: 1,
};

describe("checklist", () => {
  it("is ready when every check passes", () => {
    const checks = checklist(base, "2026-10-05");
    expect(checks.every((c) => c.state === "ok")).toBe(true);
    expect(canSend(checks)).toBe(true);
  });

  it("needs a photo: a PDF alone is not enough", () => {
    const s = {
      ...base,
      proofs: [{ id: "e2", kind: "chat_screenshot", image: false, toMask: false, masked: false }],
    };
    const checks = checklist(s, "2026-10-05");
    expect(checks.find((c) => c.key === "photo")?.state).toBe("todo");
    expect(canSend(checks)).toBe(false);
  });

  it("a date in the future and label words stop it; masking only warns", () => {
    const s = {
      ...base,
      incidentDate: "2026-12-01",
      labels: ["arnaqueur"],
      proofs: [{ ...base.proofs[0], toMask: true }],
    };
    const checks = checklist(s, "2026-10-05");
    expect(checks.find((c) => c.key === "date")?.state).toBe("todo");
    expect(checks.find((c) => c.key === "facts")?.state).toBe("warn");
    expect(checks.find((c) => c.key === "masking")).toEqual({
      key: "masking",
      state: "warn",
      n: 1,
    });
    expect(canSend(checks)).toBe(false);
  });

  it("knows the direction and finds numbers to mask", () => {
    expect(directionOf("company")).toBe("to_delivery");
    expect(directionOf("buyer")).toBe("seller_to_buyer");
    expect(numbersIn("J'ai écrit sur 98 100 200 puis +216 22 123 456.")).toEqual([
      "98 100 200",
      "+216 22 123 456",
    ]);
  });
});
