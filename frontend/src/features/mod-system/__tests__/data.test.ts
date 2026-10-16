import { describe, expect, it } from "vitest";

import {
  ageTone,
  AREA_IDS,
  areaCounts,
  areaOf,
  AUDIT_TARGETS,
  auditCursor,
  blankLangs,
  canSwitch,
  changedFields,
  claimTypePatch,
  claimTypeProblems,
  CODE_PATTERN,
  emptyClaimType,
  groupOf,
  groupSettings,
  isAdmin,
  isWordList,
  jobStateOf,
  jobStatus,
  jobTypeCounts,
  kindsUsage,
  LIST_GROUPS,
  listOf,
  LISTS,
  matchesQuery,
  nextAfter,
  parseJson,
  parseNumber,
  parseNumbers,
  parseWords,
  partOf,
  payloadLinks,
  referenceKey,
  representativesFromAudit,
  rowMatches,
  sameValue,
  sectionError,
  SHORTCUTS,
  shortcutsFor,
  shortId,
  sortJobs,
  stepId,
  unitOf,
  validDraft,
  valueKind,
  WORD_LISTS,
  wordRowDraft,
  wordRowPatch,
  wordRowProblems,
  wordsDraft,
} from "../data";

describe("parts and roles", () => {
  it("reads the part from the address, settings by default", () => {
    expect(partOf("jobs")).toBe("jobs");
    expect(partOf("nope")).toBe("settings");
    expect(partOf(null)).toBe("settings");
    expect(listOf("outcomes")).toBe("outcomes");
    expect(listOf(undefined)).toBe("claim_types");
    expect(jobStateOf("all")).toBe("all");
    expect(jobStateOf("x")).toBe("failing");
  });
  it("lets only an administrator change the platform", () => {
    expect(isAdmin("admin")).toBe(true);
    expect(isAdmin("moderator")).toBe(false);
    expect(isAdmin(undefined)).toBe(false);
  });
});

describe("settings", () => {
  it("picks the input from the shape of the default", () => {
    expect(valueKind(true)).toBe("bool");
    expect(valueKind(5)).toBe("int");
    expect(valueKind(0.2)).toBe("float");
    expect(valueKind("week")).toBe("text");
    expect(valueKind(["scam", "fraud"])).toBe("words");
    expect(valueKind([7, 30, 90])).toBe("numbers");
    expect(valueKind({ gemini: "", groq: "qwen" })).toBe("map");
    expect(valueKind({ gemini: { per_minute: 8, per_day: 200 } })).toBe("table");
    expect(valueKind({ post: ["upvote"] })).toBe("json");
    expect(valueKind({})).toBe("json");
    expect(valueKind([{ key: "a", words: ["b"] }])).toBe("json");
  });

  it("reads the unit from the end of the key", () => {
    expect(unitOf("claims_per_user_per_day")).toBe("perDay");
    expect(unitOf("otp_per_phone_day")).toBe("perDay");
    expect(unitOf("email_change_per_user_hour")).toBe("perHour");
    expect(unitOf("store_daily_summary_hour")).toBe("hourOfDay");
    expect(unitOf("messages_per_minute")).toBe("perMinute");
    expect(unitOf("community_proposals_per_week")).toBe("perWeek");
    expect(unitOf("thread_turn_window_days")).toBe("days");
    expect(unitOf("evidence_max_image_mb")).toBe("mb");
    expect(unitOf("community_title_max_chars")).toBe("chars");
    expect(unitOf("ai_amount_tolerance_pct")).toBe("percent");
    expect(unitOf("video_keyframe_max_side")).toBe("px");
    expect(unitOf("store_default_flat_fee")).toBe("dinars");
    expect(unitOf("claim_min_photos")).toBeNull();
  });

  it("groups keys by prefix, plurals merged, and gathers them in areas", () => {
    expect(groupOf("claims_per_user_per_day")).toBe("claim");
    expect(groupOf("claim_min_photos")).toBe("claim");
    expect(groupOf("strikes_to_suspend_filing")).toBe("strike");
    expect(areaOf("ai_external_enabled")).toBe("ai");
    expect(areaOf("store_facts_months")).toBe("store");
    expect(areaOf("zzz_new_setting")).toBe("other");
    expect(AREA_IDS).toContain("other");
  });

  const settings = [
    { key: "claim_min_photos", overridden: true },
    { key: "claims_per_user_per_day", overridden: false },
    { key: "ai_external_enabled", overridden: false },
    { key: "evidence_max_image_mb", overridden: true },
  ];

  it("finds keys with words in any order, spaces or underscores", () => {
    expect(matchesQuery("claim_min_photos", "min photos")).toBe(true);
    expect(matchesQuery("claim_min_photos", "PHOTOS_min")).toBe(true);
    expect(matchesQuery("claim_min_photos", "video")).toBe(false);
  });

  it("filters by search, changed only and area, sorted by group and key", () => {
    const all = groupSettings(settings, "", false);
    expect(all.map((g) => g.group)).toEqual(["ai", "claim", "evidence"]);
    expect(all[1]!.items.map((s) => s.key)).toEqual([
      "claim_min_photos",
      "claims_per_user_per_day",
    ]);
    expect(groupSettings(settings, "", true).flatMap((g) => g.items.map((s) => s.key))).toEqual([
      "claim_min_photos",
      "evidence_max_image_mb",
    ]);
    expect(groupSettings(settings, "photos", false, "claims")).toHaveLength(1);
    expect(groupSettings(settings, "", false, "ai")[0]!.group).toBe("ai");
  });

  it("counts every area with how many changed", () => {
    expect(areaCounts(settings)).toEqual([
      { area: "claims", total: 2, changed: 1 },
      { area: "evidence", total: 1, changed: 1 },
      { area: "ai", total: 1, changed: 0 },
    ]);
  });

  it("compares values whatever the key order", () => {
    expect(sameValue({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
  });

  it("checks a draft against the default's shape", () => {
    expect(validDraft(5, 6)).toBe(true);
    expect(validDraft(5, 6.5)).toBe(false);
    expect(validDraft(0.2, 0.25)).toBe(true);
    expect(validDraft(0.2, undefined)).toBe(false);
    expect(validDraft("week", " ")).toBe(false);
    expect(validDraft(["a"], ["b", "c"])).toBe(true);
    expect(validDraft(["a"], ["b", ""])).toBe(false);
    expect(validDraft([7], [7, 30])).toBe(true);
    expect(validDraft({ a: 1.0 }, { a: 2.5 })).toBe(true);
    expect(validDraft({ g: { per_day: 2 } }, { g: { per_day: 3 } })).toBe(true);
    expect(validDraft({ g: { per_day: 2 } }, { g: { per_day: 3.5 } })).toBe(false);
  });

  it("parses typed numbers, words, lists and JSON", () => {
    expect(parseNumber("0,5", false)).toBe(0.5);
    expect(parseNumber("12", true)).toBe(12);
    expect(parseNumber("1.5", true)).toBeNull();
    expect(parseNumber("", false)).toBeNull();
    expect(parseNumber("-", false)).toBeNull();
    expect(parseNumber("1e3", false)).toBeNull();
    expect(parseWords("rue, avenue\n bd ,")).toEqual(["rue", "avenue", "bd"]);
    expect(parseNumbers("7, 30 90")).toEqual([7, 30, 90]);
    expect(parseNumbers("7, x")).toBeNull();
    expect(parseJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseJson("{a:1}")).toBeUndefined();
  });
});

describe("lookup lists", () => {
  it("accepts the codes the API accepts", () => {
    expect(CODE_PATTERN.test("paid_not_received")).toBe(true);
    expect(CODE_PATTERN.test("a")).toBe(false);
    expect(CODE_PATTERN.test("Bad-Code")).toBe(false);
  });

  const words = (en: string) => ({ fr: `FR ${en}`, ar: `عربي ${en}`, en });

  it("says what stops a claim type from being saved", () => {
    expect(claimTypeProblems(emptyClaimType())).toEqual(["name", "description", "evidence"]);
    const ok = {
      ...emptyClaimType(),
      name: words("Paid"),
      descriptions: words("Paid, nothing came"),
      required_evidence: [["chat_screenshot"]],
    };
    expect(claimTypeProblems(ok)).toEqual([]);
    // every language is needed
    expect(claimTypeProblems({ ...ok, name: { ...ok.name, ar: " " } })).toEqual(["name"]);
    expect(claimTypeProblems({ ...ok, descriptions: { ...ok.descriptions, fr: "" } })).toEqual([
      "description",
    ]);
    expect(claimTypeProblems({ ...ok, weight: 6 })).toEqual(["weight"]);
    expect(claimTypeProblems({ ...ok, response_window_days: 0 })).toEqual(["window"]);
  });

  it("sends every field for a new type and only the changes for an existing one", () => {
    const before = {
      ...emptyClaimType(),
      name: words("Paid"),
      descriptions: words("Paid, nothing came"),
      required_evidence: [["payment_receipt"]],
    };
    const created = claimTypePatch(null, { ...before, required_evidence: [["a"], []] });
    expect(created.required_evidence).toEqual([["a"]]);
    expect(Object.keys(created)).toHaveLength(8);
    expect(claimTypePatch(before, { ...before, weight: 2 })).toEqual({ weight: 2 });
    expect(
      claimTypePatch(before, {
        ...before,
        descriptions: { ...before.descriptions, en: " Paid, nothing came " },
      }),
    ).toEqual({});
    expect(claimTypePatch(before, { ...before, name: { ...before.name, fr: "Payé" } })).toEqual({
      name: { ...before.name, fr: "Payé" },
    });
    expect(changedFields({ a: 1, b: "x" }, { a: 1, b: "y" })).toEqual({ b: "y" });
  });

  it("drafts a row's words and finds a row by any of them", () => {
    expect(wordsDraft({ fr: "Colis perdu", ar: null })).toEqual({
      fr: "Colis perdu",
      ar: "",
      en: "",
    });
    expect(blankLangs({ fr: "a", ar: " ", en: "" })).toEqual(["ar", "en"]);
    const row = {
      code: "parcel_lost",
      description: "Parcel lost by the delivery company",
      name: { fr: "Colis perdu", ar: "طرد مفقود", en: "Parcel lost" },
      descriptions: null,
    };
    expect(rowMatches(row, "colis")).toBe(true);
    expect(rowMatches(row, "مفقود")).toBe(true);
    expect(rowMatches(row, "delivery company")).toBe(true);
    expect(rowMatches(row, "remboursé")).toBe(false);
    expect(rowMatches(row, " ")).toBe(true);
  });

  it("puts every list in exactly one group, the claim lists first", () => {
    const grouped = LIST_GROUPS.flatMap((g) => [...g.lists]);
    expect([...grouped].sort()).toEqual([...LISTS].sort());
    expect(new Set(grouped).size).toBe(LISTS.length);
    expect(LIST_GROUPS[0]!.lists).toEqual(["claim_types", "outcomes", "evidence_kinds"]);
    expect(WORD_LISTS).toHaveLength(10);
    expect(listOf("platforms")).toBe("platforms");
    expect(isWordList("roles")).toBe(true);
    expect(isWordList("outcomes")).toBe(false);
    expect(referenceKey("outcomes")).toBe("claim_outcomes");
    expect(referenceKey("roles")).toBe("roles");
  });

  it("opens a word of the other lists in the log at its list", () => {
    expect(AUDIT_TARGETS.platforms).toEqual({ part: "lists", list: "platforms" });
    expect(AUDIT_TARGETS.edge_reasons).toEqual({ part: "lists", list: "edge_reasons" });
    expect(AUDIT_TARGETS.claim_type).toEqual({ part: "lists", list: "claim_types" });
    expect(sectionError("kept_active")).toBe("kept_active");
    expect(sectionError("accusation_not_allowed")).toBe("accusation_not_allowed");
  });

  describe("the other lists", () => {
    const named = { descriptions: false, switchable: true, kept_active: ["cod"] };
    const worded = { descriptions: true, switchable: false, kept_active: [] };
    const words = (en: string) => ({ fr: `FR ${en}`, ar: `عربي ${en}`, en });

    it("drafts a row under its list's rules", () => {
      const row = { name: words("Cash"), descriptions: null, active: false };
      expect(wordRowDraft(row, named)).toEqual({
        name: words("Cash"),
        descriptions: null,
        active: false,
      });
      const role = { name: words("Moderator"), descriptions: words("Reviews"), active: null };
      expect(wordRowDraft(role, worded)).toEqual({
        name: words("Moderator"),
        descriptions: words("Reviews"),
        active: null,
      });
    });

    it("says what stops a row from being saved", () => {
      const ok = { name: words("Cash"), descriptions: null, active: true };
      expect(wordRowProblems(ok)).toEqual([]);
      expect(wordRowProblems({ ...ok, name: { ...ok.name, ar: " " } })).toEqual(["name"]);
      expect(wordRowProblems({ ...ok, descriptions: { ...words("Reviews"), fr: "" } })).toEqual([
        "description",
      ]);
    });

    it("sends only the languages and the state that changed", () => {
      const before = { name: words("Cash"), descriptions: words("Paid"), active: true };
      expect(wordRowPatch(before, before)).toEqual({});
      expect(
        wordRowPatch(before, { ...before, name: { ...before.name, fr: " Espèces " } }),
      ).toEqual({ name: { fr: "Espèces" } });
      // spaces around a word are not a change
      expect(
        wordRowPatch(before, { ...before, descriptions: { ...words("Paid"), en: "Paid " } }),
      ).toEqual({});
      expect(
        wordRowPatch(before, {
          ...before,
          descriptions: { ...words("Paid"), ar: "مدفوع" },
          active: false,
        }),
      ).toEqual({ descriptions: { ar: "مدفوع" }, active: false });
      // a list without a flag never sends one
      const role = { name: words("Admin"), descriptions: null, active: null };
      expect(wordRowPatch(role, { ...role, name: { ...role.name, en: "Administrator" } })).toEqual({
        name: { en: "Administrator" },
      });
    });

    it("never offers to switch off a row the app needs, nor a row of a list without a flag", () => {
      expect(canSwitch(named, "d17")).toBe(true);
      expect(canSwitch(named, "cod")).toBe(false);
      expect(canSwitch(worded, "admin")).toBe(false);
    });
  });

  it("lists the claim types that ask for each evidence kind", () => {
    expect(
      kindsUsage([
        { code: "t1", required_evidence: [["chat"], ["receipt", "chat"]] },
        { code: "t2", required_evidence: [["receipt"]] },
      ]),
    ).toEqual({ chat: ["t1"], receipt: ["t1", "t2"] });
  });
});

describe("carriers", () => {
  const row = (action: string, user: string, carrier: string, at: string) => ({
    id: `${action}-${user}-${at}`,
    actor_id: "admin-1",
    action,
    target_type: "user",
    target_id: user,
    detail: { carrier },
    created_at: at,
  });
  it("keeps the last action on each account (the log is newest first)", () => {
    const rows = [
      row("carrier.remove_representative", "u1", "colisexpress", "2026-10-03"),
      row("carrier.add_representative", "u2", "colisexpress", "2026-10-02"),
      row("carrier.add_representative", "u1", "colisexpress", "2026-10-01"),
      row("carrier.add_representative", "u3", "intigo", "2026-10-01"),
      row("carrier.upsert", "colisexpress", "colisexpress", "2026-09-30"),
    ];
    expect(representativesFromAudit(rows, "colisexpress")).toEqual([
      { user_id: "u2", since: "2026-10-02", by: "admin-1" },
    ]);
    expect(representativesFromAudit(rows, "intigo").map((r) => r.user_id)).toEqual(["u3"]);
  });
});

describe("jobs", () => {
  const jobs = [
    { id: "a", job_type: "ocr", created_at: "2026-10-07T10:00:00Z" },
    { id: "b", job_type: "notify", created_at: "2026-10-07T08:00:00Z" },
    { id: "c", job_type: "ocr", created_at: "2026-10-07T09:00:00Z" },
  ];
  it("shows the oldest first where something waits, the newest first for all", () => {
    expect(sortJobs(jobs, "failing").map((j) => j.id)).toEqual(["b", "c", "a"]);
    expect(sortJobs(jobs, "all").map((j) => j.id)).toEqual(["a", "c", "b"]);
  });
  it("colours the age after the thresholds", () => {
    const now = new Date("2026-10-07T10:30:00Z").getTime();
    const t = { warnMinutes: 10, redMinutes: 60 };
    expect(ageTone("2026-10-07T10:25:00Z", now, t)).toBe("ok");
    expect(ageTone("2026-10-07T10:00:00Z", now, t)).toBe("warn");
    expect(ageTone("2026-10-07T09:00:00Z", now, t)).toBe("red");
  });
  it("tells a job's state from its fields", () => {
    expect(jobStatus({ dispatched_at: null, last_error: "boom" })).toBe("failing");
    expect(jobStatus({ dispatched_at: null, last_error: null })).toBe("waiting");
    expect(jobStatus({ dispatched_at: "x", last_error: null })).toBe("sent");
  });
  it("counts the types of a list, most first", () => {
    expect(jobTypeCounts(jobs)).toEqual([
      { type: "ocr", n: 2 },
      { type: "notify", n: 1 },
    ]);
  });
  it("finds the ids of a payload that open a page", () => {
    expect(payloadLinks({ claim_id: "c1", user_id: "u1", other: 3, evidence_id: "" })).toEqual([
      { field: "claim_id", id: "c1", to: "claims" },
      { field: "user_id", id: "u1", to: "users" },
    ]);
    expect(payloadLinks(null)).toEqual([]);
  });
});

describe("log and keyboard", () => {
  it("pages the log by the time of its last row", () => {
    const rows = [{ created_at: "b" }, { created_at: "a" }];
    expect(auditCursor(rows, 2)).toBe("a");
    expect(auditCursor(rows, 50)).toBeNull();
  });
  it("moves with J / K and stops at both ends", () => {
    const ids = ["a", "b", "c"];
    expect(stepId(ids, null, 1)).toBe("a");
    expect(stepId(ids, null, -1)).toBe("c");
    expect(stepId(ids, "b", 1)).toBe("c");
    expect(stepId(ids, "c", 1)).toBe("c");
    expect(stepId(ids, "a", -1)).toBe("a");
    expect(stepId([], "a", 1)).toBeNull();
  });
  it("opens the next item after a decision, else the one before", () => {
    expect(nextAfter(["a", "b", "c"], "b")).toBe("c");
    expect(nextAfter(["a", "b", "c"], "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(["a", "b"], "x")).toBe("a");
  });
  it("lists the keys of a part", () => {
    const jobs = shortcutsFor("jobs").map((s) => s.action);
    expect(jobs).toContain("retry");
    expect(jobs).not.toContain("reset");
    // R (refresh) is the toolbar's on every moderator page: a job is retried with T
    expect(shortcutsFor("jobs").find((s) => s.action === "retry")?.keys).toEqual(["T"]);
    expect(SHORTCUTS.some((s) => s.keys.includes("R") || s.keys.includes("U"))).toBe(false);
    expect(shortcutsFor("settings").map((s) => s.action)).toContain("reset");
  });
  it("shortens an id to 8 characters", () => {
    expect(shortId("0123456789abcdef")).toBe("89abcdef");
    expect(shortId("abc")).toBe("abc");
    expect(shortId("ai_assistant_history_turns")).toBe("ai_assistant_history_turns");
  });
});
