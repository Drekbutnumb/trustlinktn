// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { DevMessage } from "@/lib/api";

import { DEMO_CORNERS, LOGIN_ERROR_CODES } from "../data";
import {
  isDemoCorner,
  latestSms,
  loginErrorKey,
  moveCorner,
  personaName,
  snapCorner,
  splitAtCode,
} from "../logic";

const message = (over: Partial<DevMessage>): DevMessage => ({
  at: "2026-09-30T10:00:00Z",
  channel: "sms",
  to: "+21622123456",
  persona: null,
  text: "TrustLinkTN: 482913",
  ...over,
});

describe("latestSms", () => {
  it("returns the newest SMS code sent to the number (the inbox is newest first)", () => {
    const inbox = [
      message({ to: "+21629510107", text: "TrustLinkTN: 111111" }),
      message({ at: "2026-09-30T10:05:00Z", text: "TrustLinkTN: 482913" }),
      message({ at: "2026-09-30T09:00:00Z", text: "TrustLinkTN: 999999" }),
    ];
    expect(latestSms(inbox, "+21622123456")).toEqual({
      code: "482913",
      text: "TrustLinkTN: 482913",
      at: "2026-09-30T10:05:00Z",
    });
  });

  it("skips WhatsApp / e-mail messages and SMS without a six-digit code", () => {
    const inbox = [
      message({ channel: "whatsapp", text: "Commande 123456 confirmée" }),
      message({ text: "Une réclamation vous concerne." }),
      message({ text: "Code 1234567 trop long" }),
      message({ text: "TrustLinkTN: 204518" }),
    ];
    expect(latestSms(inbox, "+21622123456")?.code).toBe("204518");
  });

  it("compares numbers by their digits and finds nothing for another number", () => {
    expect(latestSms([message({ to: "+216 22 123 456" })], "+21622123456")?.code).toBe("482913");
    expect(latestSms([message({})], "+21629510107")).toBeNull();
    expect(latestSms([message({})], "")).toBeNull();
    expect(latestSms([], "+21622123456")).toBeNull();
  });
});

describe("splitAtCode", () => {
  it("cuts the SMS around its code so the code can be drawn bold", () => {
    expect(splitAtCode({ code: "482913", text: "TrustLinkTN: 482913", at: "" })).toEqual([
      "TrustLinkTN: ",
      "",
    ]);
    expect(splitAtCode({ code: "482913", text: "Code 482913, 5 min", at: "" })).toEqual([
      "Code ",
      ", 5 min",
    ]);
  });
});

describe("personaName", () => {
  it("keeps the label before its parenthesis", () => {
    expect(personaName("Chic store (honest, Instagram)")).toBe("Chic store");
    expect(personaName("Amira (buyer)")).toBe("Amira");
    expect(personaName("Moderator 1")).toBe("Moderator 1");
    expect(personaName("Buyer with 2 refused parcels")).toBe("Buyer with 2 refused parcels");
  });
});

describe("snapCorner", () => {
  it("picks the corner of the half where the pointer was released", () => {
    expect(snapCorner(100, 100, 1440, 900, false)).toBe("ts");
    expect(snapCorner(1300, 100, 1440, 900, false)).toBe("te");
    expect(snapCorner(100, 800, 1440, 900, false)).toBe("bs");
    expect(snapCorner(1300, 800, 1440, 900, false)).toBe("be");
  });

  it("mirrors left and right in a right-to-left page", () => {
    expect(snapCorner(100, 800, 1440, 900, true)).toBe("be");
    expect(snapCorner(1300, 100, 1440, 900, true)).toBe("ts");
  });
});

describe("moveCorner", () => {
  it("moves to the neighbouring corner with the arrow keys", () => {
    expect(moveCorner("bs", "ArrowUp", false)).toBe("ts");
    expect(moveCorner("ts", "ArrowDown", false)).toBe("bs");
    expect(moveCorner("bs", "ArrowRight", false)).toBe("be");
    expect(moveCorner("be", "ArrowLeft", false)).toBe("bs");
    expect(moveCorner("ts", "ArrowUp", false)).toBe("ts");
    expect(moveCorner("bs", "Enter", false)).toBeNull();
  });

  it("follows the screen, not the text, in a right-to-left page", () => {
    // Bottom start is bottom-right in Arabic: left goes to the end.
    expect(moveCorner("bs", "ArrowLeft", true)).toBe("be");
    expect(moveCorner("be", "ArrowRight", true)).toBe("bs");
  });
});

describe("isDemoCorner / loginErrorKey", () => {
  it("accepts only the four corners (a stored value may be anything)", () => {
    for (const corner of DEMO_CORNERS) expect(isDemoCorner(corner)).toBe(true);
    expect(isDemoCorner("bl")).toBe(false);
    expect(isDemoCorner(null)).toBe(false);
  });

  it("keeps the codes the box has words for, anything else is unknown", () => {
    for (const code of LOGIN_ERROR_CODES) expect(loginErrorKey(code)).toBe(code);
    expect(loginErrorKey("internal_error")).toBe("unknown");
  });
});
