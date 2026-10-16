import { describe, expect, it } from "vitest";

import { CHANNELS, SEARCH_LINES, sectionsFor } from "../data";
import {
  activeKinds,
  appealTargetHref,
  neighbours,
  openAttempts,
  sectionOf,
  verificationState,
} from "../rules";

const DAY = 86_400_000;

describe("Restrictions et recours", () => {
  it("is a section of both audiences, next to the moderators' ones", () => {
    expect(sectionOf("restrictions")).toBe("restrictions");
    expect(neighbours("restrictions")).toEqual({ prev: "security", next: "tickets" });
    expect(neighbours("restrictions", "store")).toEqual({ prev: "security", next: "tickets" });
    expect(sectionsFor("store").map((s) => s.key)).toContain("restrictions");
    expect(SEARCH_LINES.buyer.restrictions).toEqual(["sanctions", "appeals"]);
  });

  it("names each kind in force once, past ones never", () => {
    expect(
      activeKinds([
        { kind: "filing_suspended", active: true },
        { kind: "filing_suspended", active: true },
        { kind: "lookups_suspended", active: false },
      ]),
    ).toEqual(["filing_suspended"]);
    expect(activeKinds([])).toEqual([]);
  });

  it("links an appeal to where its decision lives", () => {
    const hrefs = { dispute: (id: string) => `/disputes/${id}`, setup: "/setup" };
    expect(appealTargetHref({ target_type: "claim_outcome", target_id: "c1" }, hrefs)).toBe(
      "/disputes/c1",
    );
    expect(appealTargetHref({ target_type: "ownership_rejection", target_id: "o1" }, hrefs)).toBe(
      "/setup",
    );
    expect(appealTargetHref({ target_type: "sanction", target_id: "s1" }, hrefs)).toBeNull();
  });
});

describe("Paramètres › Boutique: the verified accounts", () => {
  const now = Date.UTC(2026, 9, 16);
  const at = (days: number) => new Date(now + days * DAY).toISOString();

  it("a store born here never ends; a page elsewhere ends, and is re-verified near the end", () => {
    expect(
      verificationState({ verification_kind: "native", valid_until: null, active: true }, now, 14),
    ).toBe("native");
    expect(
      verificationState(
        { verification_kind: "social", valid_until: at(60), active: true },
        now,
        14,
      ),
    ).toBe("valid");
    expect(
      verificationState(
        { verification_kind: "social", valid_until: at(10), active: true },
        now,
        14,
      ),
    ).toBe("soon");
    expect(
      verificationState(
        { verification_kind: "social", valid_until: at(-1), active: false },
        now,
        14,
      ),
    ).toBe("lapsed");
  });

  it("lists the newest attempt per page, only when it is going or refused, never a verified page", () => {
    const a = (id: string, status: string, url: string, created_at: string) => ({
      id,
      status,
      store: { url },
      created_at,
    });
    const rows = [
      a("1", "expired", "https://instagram.com/chic", "2026-10-01T00:00:00Z"),
      a("2", "pending", "https://instagram.com/chic", "2026-10-10T00:00:00Z"),
      a("3", "rejected", "https://tiktok.com/@chic", "2026-10-05T00:00:00Z"),
      a("4", "pending", "https://facebook.com/chic", "2026-10-12T00:00:00Z"),
      a("5", "verified", "https://tayara.tn/chic", "2026-10-12T00:00:00Z"),
    ];
    expect(openAttempts(rows, ["https://facebook.com/chic"]).map((r) => r.id)).toEqual(["2", "3"]);
  });
});

describe("Notifications", () => {
  it("has a column for the phone app's notifications", () => {
    expect(CHANNELS.map((c) => c.key)).toEqual(["app", "whatsapp", "email", "push"]);
  });
});
