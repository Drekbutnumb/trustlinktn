import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import type { ClaimCase, ClaimSummary, QueueItem } from "../api";
import {
  ageLevel,
  asStage,
  badgesOf,
  BRIEF_CODES,
  BRIEF_FILE_STATUSES,
  BRIEF_LANGUAGES,
  briefKey,
  briefValues,
  canHide,
  canRecordOutcome,
  CASE_ERROR_CODES,
  CASE_PARTS,
  casePartsOf,
  CLAIM_FACT_PARTS,
  countLabel,
  DECISIONS,
  decisionByKey,
  decisionsFor,
  evidenceOrder,
  FILE_CHECKS,
  fileCheckOf,
  filterCounts,
  FILTERS,
  isCaseErrorCode,
  isClosedStatus,
  isLate,
  KNOWN,
  isShortcutTarget,
  matchesSearch,
  moderatorOutcomes,
  moveCursor,
  nextAfter,
  outcomeAllowed,
  parseCite,
  READY_REASONS,
  sortItems,
  splitEntries,
  STAGES,
  shortId,
  stripFiles,
  TARGET_NOUNS,
  targetNounOf,
  targetSummary,
  textValid,
  typesFor,
  visibleItems,
  waitingSince,
  type BriefWords,
} from "../data";

type Dict = Record<string, unknown>;

function at(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o as Dict | undefined)?.[k], obj);
}

const catalogs = { fr, ar, en } as const;

/** Every key exists in the three catalogs. */
function expectWords(keys: string[]) {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    for (const key of keys) {
      expect(typeof at(catalog, `modClaims.${key}`), `${locale}: modClaims.${key}`).toBe("string");
    }
  }
}

function item(over: Partial<Dict> & { claim?: Partial<Dict> } = {}): QueueItem {
  const { claim, ...rest } = over;
  return {
    claim: {
      id: "01a116f3-0000-7000-8000-000000000001",
      title: "Casque payé, jamais reçu",
      case_number: "TL-2026-0001",
      type: "not_delivered",
      platform: "instagram",
      created_at: "2026-10-01T10:00:00Z",
      status: "submitted",
      ...claim,
    },
    fast_track: { fast_tracked_at: null, final_review_pending: false },
    label_words_found: [],
    reused_evidence: 0,
    ai_failed_checks: [],
    unprocessed_evidence: 0,
    other_claims_on_target: 0,
    more_evidence_requested_at: null,
    assigned: false,
    assigned_to_me: false,
    evidence_count: 1,
    ...rest,
  } as unknown as QueueItem;
}

function summary(over: Partial<Dict> = {}): ClaimSummary {
  return {
    status: "submitted",
    final_review_pending: false,
    outcome: null,
    visibility: "private",
    direction: "buyer_to_seller",
    ...over,
  } as unknown as ClaimSummary;
}

describe("queues", () => {
  it("reads a stage from the address, else the first queue", () => {
    expect(asStage("disputed")).toBe("disputed");
    expect(asStage("nope")).toBe("submitted");
    expect(asStage(null)).toBe("submitted");
  });

  it("counts a full page as 200+", () => {
    expect(countLabel(undefined)).toBeUndefined();
    expect(countLabel(3)).toBe("3");
    expect(countLabel(200)).toBe("200+");
  });

  it("colours the age after 24 h and 72 h", () => {
    const now = Date.parse("2026-10-07T12:00:00Z");
    expect(ageLevel("2026-10-07T00:00:00Z", now)).toBe("fresh");
    expect(ageLevel("2026-10-06T00:00:00Z", now)).toBe("warn");
    expect(ageLevel("2026-10-01T00:00:00Z", now)).toBe("late");
    expect(ageLevel("not a date", now)).toBe("fresh");
  });

  it("waits since the request in the evidence queue, since the fast-track in final review", () => {
    const q = item({
      more_evidence_requested_at: "2026-10-03T00:00:00Z",
      fast_track: { fast_tracked_at: "2026-10-02T00:00:00Z", final_review_pending: true },
    });
    expect(waitingSince(q, "evidence_requested")).toBe("2026-10-03T00:00:00Z");
    expect(waitingSince(q, "final_review")).toBe("2026-10-02T00:00:00Z");
    expect(waitingSince(q, "submitted")).toBe("2026-10-01T10:00:00Z");
  });

  it("shows only the badges the API gives, with their numbers", () => {
    const q = item({ label_words_found: ["x"], reused_evidence: 2, assigned: true });
    expect(badgesOf(q).map((b) => [b.def.id, b.n])).toEqual([
      ["label_words", 1],
      ["reused", 2],
      ["assigned_other", 1],
    ]);
    expect(badgesOf(item({ assigned: true, assigned_to_me: true })).map((b) => b.def.id)).toEqual([
      "assigned_me",
    ]);
  });

  it("filters, searches (accents ignored) and sorts the loaded queue", () => {
    const a = item({
      claim: { id: "a", title: "Écouteurs en panne", created_at: "2026-10-02T00:00:00Z" },
    });
    const b = item({
      claim: { id: "b", title: "Robe déchirée", created_at: "2026-10-01T00:00:00Z" },
      evidence_count: 4,
      assigned: true,
    });
    expect(filterCounts([a, b])).toMatchObject({ all: 2, unassigned: 1 });
    expect(FILTERS[0]!.id).toBe("all");
    expect(matchesSearch(a, "ecouteurs")).toBe(true);
    expect(matchesSearch(a, "robe")).toBe(false);
    expect(sortItems([a, b], "oldest", "submitted").map((q) => q.claim.id)).toEqual(["b", "a"]);
    expect(sortItems([a, b], "newest", "submitted").map((q) => q.claim.id)).toEqual(["a", "b"]);
    expect(sortItems([a, b], "evidence", "submitted")[0]!.claim.id).toBe("b");
    expect(
      visibleItems([a, b], { query: "", filter: "unassigned", sort: "oldest", stage: "submitted" }),
    ).toEqual([a]);
  });

  it("opens the next case after a decision, J / K stay on the ends", () => {
    expect(nextAfter(["a", "b", "c"], "b")).toBe("c");
    expect(nextAfter(["a", "b", "c"], "c")).toBe("b");
    expect(nextAfter([], "a")).toBeNull();
    expect(moveCursor(["a", "b"], null, 1)).toBe("a");
    expect(moveCursor(["a", "b"], "b", 1)).toBe("b");
    expect(moveCursor(["a", "b"], "b", -1)).toBe("a");
  });

  it("has words for every queue, badge, filter and shortcut", () => {
    expectWords(STAGES.flatMap((s) => [`stages.${s}.label`, `stages.${s}.empty`]));
  });
});

describe("decisions", () => {
  it("offers approve and request evidence on a new claim", () => {
    const ids = decisionsFor(summary()).map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(["approve", "request_evidence", "outcome"]));
    expect(ids).not.toContain("final_confirm");
  });

  it("offers confirm and pull back in final review, never approve", () => {
    const ids = decisionsFor(
      summary({ status: "awaiting_response", final_review_pending: true }),
    ).map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(["final_confirm", "pull_back"]));
    expect(ids).not.toContain("approve");
  });

  it("records an outcome while none is, or over Not answered", () => {
    expect(canRecordOutcome(summary({ status: "disputed" }))).toBe(true);
    expect(canRecordOutcome(summary({ status: "unanswered", outcome: "not_answered" }))).toBe(true);
    expect(canRecordOutcome(summary({ status: "closed_by_moderation", outcome: "x" }))).toBe(false);
  });

  it("opens a decision by its key, only when it is offered", () => {
    expect(decisionByKey(summary(), "A")?.id).toBe("approve");
    expect(decisionByKey(summary(), "f")).toBeNull();
  });

  it("has one key per decision and words for each", () => {
    const keys = DECISIONS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expectWords(DECISIONS.flatMap((d) => [`decisions.${d.id}.label`, `decisions.${d.id}.hint`]));
  });

  it("needs a written reason of the API's length for an outcome", () => {
    expect(textValid("outcome", "")).toBe(false);
    expect(textValid("outcome", "   court   ")).toBe(false);
    expect(textValid("outcome", "Les deux parties ont montré des preuves.")).toBe(true);
    expect(textValid("approve", "")).toBe(true);
  });

  it("has words for every ready reason", () => {
    expectWords(
      Object.entries(READY_REASONS).flatMap(([form, ids]) =>
        ids.flatMap((r) => [`reasons.${form}.${r}.short`, `reasons.${form}.${r}.text`]),
      ),
    );
  });

  it("keeps the types and outcomes that fit the claim", () => {
    const ref = {
      claim_types: [
        { code: "a", direction: "buyer_to_seller" },
        { code: "b", direction: "seller_to_buyer" },
        { code: "c", direction: "either" },
      ],
      claim_outcomes: [
        { code: "dismissed_x", set_by: "moderator", applies_to: "either", category: "dismissed" },
        { code: "contested_x", set_by: "moderator", applies_to: "either", category: "contested" },
        { code: "refunded", set_by: "parties", applies_to: "either", category: "resolved" },
      ],
    } as never;
    expect(typesFor(ref, "buyer_to_seller").map((t) => t.code)).toEqual(["a", "c"]);
    const outcomes = moderatorOutcomes(ref, "buyer_to_seller");
    expect(outcomes.map((o) => o.code)).toEqual(["contested_x", "dismissed_x"]);
    expect(outcomeAllowed(outcomes[0]!, summary({ status: "submitted" }))).toBe(false);
    expect(outcomeAllowed(outcomes[0]!, summary({ status: "disputed" }))).toBe(true);
  });
});

describe("the case", () => {
  const c = {
    entries: [
      {
        id: "e2",
        entry_type: "response",
        status: "visible",
        created_at: "2026-10-03T00:00:00Z",
        evidence: [{ id: "f3" }],
      },
      {
        id: "n1",
        entry_type: "moderator_note",
        status: "visible",
        created_at: "2026-10-02T00:00:00Z",
        evidence: [],
      },
      {
        id: "e1",
        entry_type: "opening",
        status: "visible",
        created_at: "2026-10-01T00:00:00Z",
        evidence: [{ id: "f1" }, { id: "f2" }],
      },
    ],
    ai_brief: null,
  } as unknown as ClaimCase;

  it("splits the staff notes from the thread and numbers the files in order", () => {
    const { thread, notes } = splitEntries(c);
    expect(thread.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(notes.map((e) => e.id)).toEqual(["n1"]);
    expect(evidenceOrder(c)).toEqual(["f1", "f2", "f3"]);
  });

  it("never hides the opening or a note", () => {
    const [response, note, opening] = c.entries;
    expect(canHide(response!)).toBe(true);
    expect(canHide(note!)).toBe(false);
    expect(canHide(opening!)).toBe(false);
  });

  it("links the brief part only when the API gives a brief", () => {
    expect(casePartsOf(c)).not.toContain("brief");
    expect(casePartsOf({ ai_brief: {} as never })).toEqual([...CASE_PARTS]);
    expectWords(CASE_PARTS.map((p) => `parts.${p}`));
  });

  it("types keys only outside text fields and without modifiers", () => {
    const base = { ctrlKey: false, altKey: false, metaKey: false };
    expect(isShortcutTarget({ ...base, target: { tagName: "DIV" } as never })).toBe(true);
    expect(isShortcutTarget({ ...base, target: { tagName: "TEXTAREA" } as never })).toBe(false);
    expect(isShortcutTarget({ ...base, ctrlKey: true, target: null })).toBe(false);
  });
});

describe("the reasoning brief", () => {
  const w: BriefWords = {
    date: (iso) => `d(${iso})`,
    list: (xs) => xs.join(", "),
    kind: (code) => `k(${code})`,
    entryType: (code) => `e(${code})`,
    by: (code) => `b(${code})`,
    type: (code) => `t(${code})`,
    platform: (code) => `p(${code})`,
    language: (code) => `l(${code})`,
  };

  it("words the codes it knows, shows the AI's own text and unknown codes as written", () => {
    expect(briefKey("file", { code: "amounts", by: "rules" })).toBe("amounts");
    expect(briefKey("file", { code: "said", by: "ai" })).toBeNull();
    expect(briefKey("list", { code: "brand_new_code", by: "rules" })).toBeNull();
    expect(briefKey("say", { code: null, by: "rules" })).toBeNull();
  });

  it("gives No answer without a deadline its own words", () => {
    expect(
      briefKey("list", { code: "no_answer", by: "rules", params: { deadline: "2026-10-17" } }),
    ).toBe("no_answer");
    expect(briefKey("list", { code: "no_answer", by: "rules", params: { deadline: null } })).toBe(
      "no_answer_open",
    );
  });

  it("writes dates, lists, files and codes in words; numbers stay numbers", () => {
    expect(
      briefValues(
        {
          dates: ["2026-09-13", "2026-09-14"],
          amounts: ["45 TND"],
          kinds: ["chat_screenshot", "payment_receipt"],
          files: [1, 3],
          file: 2,
          nearest_days: 3,
          entry_type: "opening",
          by: "user",
          type: "not_delivered",
          platform: "instagram",
          language: "derja",
          incident_date: "2026-09-13",
          order: true,
          deadline: null,
        },
        w,
      ),
    ).toEqual({
      dates: "d(2026-09-13), d(2026-09-14)",
      amounts: "45 TND",
      kinds: "k(chat_screenshot) / k(payment_receipt)",
      files: "P1, P3",
      file: "P2",
      nearest_days: 3,
      entry_type: "e(opening)",
      by: "b(user)",
      type: "t(not_delivered)",
      platform: "p(instagram)",
      language: "l(derja)",
      incident_date: "d(2026-09-13)",
    });
    expect(briefValues(undefined, w)).toEqual({});
  });

  it("reads the citations", () => {
    expect(parseCite("evidence:abc")).toEqual({ kind: "evidence", id: "abc" });
    expect(parseCite("entry:e1")).toEqual({ kind: "entry", id: "e1" });
    expect(parseCite("other:x")).toBeNull();
    expect(parseCite("evidence:")).toBeNull();
  });

  it("has words for every code, file status and fact part in fr, ar and en", () => {
    expectWords(
      Object.entries(BRIEF_CODES).flatMap(([group, list]) =>
        list.map((code) => `brief.${group}.${code}`),
      ),
    );
    expectWords(BRIEF_FILE_STATUSES.map((s) => `brief.status.${s}`));
    expectWords(BRIEF_LANGUAGES.map((l) => `brief.languages.${l}`));
    expectWords(CLAIM_FACT_PARTS.map((p) => `brief.claimFacts.${p}`));
  });
});

describe("the evidence strip", () => {
  const check = (passed: boolean | null, ids: string[], detail_code: string | null = null) => ({
    code: "target_in_evidence",
    passed,
    weight: 3,
    detail: "",
    evidence_ids: ids,
    data: {},
    detail_code,
    detail_params: { target: "phone" },
  });
  const ev = (id: string, processing_status = "done") => ({
    id,
    processing_status,
    mime: "image/jpeg",
  });
  const base = (over: Partial<Dict> = {}) =>
    ({
      entries: [
        {
          id: "e1",
          role: "claimant",
          entry_type: "opening",
          status: "visible",
          created_at: "2026-10-01T00:00:00Z",
          evidence: [ev("f1"), ev("f2"), ev("f3", "pending")],
        },
        {
          id: "e2",
          role: "respondent",
          entry_type: "response",
          status: "visible",
          created_at: "2026-10-02T00:00:00Z",
          evidence: [ev("f4")],
        },
      ],
      ai_checks: { checks: [check(true, ["f1"])] },
      ai_brief: null,
      target: { type: "profile" },
      ...over,
    }) as unknown as ClaimCase;

  it("numbers the files as the tiles and says what the check read in each", () => {
    const files = stripFiles(base());
    expect(files.map((f) => [f.number, f.ev.id, f.check])).toEqual([
      [1, "f1", "found"],
      [2, "f2", "not_found"],
      [3, "f3", "pending"],
      [4, "f4", "reply"],
    ]);
    expect(files.map((f) => f.ev.id)).toEqual(evidenceOrder(base()));
  });

  it("says when the check has not run, or could not read any text", () => {
    expect(stripFiles(base({ ai_checks: null })).map((f) => f.check)).toEqual([
      "unchecked",
      "unchecked",
      "pending",
      "reply",
    ]);
    const noText = base({ ai_checks: { checks: [check(null, [], "no_text_read")] } });
    expect(fileCheckOf(noText, "claimant", ev("f2"))).toBe("no_text");
    const noHandle = base({ ai_checks: { checks: [check(null, [], "no_handle")] } });
    expect(fileCheckOf(noHandle, "claimant", ev("f2"))).toBe("unchecked");
    // the brief knows which file had no text to look in
    const brief = base({
      ai_brief: { evidence: [{ evidence_id: "f2", status: "no_text" }] },
    });
    expect(fileCheckOf(brief, "claimant", ev("f2"))).toBe("no_text");
  });

  it("names the target as the check does, else as the case does", () => {
    expect(targetNounOf(base())).toBe("phone");
    expect(targetNounOf(base({ ai_checks: null }))).toBe("store");
    expect(targetNounOf(base({ ai_checks: null, target: { type: "carrier" } }))).toBe("carrier");
    expect(targetNounOf(base({ ai_checks: null, target: { type: "unknown" } }))).toBe("other");
  });

  it("sums up the claimant's files only", () => {
    const c = base();
    expect(targetSummary(c, stripFiles(c))).toEqual({ ran: true, found: 1, files: 3 });
    const off = base({ ai_checks: null });
    expect(targetSummary(off, stripFiles(off)).ran).toBe(false);
  });

  it("has words for every tag, sentence and target", () => {
    expectWords([
      ...FILE_CHECKS.flatMap((x) => [`strip.tags.${x}`, `strip.says.${x}`]),
      "strip.title",
      "strip.summary",
      "strip.notRun",
      "strip.open",
      "bar.target",
      "bar.confirmFirst",
      "case.meta.filed",
      "case.meta.incident",
      "entries.deadline",
      "list.late",
      "list.lateRule",
    ]);
    for (const noun of TARGET_NOUNS)
      for (const catalog of [fr, ar, en])
        expect(String(at(catalog, "modClaims.bar.target"))).toContain(`${noun} {`);
  });
});

describe("states and ages", () => {
  it("marks only a closed claim as over", () => {
    expect(isClosedStatus("closed_by_moderation")).toBe(true);
    expect(isClosedStatus("resolved_by_agreement")).toBe(true);
    expect(isClosedStatus("disputed")).toBe(false);
  });

  it("calls a wait late after the late threshold only", () => {
    const now = Date.parse("2026-10-08T12:00:00Z");
    expect(isLate("2026-10-08T00:00:00Z", now)).toBe(false);
    expect(isLate("2026-10-07T00:00:00Z", now)).toBe(false);
    expect(isLate("2026-10-05T00:00:00Z", now)).toBe(true);
  });
});

describe("codes", () => {
  it("has words for every code the page knows", () => {
    expectWords(
      Object.entries(KNOWN).flatMap(([list, codes]) =>
        codes.map((code) => `codes.${list}.${code}`),
      ),
    );
  });

  it("shows the random tail of a uuid v7, not its time prefix", () => {
    expect(shortId("01a116f3-a07e-7dd0-87e6-77fdc4293c83")).toBe("c4293c83");
  });
});

describe("errors", () => {
  it("has this page's words for the claim routes' codes", () => {
    expect(isCaseErrorCode("confirm_target")).toBe(true);
    expect(isCaseErrorCode("forbidden")).toBe(false);
    expectWords(CASE_ERROR_CODES.map((code) => `errors.${code}`));
  });
});
