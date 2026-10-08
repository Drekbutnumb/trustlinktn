/**
 * The predictions log in words: the brief's codes of a `claim_brief` row (BRIEF_LOG_CODES), the
 * reasons the external AI gives on a `fast_track` row (TEACHER_REASONS, backend fasttrack.py) and
 * the fast_track answers, in fr, ar and en; anything logged before the codes keeps the API's text.
 */
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import {
  BRIEF_LOG_CODES,
  briefLogCode,
  labelWordsGroup,
  MODEL_LABELS,
  TEACHER_REASONS,
  teacherReasons,
} from "../data";

const catalogs = { fr, ar, en } as const;
type Locale = keyof typeof catalogs;
type T = (key: string, values?: Record<string, string | number>) => string;

function translator(locale: Locale, namespace: string): T {
  return createTranslator({
    locale,
    messages: catalogs[locale] as unknown as typeof fr,
    namespace: namespace as "modAi",
    onError: (error) => {
      throw error;
    },
  }) as unknown as T;
}

describe("briefLogCode", () => {
  it("words the brief's codes of a claim_brief row only", () => {
    expect(briefLogCode("claim_brief", "ask_target")).toBe("ask_target");
    expect(briefLogCode("claim_brief", "no_answer")).toBe("no_answer");
    expect(briefLogCode("claim_brief", "added_later")).toBeNull();
    expect(briefLogCode("claim_type", "no_answer")).toBeNull();
  });

  it("has no code twice across the three lists (one word per code)", () => {
    const all = Object.values(BRIEF_LOG_CODES).flat();
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("teacherReasons", () => {
  const output = (data: Record<string, unknown>) => ({ label: "leave_for_moderator", data });

  it("reads the codes of a fast_track answer", () => {
    expect(
      teacherReasons(
        "fast_track",
        output({
          reasons: ["1 image(s) not read by the external AI", "…as none of the types"],
          reason_codes: [
            { code: "teacher_unread_images", params: { count: 1 } },
            { code: "teacher_reads_type", params: { type: null } },
          ],
        }),
      ),
    ).toEqual([
      { key: "teacher_unread_images", count: 1, type: "" },
      { key: "teacher_reads_none", count: 0, type: "" },
    ]);
    expect(
      teacherReasons(
        "fast_track",
        output({
          reasons: ["x"],
          reason_codes: [{ code: "teacher_reads_type", params: { type: "parcel_lost" } }],
        }),
      ),
    ).toEqual([{ key: "teacher_reads_type", count: 0, type: "parcel_lost" }]);
  });

  it("keeps the API's text before the codes or for an unknown code, nothing for other tasks", () => {
    expect(teacherReasons("fast_track", output({ reasons: ["old line"] }))).toEqual([
      { key: null, text: "old line" },
    ]);
    expect(
      teacherReasons(
        "fast_track",
        output({ reasons: ["new"], reason_codes: [{ code: "added_later" }] }),
      ),
    ).toEqual([{ key: null, text: "new" }]);
    expect(teacherReasons("claim_type", output({ reasons: ["x"] }))).toEqual([]);
    expect(teacherReasons("fast_track", null)).toEqual([]);
  });

  it("names the fast_track answers", () => {
    expect(labelWordsGroup("fast_track", "leave_for_moderator")).toBe("fast_track");
    expect(MODEL_LABELS.fast_track).toContain("fast_track");
  });
});

describe.each(Object.keys(catalogs) as Locale[])("the words in %s", (locale) => {
  const t = translator(locale, "modAi.predictions");

  it("has a name for every brief code", () => {
    for (const code of Object.values(BRIEF_LOG_CODES).flat())
      expect(t(`briefCodes.${code}`), code).not.toMatch(/[{}]/);
  });

  it("has a sentence for every reason of the external AI", () => {
    for (const key of [...TEACHER_REASONS, "teacher_reads_none"]) {
      const text = t(`ftReasons.${key}`, { count: 2, type: "T" });
      expect(text, key).not.toMatch(/[{}]/);
    }
    expect(t("ftReasons.teacher_reads_type", { count: 0, type: "T" })).toContain("T");
  });
});
