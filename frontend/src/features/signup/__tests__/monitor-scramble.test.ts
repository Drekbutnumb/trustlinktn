// @vitest-environment node
/**
 * The monitor's pure helpers: the illustrative scramble of the number (the drawing's `hash()`,
 * docs/design/signup-desktop.dc.html), the live number, the SMS digits (only what was typed),
 * the platform names and the step counters of the header and the footer.
 */
import { describe, expect, it } from "vitest";

import {
  ATTEMPT_BARS,
  CODE_LENGTH,
  livePhone,
  PRIVACY_ROWS,
  platformKey,
  progressState,
  SCREEN_STEPS,
  smsDigits,
  stepIndex,
} from "../components/monitor/data";
import { scramble, SCRAMBLE_PLACEHOLDER } from "../components/monitor/scramble";

/** The drawing's function, copied verbatim: the port must print the same string. */
function drawingHash(text: string): string {
  let out = "";
  for (let k = 0; k < 6; k++) {
    let h = 2166136261 ^ (k * 16777619);
    const src = "tl:" + k + ":" + text;
    for (let i = 0; i < src.length; i++) {
      h ^= src.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    out += ("0000" + (h >>> 16).toString(16)).slice(-4) + " ";
  }
  return out.trim();
}

describe("scramble", () => {
  it("prints six groups of four hex digits", () => {
    expect(scramble("22123456")).toMatch(/^[0-9a-f]{4}( [0-9a-f]{4}){5}$/);
  });

  it("is deterministic and matches the drawing's hash()", () => {
    expect(scramble("22123456")).toBe("03a1 a447 abb6 d132 25d8 6c8c");
    for (const digits of ["2", "22", "221", "2212345", "22123456", "98765432", "50000000"]) {
      expect(scramble(digits)).toBe(drawingHash(digits));
      expect(scramble(digits)).toBe(scramble(digits));
    }
  });

  it("changes with every digit and never contains the number", () => {
    const seen = new Set<string>();
    for (const digits of ["2", "22", "221", "2212", "22123", "221234", "2212345", "22123456"]) {
      const out = scramble(digits);
      expect(seen.has(out)).toBe(false);
      seen.add(out);
      expect(out.replace(/ /g, "")).not.toContain(digits.length > 3 ? digits : "~");
    }
    expect(scramble("22123456")).not.toBe(scramble("22123457"));
  });

  it("shows the dotted placeholder before the first digit", () => {
    expect(scramble("")).toBe(SCRAMBLE_PLACEHOLDER);
    expect(SCRAMBLE_PLACEHOLDER).toBe("···· ···· ···· ···· ···· ····");
  });
});

describe("livePhone", () => {
  it("formats the number as typed, with the +216 prefix", () => {
    expect(livePhone("")).toBe("+216 __ ___ ___");
    expect(livePhone("2")).toBe("+216 2");
    expect(livePhone("2212")).toBe("+216 22 12");
    expect(livePhone("22123456")).toBe("+216 22 123 456");
  });
});

describe("smsDigits", () => {
  it("shows only the typed digits, the rest hidden", () => {
    expect(smsDigits("")).toBe("••••••");
    expect(smsDigits("48")).toBe("48••••");
    expect(smsDigits("482913")).toBe("482913");
    expect(smsDigits("4829131")).toHaveLength(CODE_LENGTH);
  });
});

describe("platformKey", () => {
  it("names the detected platform, share links included", () => {
    expect(platformKey("instagram")).toBe("instagram");
    expect(platformKey("facebookShare")).toBe("facebook");
    expect(platformKey("tiktokShare")).toBe("tiktok");
    expect(platformKey("TikTok")).toBe("tiktok");
    expect(platformKey("tayara")).toBe("tayara");
    expect(platformKey("link")).toBe("other");
    expect(platformKey(null)).toBe("other");
    expect(platformKey(undefined)).toBe("other");
  });
});

describe("steps and progress", () => {
  it("counts three screen steps, done past the last", () => {
    expect(SCREEN_STEPS).toEqual(["phone", "code", "profile"]);
    expect(stepIndex("phone")).toBe(0);
    expect(stepIndex("code")).toBe(1);
    expect(stepIndex("profile")).toBe(2);
    expect(stepIndex("done")).toBe(3);
  });

  it("colours the footer bars: passed, current, to do", () => {
    expect([0, 1, 2].map((bar) => progressState(bar, "phone"))).toEqual([
      "current",
      "todo",
      "todo",
    ]);
    expect([0, 1, 2].map((bar) => progressState(bar, "profile"))).toEqual([
      "done",
      "done",
      "current",
    ]);
    expect([0, 1, 2].map((bar) => progressState(bar, "done"))).toEqual(["done", "done", "done"]);
  });
});

describe("privacy rows", () => {
  it("covers every private field of the form, once", () => {
    const focus = PRIVACY_ROWS.flatMap((row) => row.focus);
    expect(focus).toEqual(["fullName", "email", "phone", "password", "passwordConfirm"]);
    expect(new Set(focus).size).toBe(focus.length);
    expect(PRIVACY_ROWS.map((row) => row.id)).toEqual(["name", "email", "phone", "password"]);
  });

  it("has one attempt bar per allowed attempt", () => {
    expect(ATTEMPT_BARS).toBe(5);
  });
});
