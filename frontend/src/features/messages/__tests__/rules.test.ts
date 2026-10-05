import { describe, expect, it } from "vitest";

import {
  fillReply,
  hasPhone,
  initials,
  looksPayFirst,
  railOf,
  stepState,
  withDays,
} from "../rules";

describe("the rail", () => {
  it("follows the order's state, then the buyer's word", () => {
    expect(railOf("pending_confirmation", false)).toBe(0);
    expect(railOf("shipped", false)).toBe(2);
    expect(railOf("delivered", false)).toBe(3);
    expect(railOf("delivered", true)).toBe(4);
    expect(railOf("cancelled", false)).toBe(-1);
  });

  it("marks steps done, current, to come", () => {
    expect([0, 1, 2, 3, 4].map((i) => stepState(2, i))).toEqual([2, 2, 1, 0, 0]);
    expect(stepState(-1, 0)).toBe(0);
  });
});

describe("the stream", () => {
  it("puts a day chip before the first item of each Tunisian day", () => {
    const out = withDays([
      { type: "event", at: "2026-09-30T17:12:00Z" },
      { type: "message", at: "2026-09-30T17:14:00Z" },
      { type: "message", at: "2026-10-01T07:30:00Z" },
    ]);
    expect(out.map((x) => x.kind)).toEqual(["day", "item", "item", "day", "item"]);
  });
});

describe("the composer's hints", () => {
  it("sees a phone number that will be masked", () => {
    expect(hasPhone("appelez le 20 123 418")).toBe(true);
    expect(hasPhone("+216 98-765-432")).toBe(true);
    expect(hasPhone("taille 38, 2 pièces")).toBe(false);
  });

  it("sees a store asking to be paid first", () => {
    expect(looksPayFirst("Envoyez 30 DT par D17 avant l'envoi")).toBe(true);
    expect(looksPayFirst("Envoi sous 24 h")).toBe(false);
  });

  it("fills a ready reply's variables", () => {
    expect(
      fillReply("Bonjour {pseudo}, la commande {commande} part {jour}.", {
        pseudo: "@amira",
        commande: "ORD-9VUFC8",
        jour: "jeudi",
      }),
    ).toBe("Bonjour @amira, la commande ORD-9VUFC8 part jeudi.");
    expect(fillReply("Bonjour {pseudo} !", {})).toBe("Bonjour !");
  });

  it("makes avatar initials", () => {
    expect(initials("Chic Store")).toBe("CS");
    expect(initials("@amira")).toBe("A");
    expect(initials(null)).toBe("?");
  });
});
