import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import {
  AGE,
  asView,
  assignable,
  closingStatus,
  countFor,
  hoursBetween,
  isOpenStatus,
  keyLabel,
  matchesQuery,
  moveCursor,
  nameIn,
  nextOpenId,
  READY_REPLIES,
  safeHttp,
  SHORTCUTS,
  shortcutFor,
  shortId,
  STAFF_ROLES,
  systemNoteKey,
  targetLook,
  toneOf,
  VIEWS,
} from "../data";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-10-07T12:00:00Z");
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * HOUR).toISOString();

const STATUSES = [
  { code: "received", open: true },
  { code: "in_progress", open: true },
  { code: "handled", open: false },
];

describe("views", () => {
  it("keeps a known part and falls back to the whole queue", () => {
    expect(asView("mine")).toBe("mine");
    expect(asView("nope")).toBe("queue");
    expect(asView(null)).toBe("queue");
  });

  it("maps every part to the API's assigned filter", () => {
    expect(VIEWS.map((v) => v.assigned)).toEqual([null, "me", "none"]);
  });
});

describe("toneOf", () => {
  const row = (o: Partial<Parameters<typeof toneOf>[0]>) => ({
    overdue: false,
    first_answer_at: null,
    created_at: iso(2),
    due_at: iso(-46),
    ...o,
  });

  it("is done when the status is closed", () => {
    expect(toneOf(row({ overdue: true }), false, NOW)).toBe("done");
  });

  it("is red when the API says overdue", () => {
    expect(toneOf(row({ overdue: true }), true, NOW)).toBe("red");
  });

  it("turns amber after the waiting threshold or close to the due time", () => {
    expect(toneOf(row({ created_at: iso(AGE.warnAfterHours + 1) }), true, NOW)).toBe("warn");
    expect(toneOf(row({ due_at: iso(-(AGE.warnBeforeDueHours - 1)) }), true, NOW)).toBe("warn");
  });

  it("stays calm when young or already answered", () => {
    expect(toneOf(row({}), true, NOW)).toBe("calm");
    expect(toneOf(row({ created_at: iso(40), first_answer_at: iso(39) }), true, NOW)).toBe("calm");
  });
});

describe("counts and statuses", () => {
  const counts = { open: 2, received: 0, in_progress: 2, handled: 4, overdue: 0 };
  const codes = STATUSES.map((s) => s.code);

  it("reads a status count and sums the statuses for 'all'", () => {
    expect(countFor(counts, "open", codes)).toBe(2);
    expect(countFor(counts, "handled", codes)).toBe(4);
    expect(countFor(counts, "all", codes)).toBe(6);
  });

  it("gives nothing when the API has no number (never invents one)", () => {
    expect(countFor(counts, "archived", codes)).toBeUndefined();
    expect(countFor(null, "open", codes)).toBeUndefined();
    expect(countFor({}, "all", codes)).toBeUndefined();
  });

  it("knows open and closing statuses from the reference", () => {
    expect(isOpenStatus("in_progress", STATUSES)).toBe(true);
    expect(isOpenStatus("handled", STATUSES)).toBe(false);
    expect(isOpenStatus("unknown", STATUSES)).toBe(true);
    expect(closingStatus(STATUSES)).toBe("handled");
    expect(closingStatus([])).toBeNull();
  });
});

describe("moving through the queue", () => {
  const items = [
    { id: "a", open: true },
    { id: "b", open: false },
    { id: "c", open: true },
    { id: "d", open: true },
  ];
  const open = (i: { open: boolean }) => i.open;

  it("opens the next open case below, skipping closed ones", () => {
    expect(nextOpenId(items, "a", open)).toBe("c");
    expect(nextOpenId(items, "c", open)).toBe("d");
  });

  it("wraps to the first open one above, else nothing", () => {
    expect(nextOpenId(items, "d", open)).toBe("a");
    expect(nextOpenId([{ id: "a", open: true }], "a", open)).toBeNull();
    expect(nextOpenId(items, null, open)).toBe("a");
  });

  it("moves the highlight with J / K, clamped", () => {
    const ids = items.map((i) => i.id);
    expect(moveCursor(ids, null, 1)).toBe("a");
    expect(moveCursor(ids, "a", 1)).toBe("b");
    expect(moveCursor(ids, "d", 1)).toBe("d");
    expect(moveCursor(ids, "a", -1)).toBe("a");
    expect(moveCursor([], "a", 1)).toBeNull();
  });
});

describe("search in the loaded rows", () => {
  const row = {
    number: "T-2038",
    target_label: "Mode Sfax",
    author: { nickname: "amira" },
    assigned_to: null,
    subject_name: { fr: "Une boutique", ar: "متجر", en: "A store" },
    reason_name: { fr: "Paiement avant la livraison", ar: "الدفع", en: "Pay first" },
  };

  it("finds by number, nickname (with or without @), target, subject and reason", () => {
    expect(matchesQuery(row, "t-2038", "fr")).toBe(true);
    expect(matchesQuery(row, "@amira", "fr")).toBe(true);
    expect(matchesQuery(row, "sfax", "fr")).toBe(true);
    expect(matchesQuery(row, "متجر", "ar")).toBe(true);
    expect(matchesQuery(row, "pay first", "en")).toBe(true);
    expect(matchesQuery(row, "", "fr")).toBe(true);
    expect(matchesQuery(row, "colis", "fr")).toBe(false);
  });

  it("names a lookup row in the page's language, French when missing", () => {
    expect(nameIn({ fr: "Reçu", ar: "", en: "Received" }, "ar")).toBe("Reçu");
    expect(nameIn(null, "fr")).toBe("");
  });
});

describe("small facts", () => {
  it("offers the team without me, who has the ticket and who wrote it, in the API's order", () => {
    const staff = [
      { id: "1", nickname: "anis.mod", role: "moderator" },
      { id: "2", nickname: "sana.team", role: "admin" },
      { id: "me", nickname: "me", role: "moderator" },
      { id: "3", nickname: "walid.mod", role: "moderator" },
      { id: "4", nickname: "yosra.mod", role: "moderator" },
    ];
    const ids = assignable(staff, { meId: "me", assigneeId: "3", authorId: "4" }).map((p) => p.id);
    expect(ids).toEqual(["1", "2"]);
    expect(assignable(staff, { meId: null }).length).toBe(5);
    const roles = (fr.modTickets.assignDialog as { role: Record<string, string> }).role;
    for (const role of STAFF_ROLES) expect(roles[role], role).toBeTruthy();
  });

  it("words the platform's own notes of the history by their code", () => {
    expect(systemNoteKey("first_answer")).toBe("firstAnswer");
    expect(systemNoteKey(null)).toBeNull();
    expect(systemNoteKey("something_new")).toBeNull();
    // the moderator's words are never read as a code
    expect(systemNoteKey("first answer")).toBeNull();
  });

  it("shortens ids, measures hours, checks links", () => {
    // UUIDv7 made together share their head: the tail tells them apart
    expect(shortId("01a1146f-b4af-7117-97e9-66c81ab5e01e")).toBe("1ab5e01e");
    expect(shortId("01a1146f-b4af-7117-97e9-66c81ab5e02f")).not.toBe(
      shortId("01a1146f-b4af-7117-97e9-66c81ab5e01e"),
    );
    expect(shortId("short")).toBe("short");
    expect(hoursBetween(iso(5), iso(2))).toBe(3);
    expect(hoursBetween(null, iso(2))).toBeNull();
    expect(safeHttp("https://facebook.com/x")).toBe("https://facebook.com/x");
    expect(safeHttp("javascript:alert(1)")).toBeNull();
  });

  it("knows the targets it has an icon for", () => {
    expect(targetLook("store")?.icon).toBe("storefront");
    expect(targetLook("user")?.staff).toBe("users");
    expect(targetLook("something_new")).toBeNull();
  });
});

describe("keyboard", () => {
  it("maps keys to one action per scope, letters case-insensitive", () => {
    expect(shortcutFor("j", "list")).toBe("next");
    expect(shortcutFor("J", "list")).toBe("next");
    expect(shortcutFor("Enter", "list")).toBe("open");
    expect(shortcutFor("h", "case")).toBe("handled");
    expect(shortcutFor("j", "case")).toBeNull();
    expect(shortcutFor("q", "list")).toBeNull();
    // R refreshes on every moderator page (the toolbar): E writes the answer of an open ticket
    expect(shortcutFor("e", "case")).toBe("reply");
    expect(shortcutFor("r", "case")).toBeNull();
    expect(shortcutFor("r", "list")).toBeNull();
  });

  it("never gives one key two meanings in the same scope", () => {
    for (const scope of ["list", "case"] as const) {
      const keys = SHORTCUTS.filter((s) => s.scope === scope).map((s) => s.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("shows keys as drawn on the key caps", () => {
    expect(keyLabel("open")).toBe("↵");
    expect(keyLabel("close")).toBe("Esc");
    expect(keyLabel("take")).toBe("T");
  });

  it("has distinct ready replies", () => {
    const ids = READY_REPLIES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
