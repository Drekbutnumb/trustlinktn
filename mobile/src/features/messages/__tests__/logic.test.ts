import type { StreamItem } from "../web/api";
import {
  canSendDraft,
  composerHeight,
  guardsOf,
  linesOf,
  kindTone,
  mergeStream,
  partySeed,
  reportHint,
  reportReady,
  streamRows,
  tintOf,
  TINTS,
  whenOf,
} from "../logic";
import { fillReply, hasPhone, initials, looksPayFirst, otherName, railOf, stepState, withDays } from "../web/rules";

const msg = (id: string, at: string, mine = false): StreamItem => ({
  type: "message",
  id,
  side: mine ? "buyer" : "store",
  mine,
  body: `message ${id}`,
  photo: null,
  at,
  masked: false,
  pay_first: false,
  seen: false,
  removed: false,
});
const evt = (status: string, at: string): StreamItem => ({
  type: "event",
  status,
  status_name: { fr: status, ar: status, en: status },
  at,
});

describe("the website's rules, shared", () => {
  it("follows an order on the rail", () => {
    expect(railOf("pending_confirmation", false)).toBe(0);
    expect(railOf("delivered", true)).toBe(4);
    expect(railOf("cancelled", false)).toBe(-1);
    expect([0, 1, 2, 3, 4].map((i) => stepState(2, i))).toEqual([2, 2, 1, 0, 0]);
  });

  it("cuts the stream into Tunisian days", () => {
    const out = withDays([
      { type: "event", at: "2026-09-30T17:12:00Z" },
      { type: "message", at: "2026-09-30T23:30:00Z" }, // already 1 October in Tunis
    ]);
    expect(out.map((x) => x.kind)).toEqual(["day", "item", "day", "item"]);
  });

  it("sees numbers and pay-first words, fills ready replies, names the other side", () => {
    expect(hasPhone("appelez le 20 123 418")).toBe(true);
    expect(looksPayFirst("Envoyez 30 DT par D17")).toBe(true);
    expect(fillReply("Bonjour {pseudo}, {commande}", { pseudo: "@amira", commande: "ORD-1" })).toBe(
      "Bonjour @amira, ORD-1",
    );
    expect(initials("Chic Store")).toBe("CS");
    expect(otherName({ kind: "buyer", name: "amira" })).toBe("@amira");
    expect(otherName({ kind: "store", name: "Chic Store" })).toBe("Chic Store");
    expect(otherName({ kind: "buyer", name: null })).toBeNull();
  });
});

describe("the list row", () => {
  const now = Date.parse("2026-10-16T10:00:00Z");

  it("says the time today, hier, a weekday this week, else the date", () => {
    expect(whenOf("2026-10-16T08:00:00Z", now).kind).toBe("time");
    expect(whenOf("2026-10-15T08:00:00Z", now).kind).toBe("yesterday");
    expect(whenOf("2026-10-12T08:00:00Z", now).kind).toBe("weekday");
    expect(whenOf("2026-09-01T08:00:00Z", now).kind).toBe("date");
  });

  it("keeps one tint per store and colours the kind", () => {
    expect(TINTS).toContain(tintOf("store-1"));
    expect(tintOf("store-1")).toBe(tintOf("store-1"));
    expect(partySeed({ profile_id: "p1", slug: "s", name: "n" }, "x")).toBe("p1");
    expect(partySeed({ name: null }, "x")).toBe("x");
    expect(kindTone("order")).toBe("stepBlue");
    expect(kindTone("question")).toBe("stepAmber");
  });
});

describe("the composer", () => {
  it("shows the hints the website shows", () => {
    expect(guardsOf("taille 38", false, false)).toEqual([]);
    expect(guardsOf("appelez le 20 123 418", false, false).map((g) => g.key)).toEqual(["guardNumberBuyer"]);
    expect(guardsOf("payez par D17 au 20 123 418", true, true).map((g) => g.key)).toEqual([
      "guardLabel",
      "guardNumberStore",
      "guardPayFirst",
    ]);
    // a buyer writing "D17" gets no pay-first hint: the warning is about a store asking
    expect(guardsOf("D17 ?", false, false)).toEqual([]);
  });

  it("sends words or a photo, never a label word, never twice", () => {
    expect(canSendDraft("  ", false, false, false)).toBe(false);
    expect(canSendDraft("", true, false, false)).toBe(true);
    expect(canSendDraft("bonjour", false, true, false)).toBe(false);
    expect(canSendDraft("bonjour", false, false, true)).toBe(false);
  });

  it("grows the box between one line and six", () => {
    expect(composerHeight(10)).toBe(44);
    expect(composerHeight(60)).toBe(80);
    expect(composerHeight(400)).toBe(132);
  });
});

describe("the flow", () => {
  it("merges older pages without doubles and puts a day chip before each day", () => {
    const older = [msg("a", "2026-10-14T09:00:00Z"), msg("b", "2026-10-15T09:00:00Z")];
    const latest = [msg("b", "2026-10-15T09:00:00Z"), evt("shipped", "2026-10-15T10:00:00Z"), msg("c", "2026-10-15T11:00:00Z", true)];
    const merged = mergeStream(older, latest);
    expect(merged.map((x) => (x.type === "message" ? x.id : x.status))).toEqual(["a", "b", "shipped", "c"]);
    const rows = streamRows(merged);
    expect(rows.map((r) => r.kind)).toEqual(["day", "message", "day", "message", "event", "message"]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });
});

describe("the report of a message", () => {
  const base = { reason: "pay_first", text: "La boutique demande un virement avant.", textBad: false, proofRequired: false, proofs: 0 };

  it("needs a reason, a sentence, no label word, and a proof only when the subject asks", () => {
    expect(reportReady(base)).toBe(true);
    expect(reportHint(base)).toBe("ok4");
    expect(reportHint({ ...base, reason: null })).toBe("s3");
    expect(reportHint({ ...base, text: "trop court" })).toBe("short");
    expect(reportHint({ ...base, textBad: true })).toBe("bad");
    expect(reportReady({ ...base, proofRequired: true })).toBe(false);
    expect(reportHint({ ...base, proofRequired: true })).toBe("proof");
    expect(reportReady({ ...base, proofRequired: true, proofs: 1 })).toBe(true);
  });
});

describe("the box in the browser preview", () => {
  it("counts the lines a draft takes", () => {
    expect(linesOf("", 30)).toBe(1);
    expect(linesOf("a".repeat(31), 30)).toBe(2);
    expect(linesOf("un\ndeux\n", 30)).toBe(3);
  });
});
