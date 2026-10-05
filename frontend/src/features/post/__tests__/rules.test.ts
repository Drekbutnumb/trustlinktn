import { describe, expect, it } from "vitest";

import { agoOf, isMeToo, looksForeign, peopleOf, tagsOf } from "../rules";

const NOW = Date.parse("2026-10-05T12:00:00Z");

describe("agoOf", () => {
  it("reads minutes, hours, days, then a date", () => {
    expect(agoOf("2026-10-05T11:59:40Z", NOW)).toEqual({ key: "now" });
    expect(agoOf("2026-10-05T11:25:00Z", NOW)).toEqual({ key: "minutes", values: { n: 35 } });
    expect(agoOf("2026-10-05T09:00:00Z", NOW)).toEqual({ key: "hours", values: { n: 3 } });
    expect(agoOf("2026-10-03T12:00:00Z", NOW)).toEqual({ key: "days", values: { n: 2 } });
    expect(agoOf("2026-09-01T12:00:00Z", NOW).key).toBe("date");
  });
});

describe("tagsOf", () => {
  const base = {
    authorId: "u1",
    authorName: "@amira",
    postAuthorId: "u1",
    animateurs: ["ines"],
    disputeSide: null,
    isStore: false,
    accepted: false,
    pinned: false,
  };

  it("marks the post's author and the animateur", () => {
    expect(tagsOf(base)).toEqual(["author"]);
    expect(tagsOf({ ...base, authorId: "u2", authorName: "@ines" })).toEqual(["animateur"]);
  });

  it("marks the store's pinned reply and an accepted answer", () => {
    expect(tagsOf({ ...base, authorId: null, disputeSide: "store", pinned: true })).toEqual([
      "pinned",
      "store",
    ]);
    expect(tagsOf({ ...base, authorId: "u3", accepted: true })).toEqual(["accepted"]);
  });

  it("the buyer side is said only for the post's author", () => {
    expect(tagsOf({ ...base, disputeSide: "reporter" })).toEqual(["reporter"]);
  });
});

describe("words", () => {
  it("finds a 'moi aussi' in French and Derja", () => {
    expect(isMeToo("Moi aussi, robe reçue plus foncée.")).toBe(true);
    expect(isMeToo("Ena zeda sratli m3ahom")).toBe(true);
    expect(isMeToo("Commandé une veste en L le mois dernier.")).toBe(false);
  });

  it("offers a translation for Arabizi and Arabic, not for French", () => {
    expect(looksForeign("Ena zeda sratli m3ahom, el couleur mouch kif el taswira.", "fr")).toBe(
      true,
    );
    expect(looksForeign("حتى أنا صارتلي", "fr")).toBe(true);
    expect(looksForeign("Moi aussi, robe reçue plus foncée.", "fr")).toBe(false);
    expect(looksForeign("Moi aussi.", "ar")).toBe(true);
  });

  it("counts people once", () => {
    expect(peopleOf("@amira", ["@salma", "@amira", "@karim", "@salma"])).toBe(3);
  });
});
