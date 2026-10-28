import { describe, expect, it } from "vitest";

import {
  currentSection,
  initialOf,
  isBarePath,
  maskEmail,
  NAV_GROUPS,
  navGroupsFor,
  rankOf,
  sectionVisible,
  staffMayOpen,
  staffNameOf,
} from "../console-data";
import { isAdminSection, MOD_SECTIONS } from "../sections";

describe("ranks", () => {
  it("reads the two staff ranks and nothing else", () => {
    expect(rankOf("admin")).toBe("admin");
    expect(rankOf("moderator")).toBe("moderator");
    expect(rankOf("user")).toBeNull();
    expect(rankOf(null)).toBeNull();
  });
});

describe("the sidebar groups", () => {
  it("names every section once, the home apart", () => {
    const listed = NAV_GROUPS.flatMap((g) => g.sections);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed, "overview"].sort()).toEqual(MOD_SECTIONS.map((s) => s.id).sort());
  });
  it("hides the administration group from a moderator", () => {
    expect(navGroupsFor("admin").map((g) => g.id)).toEqual(["decide", "members", "commerce", "admin"]);
    expect(navGroupsFor("moderator").map((g) => g.id)).toEqual(["decide", "members", "commerce"]);
    expect(navGroupsFor(null).some((g) => g.adminOnly)).toBe(false);
  });
  it("keeps the admin-only sections together", () => {
    const admin = NAV_GROUPS.find((g) => g.id === "admin")!;
    expect(admin.sections.every(isAdminSection)).toBe(true);
    expect(sectionVisible("staff", "moderator")).toBe(false);
    expect(sectionVisible("staff", "admin")).toBe(true);
    expect(sectionVisible("claims", "moderator")).toBe(true);
  });
});

describe("currentSection", () => {
  it("lights the home only on the console's root", () => {
    expect(currentSection("/moderation")).toBe("overview");
    expect(currentSection("/moderation/")).toBe("overview");
    expect(currentSection("/moderation/access")).toBeNull();
  });
  it("lights a section on its page and its cases", () => {
    expect(currentSection("/moderation/claims")).toBe("claims");
    expect(currentSection("/moderation/claims/abc")).toBe("claims");
    expect(currentSection("/moderation/buyer-reports")).toBe("buyerReports");
    expect(currentSection("/moderation/staff")).toBe("staff");
  });
});

describe("a staff account in the user app", () => {
  it("may open the public pages a case needs", () => {
    expect(staffMayOpen("/stores/chic-store")).toBe(true);
    expect(staffMayOpen("/disputes/TL-2026-0001")).toBe(true);
    expect(staffMayOpen("/posts/01a")).toBe(true);
    expect(staffMayOpen("/profile/amira")).toBe(true);
    expect(staffMayOpen("/products/01b/")).toBe(true);
  });
  it("is sent back to the console from every other page", () => {
    expect(staffMayOpen("/home")).toBe(false);
    expect(staffMayOpen("/disputes")).toBe(false);
    expect(staffMayOpen("/disputes/new")).toBe(false);
    expect(staffMayOpen("/stores")).toBe(false);
    expect(staffMayOpen("/settings/account")).toBe(false);
    expect(staffMayOpen("/")).toBe(false);
  });
});

describe("the console's bare pages", () => {
  it("is the sign-in page only", () => {
    expect(isBarePath("/moderation/sign-in")).toBe(true);
    expect(isBarePath("/moderation/sign-in/")).toBe(true);
    expect(isBarePath("/moderation")).toBe(false);
    expect(isBarePath("/moderation/access")).toBe(false);
  });
});

describe("names", () => {
  it("prefers the display name, then the nickname, then the e-mail", () => {
    expect(staffNameOf({ display_name: "Sana", nickname: "sana.team", email: "s@t.tn" })).toBe("Sana");
    expect(staffNameOf({ display_name: " ", nickname: "sana.team", email: "s@t.tn" })).toBe("@sana.team");
    expect(staffNameOf({ display_name: null, nickname: null, email: "s@t.tn" })).toBe("s@t.tn");
    expect(staffNameOf(null)).toBe("");
  });
  it("takes one upper-case initial", () => {
    expect(initialOf("sana")).toBe("S");
    expect(initialOf("@hedi")).toBe("H");
    expect(initialOf("")).toBe("");
  });
  it("masks an e-mail's local part", () => {
    expect(maskEmail("sana.team@demo.tn")).toBe("sa•••••••@demo.tn");
    expect(maskEmail("a@b.tn")).toBe("a••@b.tn");
    expect(maskEmail("nope")).toBe("nope");
  });
});
