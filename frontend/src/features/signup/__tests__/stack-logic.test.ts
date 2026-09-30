/**
 * The pure parts of the step stack: which status each step has, which error text a code gets,
 * how the formatted phone field reads an edit.
 */
import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { STACK_STEPS, stepStatus } from "../components/steps/data";
import { STEP_ERROR_CODES, stepErrorKey } from "../components/steps/errors";
import { editedPhone } from "../components/steps/PhoneStep";

describe("stepStatus", () => {
  it("folds the steps before the current one and locks the ones after", () => {
    const statuses = (step: Parameters<typeof stepStatus>[1]) =>
      STACK_STEPS.map((_, index) => stepStatus(index, step));
    expect(statuses("phone")).toEqual(["active", "next", "next"]);
    expect(statuses("code")).toEqual(["done", "active", "next"]);
    expect(statuses("profile")).toEqual(["done", "done", "active"]);
    expect(statuses("done")).toEqual(["done", "done", "done"]);
  });
});

describe("stepErrorKey", () => {
  it("keeps the known codes and sends the others to `unknown`", () => {
    expect(stepErrorKey("phone_not_tunisian")).toBe("phone_not_tunisian");
    expect(stepErrorKey("signup_token_invalid")).toBe("signup_token_invalid");
    expect(stepErrorKey("something_new")).toBe("unknown");
  });

  it("has a text for every code in the three languages", () => {
    for (const catalog of [fr, ar, en]) {
      const errors = catalog.signup.errors as Record<string, string>;
      for (const code of [...STEP_ERROR_CODES, "unknown"]) {
        expect(errors[code], code).toBeTruthy();
      }
    }
  });
});

describe("editedPhone", () => {
  it("reads typed, pasted and deleted digits", () => {
    expect(editedPhone("", "2", 1)).toBe("2");
    expect(editedPhone("2212", "22 123", 6)).toBe("22123");
    expect(editedPhone("", "+216 22 123 456", 15)).toBe("22123456");
    expect(editedPhone("22123456", "22 12 456", 5)).toBe("2212456");
  });

  it("deletes the digit before a removed space instead of looking stuck", () => {
    // "22 |123 456" + Backspace removes the space: the "2" before it goes.
    expect(editedPhone("22123456", "22123 456", 2)).toBe("2123456");
    // "22 123 |456" + Backspace.
    expect(editedPhone("22123456", "22 123456", 6)).toBe("2212456");
  });

  it("ignores letters", () => {
    expect(editedPhone("2212", "22 12a", 6)).toBe("2212");
  });
});
