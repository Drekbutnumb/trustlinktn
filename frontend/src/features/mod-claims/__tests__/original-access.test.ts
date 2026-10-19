import { describe, expect, it } from "vitest";

import fr from "../../../../messages/fr.json";
import { ORIGINAL_REASONS, originalAccessView } from "../data";

const REASONS: string[] = [...ORIGINAL_REASONS];

describe("opening a case's originals", () => {
  it("needs nothing on a case of yours, a reason on another one", () => {
    expect(originalAccessView(null)).toEqual({ kind: "none" });
    expect(
      originalAccessView({
        reason: "assigned_case",
        auto: true,
        needs_reason: false,
        until: null,
        reasons: REASONS,
      }),
    ).toEqual({ kind: "auto", reason: "assigned_case" });
    expect(
      originalAccessView({
        reason: null,
        auto: false,
        needs_reason: true,
        until: null,
        reasons: REASONS,
      }),
    ).toEqual({ kind: "ask", reasons: REASONS });
    expect(
      originalAccessView({
        reason: "appeal",
        auto: false,
        needs_reason: false,
        until: "2026-10-19T12:00:00Z",
        reasons: REASONS,
      }),
    ).toEqual({ kind: "given", reason: "appeal", until: "2026-10-19T12:00:00Z" });
  });

  it("words every default reason", () => {
    const words = fr.modClaims.originals.reasons as Record<string, string>;
    for (const r of REASONS) expect(words[r]).toBeTruthy();
  });
});
