// @vitest-environment jsdom
/**
 * Pure rules of the sign-in card: the identifier field's detection (drawing `kind()` /
 * `identOk`), what `POST /auth/login` receives, the `?next=` path, the remembered method.
 */
import { afterEach, describe, expect, it } from "vitest";

import {
  identifierForApi,
  identifierKind,
  isIdentifierReady,
  LAST_METHOD_KEY,
  methodOf,
  nextPath,
} from "../components/card/logic";
import { readLastMethod, saveLastMethod } from "../hooks/useLastMethod";
import { waitFor } from "../hooks/useSecondsLeft";

describe("identifier detection", () => {
  it("tells a phone number from an e-mail, and says nothing otherwise", () => {
    expect(identifierKind("")).toBe("none");
    expect(identifierKind("   ")).toBe("none");
    expect(identifierKind("22 510 101")).toBe("phone");
    expect(identifierKind("+216 22510101")).toBe("phone");
    expect(identifierKind("amira@demo.trustlink.test")).toBe("email");
    expect(identifierKind("amira")).toBe("none");
    expect(identifierKind("22-510")).toBe("none");
  });

  it("is ready with 8 digits or a complete e-mail", () => {
    expect(isIdentifierReady("22 510 10")).toBe(false);
    expect(isIdentifierReady("22 510 101")).toBe(true);
    expect(isIdentifierReady("amira@demo")).toBe(false);
    expect(isIdentifierReady("amira@demo.trustlink.test")).toBe(true);
    expect(isIdentifierReady("amira")).toBe(false);
  });

  it("sends a Tunisian number as E.164 and anything else trimmed", () => {
    expect(identifierForApi("22 510 101")).toBe("+21622510101");
    expect(identifierForApi("+216 22 510 101")).toBe("+21622510101");
    expect(identifierForApi("  amira@demo.trustlink.test ")).toBe("amira@demo.trustlink.test");
    // A foreign number is left to the backend's own normalisation.
    expect(identifierForApi("+33 6 12 34 56 78")).toBe("+33 6 12 34 56 78");
  });
});

describe("next path", () => {
  it("keeps app paths only", () => {
    expect(nextPath("/orders")).toBe("/orders");
    expect(nextPath("/claims?tab=open")).toBe("/claims?tab=open");
    expect(nextPath(null)).toBeNull();
    expect(nextPath("/")).toBeNull();
    expect(nextPath("https://evil.test/x")).toBeNull();
    expect(nextPath("//evil.test")).toBeNull();
  });

  it("never goes back to the sign-in or sign-up page (no loop)", () => {
    expect(nextPath("/sign-in")).toBeNull();
    expect(nextPath("/sign-in?next=/orders")).toBeNull();
    expect(nextPath("/sign-up/")).toBeNull();
  });
});

describe("last method", () => {
  afterEach(() => window.localStorage.clear());

  it("counts a reset as a password sign-in", () => {
    expect(methodOf("password")).toBe("password");
    expect(methodOf("reset")).toBe("password");
    expect(methodOf("sms")).toBe("sms");
  });

  it("is stored under tl-signin-method and ignores anything else", () => {
    expect(readLastMethod()).toBeNull();
    saveLastMethod("sms");
    expect(window.localStorage.getItem(LAST_METHOD_KEY)).toBe("sms");
    expect(readLastMethod()).toBe("sms");
    window.localStorage.setItem(LAST_METHOD_KEY, "carrier-pigeon");
    expect(readLastMethod()).toBeNull();
  });

  it("remembers nothing when storage is blocked", () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    try {
      expect(() => saveLastMethod("sms")).not.toThrow();
      expect(readLastMethod()).toBeNull();
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original);
    }
  });
});

describe("rate-limit wait", () => {
  it("ends retryAfterSeconds after it was set", () => {
    expect(waitFor(90, 1_000)).toEqual({ until: 91_000, at: 1_000 });
  });
});
