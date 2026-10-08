/**
 * The notes of the calculation (AiPart): the fast-track's reasons (`reason_codes`, backend
 * fasttrack.py REASON_CODES) and the router's reason (router.py REASONS) in words, in fr, ar and
 * en; a reason stored before the codes keeps the API's text.
 */
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  calcNotes,
  FT_REASON_CODES,
  reasonValues,
  REQUIRED_CHECK_STATES,
  ROUTE_REASONS,
} from "../data";

const catalogs = { fr, ar, en } as const;
type Locale = keyof typeof catalogs;
type T = (key: string, values?: Record<string, string | number>) => string;

function translator(locale: Locale): T {
  return createTranslator({
    locale,
    messages: catalogs[locale] as unknown as typeof fr,
    namespace: "modClaims.ai" as "modClaims",
    onError: (error) => {
      throw error;
    },
  }) as unknown as T;
}

const words = {
  percent: (n: number) => `${Math.round(n * 100)} %`,
  check: (code: string) => `c(${code})`,
  type: (code: string) => `t(${code})`,
};

/** Values like the backend's, for every reason code. */
const SAMPLES: Record<(typeof FT_REASON_CODES)[number], Record<string, unknown>> = {
  fast_track_off: {},
  more_evidence_requested: {},
  confidence_low: { confidence: 0.62, threshold: 0.85 },
  required_check: { check: "target_in_evidence", state: "not_passed", detail_code: "x" },
  images_processing: { count: 2 },
  moderator_on_it: {},
  unverified_not_published: {},
  teacher_unread_images: { count: 1 },
  teacher_type_unconfirmed: {},
  teacher_reads_type: { type: "paid_not_received" },
  teacher_disagreed: {},
};

describe("calcNotes", () => {
  it("words every coded reason, then the router's reason", () => {
    const notes = calcNotes({
      reasons: ["confidence 0.62 is below 0.85", "the external AI reads the claim type as none"],
      reason_codes: [
        { code: "confidence_low", params: { confidence: 0.62, threshold: 0.85 } },
        { code: "teacher_reads_type", params: { type: null } },
      ],
      route: { reason: "high_risk" },
    });
    expect(notes).toEqual([
      { kind: "reason", key: "confidence_low", params: { confidence: 0.62, threshold: 0.85 } },
      { kind: "reason", key: "teacher_reads_none", params: { type: null } },
      { kind: "route", key: "high_risk" },
    ]);
  });

  it("has its own words for no confidence at all", () => {
    const [note] = calcNotes({
      reasons: ["confidence none is below 0.85"],
      reason_codes: [{ code: "confidence_low", params: { confidence: null, threshold: 0.85 } }],
    });
    expect(note).toMatchObject({ kind: "reason", key: "confidence_none" });
  });

  it("keeps the API's text for reasons without codes, unknown codes and unknown routes", () => {
    expect(
      calcNotes({ reasons: ["fast-track is turned off"], reason_codes: [], route: null }),
    ).toEqual([{ kind: "text", text: "fast-track is turned off" }]);
    expect(
      calcNotes({
        reasons: ["something new"],
        reason_codes: [{ code: "added_later", params: {} }],
        route: { reason: "new_reason" },
      }),
    ).toEqual([
      { kind: "text", text: "something new" },
      { kind: "text", text: "new_reason" },
    ]);
    expect(calcNotes({ reasons: [], route: null })).toEqual([]);
  });
});

describe("reasonValues", () => {
  it("writes percents, the check's and the type's words, and a known state", () => {
    expect(
      reasonValues({ confidence: 0.5, threshold: 0.85, check: "a", state: "odd", count: 3 }, words),
    ).toEqual({ confidence: "50 %", threshold: "85 %", check: "c(a)", state: "not_run", count: 3 });
    expect(reasonValues({ type: "x" }, words)).toMatchObject({ type: "t(x)" });
  });
});

describe.each(Object.keys(catalogs) as Locale[])("the words in %s", (locale) => {
  const t = translator(locale);

  it("has a sentence for every reason code and variant", () => {
    const keys = [...FT_REASON_CODES, "confidence_none", "teacher_reads_none"];
    for (const key of keys) {
      const params = SAMPLES[key as (typeof FT_REASON_CODES)[number]] ?? { threshold: 0.85 };
      const text = t(`reasons.${key}`, reasonValues(params, words));
      expect(text, key).not.toMatch(/[{}]/);
      expect(text.length, key).toBeGreaterThan(5);
    }
    for (const state of REQUIRED_CHECK_STATES) {
      expect(t("reasons.required_check", reasonValues({ check: "a", state }, words))).toContain(
        "c(a)",
      );
    }
  });

  it("has a sentence for every router reason", () => {
    for (const code of ROUTE_REASONS) {
      const text = t("routeNote", { reason: t(`routeReasons.${code}`) });
      expect(text, code).not.toMatch(/[{}]/);
    }
  });
});
