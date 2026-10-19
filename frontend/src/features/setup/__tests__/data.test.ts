import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";

import type { StoreSetup, StoreVerification } from "../api";
import {
  chipStateOf,
  doneCount,
  heroStateOf,
  HOW,
  initialsOf,
  isPageReview,
  labelOf,
  LOCKS,
  pagePathOf,
  setupTitleKey,
  shareLabelOf,
  shutterPercent,
  stageOf,
  tintVars,
  unlockDelay,
} from "../data";
import { draftOf, fieldErrorsOf, patchOf } from "../hooks/useStoreSetup";

function verification(over: Partial<StoreVerification> = {}): StoreVerification {
  return {
    state: "pending",
    kind: "social",
    method: "bio_code",
    challenge_id: "c1",
    code: "TL-7F3K9M",
    expires_at: null,
    attempts: 0,
    ...over,
  };
}

function store(over: Partial<StoreSetup> = {}): StoreSetup {
  return {
    kind: "page",
    profile: null,
    verification: verification(),
    locked_actions: [],
    available_actions: [],
    steps: [
      { key: "identity", done: false, skipped: false },
      { key: "delivery", done: false, skipped: false },
      { key: "returns", done: false, skipped: false },
      { key: "first_product", done: false, skipped: false },
    ],
    ready_to_open: false,
    status: "in_preparation",
    ...over,
  };
}

describe("where the store stands", () => {
  it("is on station 1 until verified, 2 while getting ready, 3 once opened", () => {
    expect(stageOf(store())).toBe(1);
    expect(stageOf(store({ verification: verification({ state: "verified" }) }))).toBe(2);
    expect(
      stageOf(
        store({ verification: verification({ state: "verified" }), opened_at: "2026-10-03" }),
      ),
    ).toBe(3);
  });

  it("words the header chip from the stage and the verification", () => {
    expect(chipStateOf(store())).toBe("locked");
    expect(chipStateOf(store({ verification: verification({ state: "review" }) }))).toBe("review");
    expect(chipStateOf(store({ verification: verification({ state: "verified" }) }))).toBe(
      "preparing",
    );
  });

  it("shows the refused hero for a moderator's refusal and for a page owned by someone else", () => {
    expect(heroStateOf(verification())).toBe("locked");
    expect(heroStateOf(verification({ state: "expired" }))).toBe("locked");
    expect(heroStateOf(verification({ state: "review" }))).toBe("review");
    expect(heroStateOf(verification({ state: "refused" }))).toBe("refused");
    expect(heroStateOf(verification({ last_check_result: "store_already_verified" }))).toBe(
      "refused",
    );
  });

  it("tells a code read outside the bio from a screenshot, both with a moderator", () => {
    expect(isPageReview(verification({ state: "review" }))).toBe(true);
    expect(isPageReview(verification({ state: "review", method: "screenshot" }))).toBe(false);
    expect(isPageReview(verification())).toBe(false);
    expect(HOW.reviewPage.map((s) => s.key)).toEqual(["found", "looks", "answer"]);
  });

  it("raises the shutter 22 % per step, keeps it down before verification, up once open", () => {
    expect(shutterPercent(1, 4)).toBe(100);
    expect(shutterPercent(2, 0)).toBe(100);
    expect(shutterPercent(2, 2)).toBe(56);
    expect(shutterPercent(2, 4)).toBe(12);
    expect(shutterPercent(3, 0)).toBe(0);
  });

  it("counts done steps (a skipped product counts) and picks the title words", () => {
    const steps = store().steps.map((s, i) => ({ ...s, done: i < 2 }));
    expect(doneCount(steps)).toBe(2);
    expect(setupTitleKey(0)).toBe("n0");
    expect(setupTitleKey(4)).toBe("n4");
    expect(setupTitleKey(9)).toBe("n4");
  });

  it("lists the drawing's six locked actions with server codes", () => {
    expect(LOCKS.map((l) => l.action)).toEqual([
      "add_product",
      "receive_orders",
      "publish_as_store",
      "report_buyer",
      "check_buyer",
      "public_page",
    ]);
  });

  it("delays the unlocked chips one after another", () => {
    expect(unlockDelay(0)).toBe("0.15s");
    expect(unlockDelay(2)).toBe("0.41s");
  });
});

describe("the store's look and links", () => {
  it("takes the first letters of the first two words", () => {
    expect(initialsOf("Chic Store")).toBe("CS");
    expect(initialsOf("  maison  lin  tunis ")).toBe("ML");
    expect(initialsOf("Été")).toBe("É");
    expect(initialsOf("")).toBe("");
  });

  it("maps a tint to its tokens, the default for anything unknown", () => {
    expect(tintVars("olive")).toEqual({
      "--st": "var(--tint-olive-deep)",
      "--st-light": "var(--tint-olive)",
    });
    expect(tintVars(null)["--st"]).toBe("var(--tint-sable-deep)");
    expect(tintVars("x); background: red")["--st"]).toBe("var(--tint-sable-deep)");
  });

  it("reads the page's app path and the link to share from the backend's URL", () => {
    expect(pagePathOf("https://trustlink.tn/stores/chic-store")).toBe("/stores/chic-store");
    expect(pagePathOf("https://trustlink.tn/elsewhere")).toBeNull();
    expect(pagePathOf("not a url")).toBeNull();
    expect(pagePathOf(null)).toBeNull();
    expect(shareLabelOf("https://trustlink.tn/stores/chic-store/")).toBe(
      "trustlink.tn/stores/chic-store",
    );
  });

  it("labels in the page's language, French when one is missing", () => {
    const labels = { fr: "Sfax", ar: "صفاقس", en: "Sfax EN" };
    expect(labelOf(labels, "ar")).toBe("صفاقس");
    expect(labelOf(labels, "it")).toBe("Sfax");
    expect(labelOf(null, "fr")).toBe("");
  });
});

describe("saving the details", () => {
  it("sends only what changed, empty text as null, never the logo", () => {
    const saved = draftOf(null);
    const draft = { ...saved, tagline: "Lin cousu à Tunis", maps_url: "  ", hashtags: ["#lin"] };
    expect(patchOf(draft, { ...saved, maps_url: "x" })).toEqual({
      tagline: "Lin cousu à Tunis",
      maps_url: null,
      hashtags: ["#lin"],
    });
    expect(patchOf({ ...saved, logo: { id: "m", url: "u" } }, saved)).toEqual({});
    expect(patchOf(saved, { ...saved, logo: { id: "m", url: "u" } })).toEqual({
      logo_media_id: null,
    });
  });

  it("puts a refusal on its field, or on `_`", () => {
    expect(
      fieldErrorsOf(
        new ApiError({
          status: 422,
          code: "phone_number_not_allowed",
          message: "x",
          details: { field: "tagline" },
        }),
      ),
    ).toEqual({ tagline: "phone_number_not_allowed" });
    expect(
      fieldErrorsOf(
        new ApiError({
          status: 422,
          code: "invalid_input",
          message: "x",
          details: { fields: [{ loc: ["body", "name"], msg: "short", type: null }] },
        }),
      ),
    ).toEqual({ name: "invalid_input" });
    expect(
      fieldErrorsOf(new ApiError({ status: 500, code: "server_error", message: "x" })),
    ).toEqual({
      _: "server_error",
    });
    expect(fieldErrorsOf(new Error("offline"))).toEqual({ _: "network_error" });
  });
});
