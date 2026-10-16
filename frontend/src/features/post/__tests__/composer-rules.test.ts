import { describe, expect, it } from "vitest";

import {
  citableNames,
  isBlocked,
  limitState,
  mentionPieces,
  refusedWords,
  type LimitsIn,
} from "../rules";

const limits = (over: Partial<LimitsIn> = {}): LimitsIn => ({
  can_post: true,
  can_comment: true,
  reason: null,
  paused_until: null,
  new_account: false,
  new_account_until: null,
  actions: [
    { action: "post", per_day: 5, used_day: 2, allowed: true, retry_after_seconds: null },
    { action: "comment", per_day: null, used_day: 0, allowed: true, retry_after_seconds: null },
  ],
  ...over,
});

describe("limitState", () => {
  it("says what is left today, and nothing for an action without a daily limit", () => {
    expect(limitState(limits(), "post")).toEqual({ kind: "ok", left: 3, newUntil: null });
    expect(limitState(limits(), "comment")).toEqual({ kind: "ok", left: null, newUntil: null });
  });

  it("a posting pause wins and blocks sending", () => {
    const s = limitState(
      limits({ can_post: false, paused_until: "2026-10-20T10:00:00Z", reason: "posting_paused" }),
      "post",
    );
    expect(s).toEqual({ kind: "paused", until: "2026-10-20T10:00:00Z" });
    expect(isBlocked(s)).toBe(true);
  });

  it("over the limit: how many minutes to wait", () => {
    const s = limitState(
      limits({
        can_post: false,
        reason: "rate_limited",
        actions: [
          { action: "post", per_day: 5, used_day: 5, allowed: false, retry_after_seconds: 125 },
        ],
      }),
      "post",
    );
    expect(s).toEqual({ kind: "rate", minutes: 3 });
  });

  it("a suspended account is said as such", () => {
    expect(limitState(limits({ reason: "account_suspended", can_post: false }), "post")).toEqual({
      kind: "suspended",
    });
  });

  it("a new account carries its date", () => {
    expect(
      limitState(limits({ new_account: true, new_account_until: "2026-10-30T00:00:00Z" }), "post"),
    ).toEqual({ kind: "ok", left: 3, newUntil: "2026-10-30T00:00:00Z" });
    expect(isBlocked(null)).toBe(false);
  });
});

describe("refusedWords", () => {
  it("lists the label words, then what the spans cover, once each", () => {
    const text = "Appelez le 22 123 456, vendeur malhonnête";
    const start = text.indexOf("22");
    expect(
      refusedWords(
        {
          label_words: ["malhonnête"],
          spans: [
            { start, end: start + 10 },
            { start: 0, end: 0 },
          ],
        },
        text,
      ),
    ).toEqual(["malhonnête", "22 123 456"]);
  });
});

describe("mentionPieces", () => {
  it("links only the nicknames the server recognised", () => {
    expect(mentionPieces("Merci @salma et @inconnu.", ["salma"])).toEqual([
      { kind: "text", text: "Merci " },
      { kind: "member", nickname: "salma" },
      { kind: "text", text: " et @inconnu." },
    ]);
  });

  it("keeps a trailing dot out of the nickname and ignores e-mails", () => {
    expect(mentionPieces("Vu par @karim. Écrire à a@karim.tn", ["@Karim"])).toEqual([
      { kind: "text", text: "Vu par " },
      { kind: "member", nickname: "karim" },
      { kind: "text", text: ". Écrire à a@karim.tn" },
    ]);
  });

  it("plain text when nobody is mentioned", () => {
    expect(mentionPieces("Bonjour", [])).toEqual([{ kind: "text", text: "Bonjour" }]);
    expect(mentionPieces("", [])).toEqual([]);
  });
});

describe("citableNames", () => {
  it("only names already on the page, never the writer, once each, no spaces", () => {
    expect(
      citableNames(["@amira", "salma", "Amira", null, "Chic Store", "chic.store"], "@salma"),
    ).toEqual(["amira", "chic.store"]);
  });
});
