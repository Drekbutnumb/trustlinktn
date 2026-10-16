import { describe, expect, it } from "vitest";

import {
  actionOf,
  ageTone,
  allowedKinds,
  appealRows,
  appealsBySanction,
  auditFacts,
  auditKey,
  auditKind,
  claimRows,
  claimsOpen,
  claimsTotal,
  credibilityTone,
  filterSanctions,
  initialsOf,
  isInactive,
  isUuid,
  keyOf,
  matchRow,
  parseRecent,
  partOf,
  pushRecent,
  RECENT_MAX,
  reasonOk,
  sanctionCounts,
  sanctionPermission,
  sanctionState,
  SHORTCUTS,
  shortId,
  stepIndex,
  storeLapsed,
  storeLinks,
  strikesTone,
  type AccountStore,
  type RecentAccount,
  type Sanction,
  type StaffAppeal,
} from "../data";

const NOW = Date.parse("2026-10-07T12:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const ID = "01a1146f-31d0-7978-9a59-17b5d09b5266";
const ID2 = "01a1146f-3200-701a-9bde-fb9f63fb2989";

function sanction(over: Partial<Sanction> = {}): Sanction {
  return {
    id: "s1",
    kind: "filing_suspended",
    source: "staff",
    reason: "facts",
    starts_at: iso(NOW - 2 * DAY),
    ends_at: iso(NOW + 5 * DAY),
    lifted_at: null,
    lift_reason: null,
    ...over,
  };
}

describe("parts", () => {
  it("keeps a part a viewer may open, else the first", () => {
    expect(partOf("sanctions", false)).toBe("sanctions");
    expect(partOf("history", true)).toBe("history");
    expect(partOf("history", false)).toBe("facts");
    expect(partOf("nope", true)).toBe("facts");
    expect(partOf(null, false)).toBe("facts");
  });
});

describe("sanctions", () => {
  it("reads the state like the backend's is_active", () => {
    expect(sanctionState(sanction(), NOW)).toBe("active");
    expect(sanctionState(sanction({ ends_at: null }), NOW)).toBe("active");
    expect(sanctionState(sanction({ ends_at: iso(NOW - DAY) }), NOW)).toBe("ended");
    expect(sanctionState(sanction({ lifted_at: iso(NOW - DAY) }), NOW)).toBe("lifted");
    expect(sanctionState(sanction({ starts_at: iso(NOW + DAY) }), NOW)).toBe("scheduled");
  });

  it("filters and counts by state", () => {
    const list = [
      sanction({ id: "a" }),
      sanction({ id: "b", lifted_at: iso(NOW) }),
      sanction({ id: "c", ends_at: iso(NOW - DAY) }),
    ];
    expect(filterSanctions(list, "active", NOW).map((s) => s.id)).toEqual(["a"]);
    expect(filterSanctions(list, "ended", NOW).map((s) => s.id)).toEqual(["b", "c"]);
    expect(sanctionCounts(list, NOW)).toEqual({ all: 3, active: 1, ended: 2 });
  });

  it("mirrors who may give which kind", () => {
    const mod = { id: "m", role: "moderator" };
    const admin = { id: "a", role: "admin" };
    const member = { id: "u", role: "user" };
    const staff = { id: "s", role: "moderator" };
    expect(sanctionPermission(mod, member, "filing_suspended")).toBe("ok");
    expect(sanctionPermission(mod, member, "account_suspended")).toBe("adminOnly");
    expect(sanctionPermission(mod, staff, "filing_suspended")).toBe("adminOnly");
    expect(sanctionPermission(mod, mod, "filing_suspended")).toBe("self");
    expect(sanctionPermission(admin, staff, "account_suspended")).toBe("ok");
    expect(allowedKinds(mod, member)).toEqual(["filing_suspended", "lookups_suspended"]);
    expect(allowedKinds(admin, member)).toEqual([
      "filing_suspended",
      "lookups_suspended",
      "account_suspended",
    ]);
    expect(allowedKinds(mod, staff)).toEqual([]);
    expect(allowedKinds(admin, admin)).toEqual([]);
  });

  it("accepts a reason of 5 to 1000 characters once trimmed", () => {
    expect(reasonOk("   abc  ")).toBe(false);
    expect(reasonOk("abcde")).toBe(true);
    expect(reasonOk("x".repeat(1001))).toBe(false);
  });
});

describe("claims and tones", () => {
  it("orders claims by the life of a dispute, unknown statuses last", () => {
    const filed = { unanswered: 1, awaiting_response: 2, odd: 3, disputed: 0 };
    expect(claimRows(filed)).toEqual([
      { status: "awaiting_response", n: 2 },
      { status: "unanswered", n: 1 },
      { status: "odd", n: 3 },
    ]);
    expect(claimsTotal(filed)).toBe(6);
    expect(claimsOpen(filed)).toBe(2);
  });

  it("colours credibility, strikes and waiting time at the thresholds", () => {
    expect(credibilityTone(0.2)).toBe("red");
    expect(credibilityTone(0.4)).toBe("warn");
    expect(credibilityTone(0.5)).toBe("normal");
    expect(strikesTone(0)).toBe("normal");
    expect(strikesTone(1)).toBe("warn");
    expect(strikesTone(3)).toBe("red");
    expect(ageTone(iso(NOW - 2 * 3_600_000), NOW)).toBe("normal");
    expect(ageTone(iso(NOW - 30 * 3_600_000), NOW)).toBe("warn");
    expect(ageTone(iso(NOW - 80 * 3_600_000), NOW)).toBe("red");
    expect(isInactive(null, NOW)).toBe(true);
    expect(isInactive(iso(NOW - 10 * DAY), NOW)).toBe(false);
    expect(isInactive(iso(NOW - 100 * DAY), NOW)).toBe(true);
  });
});

describe("stores", () => {
  const social: AccountStore = {
    platform: "instagram",
    handle: "chic.store.demo",
    url: "https://www.instagram.com/chic.store.demo/",
    valid_until: iso(NOW + DAY),
    verification_kind: "social",
  };
  const native: AccountStore = {
    platform: "trustlinktn",
    handle: "jasmin-deco",
    url: "https://trustlink.tn/stores/jasmin-deco",
    valid_until: null,
    verification_kind: "native",
  };

  it("links a store born here to its page, another to its page elsewhere and its scan", () => {
    expect(storeLinks(native)).toEqual({
      page: "/stores/jasmin-deco",
      external: null,
      check: null,
    });
    const links = storeLinks(social);
    expect(links.page).toBeNull();
    expect(links.external).toBe(social.url);
    expect(links.check).toBe(`/check?q=${encodeURIComponent(social.url)}`);
  });

  it("says when a verification lapsed", () => {
    expect(storeLapsed(social, NOW)).toBe(false);
    expect(storeLapsed({ ...social, valid_until: iso(NOW - DAY) }, NOW)).toBe(true);
    expect(storeLapsed(native, NOW)).toBe(false);
  });
});

describe("audit history", () => {
  it("names the actions about an account and their kind", () => {
    expect(auditKey("sanction.impose.filing_suspended")).toBe("impose");
    expect(auditKey("sanction.lift.account_suspended")).toBe("lift");
    expect(auditKey("sanction.expired.account_suspended")).toBe("expired");
    expect(auditKey("user.reveal_phone")).toBe("reveal");
    expect(auditKey("user.set_role")).toBe("role");
    expect(auditKey("user.free_phone")).toBe("freePhone");
    expect(auditKey("setting.set")).toBeNull();
    expect(auditKind("sanction.lift.lookups_suspended")).toBe("lookups_suspended");
    expect(auditKind("user.set_role")).toBeNull();
  });

  it("keeps only the facts of a detail", () => {
    expect(auditFacts({ reason: "r", days: 3, sanction_id: "x", extra: { a: 1 } })).toEqual({
      reason: "r",
      from: null,
      to: null,
      days: 3,
      sessions: null,
      sanctionId: "x",
    });
    expect(auditFacts({ from: "user", to: "moderator" }).to).toBe("moderator");
    expect(auditFacts(null).reason).toBeNull();
  });
});

describe("recent accounts", () => {
  const row = (id: string, at: number): RecentAccount => ({
    id,
    name: "chic.shop",
    role: "user",
    status: "active",
    at,
  });

  it("puts the newest first, once, up to the maximum", () => {
    const list = pushRecent([row(ID, 1), row(ID2, 2)], row(ID, 3));
    expect(list.map((r) => [r.id, r.at])).toEqual([
      [ID, 3],
      [ID2, 2],
    ]);
    let many: RecentAccount[] = [];
    for (let i = 0; i < RECENT_MAX + 5; i++)
      many = pushRecent(many, row(`01a1146f-31d0-7978-9a59-${String(i).padStart(12, "0")}`, i));
    expect(many).toHaveLength(RECENT_MAX);
  });

  it("drops what is not a row from storage", () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent("not json")).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    const raw = JSON.stringify([row(ID, 1), { id: "x", at: 1 }, { ...row(ID2, 2), name: 4 }]);
    expect(parseRecent(raw)).toEqual([row(ID, 1), { ...row(ID2, 2), name: null }]);
  });
});

describe("appeals", () => {
  const appeal = (over: Partial<StaffAppeal>): StaffAppeal => ({
    id: "ap1",
    target_type: "sanction",
    target_id: "s1",
    text: "t",
    status: "open",
    decision_reason: null,
    created_at: iso(NOW - DAY),
    decided_at: null,
    appellant_id: ID,
    context: { kind: "filing_suspended" },
    decision_current: true,
    ...over,
  });

  it("lists one row per appellant, oldest first, sanction appeals only", () => {
    const rows = appealRows([
      appeal({ id: "new", created_at: iso(NOW - 3_600_000), appellant_id: ID2 }),
      appeal({ id: "old" }),
      appeal({ id: "again", created_at: iso(NOW) }),
      appeal({ id: "claim", target_type: "claim_outcome", appellant_id: "z" }),
      appeal({ id: "done", status: "upheld", appellant_id: "y" }),
    ]);
    expect(rows.map((r) => [r.id, r.appealId, r.kind])).toEqual([
      [ID, "old", "filing_suspended"],
      [ID2, "new", "filing_suspended"],
    ]);
  });

  it("maps each sanction of the account to its open appeal", () => {
    expect(
      appealsBySanction(
        [appeal({}), appeal({ id: "other", appellant_id: ID2, target_id: "s2" })],
        ID,
      ),
    ).toEqual({ s1: "ap1" });
  });
});

describe("list, keys and ids", () => {
  it("searches by name or id", () => {
    expect(matchRow({ id: ID, name: "Chic.Shop" }, "chic")).toBe(true);
    expect(matchRow({ id: ID, name: null }, "31d0")).toBe(true);
    expect(matchRow({ id: ID, name: "x" }, "zzz")).toBe(false);
    expect(matchRow({ id: ID }, "  ")).toBe(true);
  });

  it("moves inside the list with J / K", () => {
    expect(stepIndex(-1, 1, 3)).toBe(0);
    expect(stepIndex(-1, -1, 3)).toBe(2);
    expect(stepIndex(2, 1, 3)).toBe(2);
    expect(stepIndex(0, -1, 3)).toBe(0);
    expect(stepIndex(0, 1, 0)).toBe(-1);
  });

  it("has one action per key", () => {
    expect(new Set(SHORTCUTS.map((s) => s.key)).size).toBe(SHORTCUTS.length);
    expect(actionOf("S")).toBe("sanction");
    expect(actionOf("Enter")).toBe("open");
    // R and ? belong to the toolbar of every moderator page
    expect(actionOf("?")).toBeNull();
    expect(actionOf("r")).toBeNull();
    expect(keyOf("role")).toBe("m");
    expect(actionOf("x")).toBeNull();
    expect(keyOf("reveal")).toBe("p");
  });

  it("checks and shortens ids, builds initials", () => {
    expect(isUuid(ID)).toBe(true);
    expect(isUuid(` ${ID} `)).toBe(true);
    expect(isUuid("01a1146f")).toBe(false);
    expect(shortId(ID)).toBe("d09b5266");
    expect(initialsOf("chic.shop", ID)).toBe("CS");
    expect(initialsOf("@amira", ID)).toBe("AM");
    expect(initialsOf(null, ID)).toBe("01");
  });
});
