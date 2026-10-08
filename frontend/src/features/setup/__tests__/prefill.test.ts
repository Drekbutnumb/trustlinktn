import { describe, expect, it, vi } from "vitest";

import type { StorePrefill } from "../api";
import { detailsOf, reference } from "../components/steps/__tests__/fixtures";
import {
  PAGE_PICTURE_ID,
  prefillOf,
  prefillPlan,
  removedOf,
  splitPatch,
  unreadReason,
} from "../prefill";

/** A proposal as `GET /me/store/prefill` answers it (Jasmin Déco's page in the demo). */
function proposalOf(patch: Partial<StorePrefill> = {}): StorePrefill {
  return {
    state: "ready",
    refreshing: false,
    platform: "facebook",
    page_url: "https://www.facebook.com/jasmin.deco.demo",
    snapshot_id: "00000000-0000-4000-8000-0000000000aa",
    snapshot_at: "2026-10-06T09:00:00Z",
    last_result: null,
    tagline: {
      value: "Coussins, nappes et rideaux brodés à la main à Sousse.",
      source: "page_description",
      shortened: false,
      removed: ["phone_number", "page_text", "hashtag"],
    },
    categories: { value: ["home"], source: "page_description", words: ["coussin"] },
    hashtags: {
      value: ["faitmain", "broderie", "sousse"],
      source: "page_description",
      left_out: 0,
    },
    logo: { source: "page_picture", url: "https://s3.test/store-photos/1.jpg" },
    expires_in: 300,
    ...patch,
  };
}

describe("what the page's proposal fills (the drawing's rules)", () => {
  it("fills an empty form: the line, the category, the hashtags and the page's picture", () => {
    const plan = prefillPlan(proposalOf(), detailsOf(), reference, 5);
    expect(plan.fields).toEqual(["tagline", "categories", "hashtags", "logo"]);
    expect(plan.patch).toEqual({
      tagline: "Coussins, nappes et rideaux brodés à la main à Sousse.",
      categories: ["home"],
      hashtags: ["faitmain", "broderie", "sousse"],
      logo: { id: PAGE_PICTURE_ID, url: "https://s3.test/store-photos/1.jpg" },
    });
  });

  it("replaces the line, adds to the categories and hashtags, keeps the store's logo", () => {
    const details = detailsOf({
      tagline: "Coussins brodés.",
      categories: ["fashion"],
      hashtags: ["sousse", "deco", "jasmin"],
      logo: { id: "logo-1", url: "https://s3.test/media/logo-1.jpg" },
    });
    const plan = prefillPlan(proposalOf(), details, reference, 5);
    expect(plan.patch).toEqual({
      tagline: "Coussins, nappes et rideaux brodés à la main à Sousse.",
      categories: ["fashion", "home"],
      // the store's own first, the page's after them, up to the limit of 5
      hashtags: ["sousse", "deco", "jasmin", "faitmain", "broderie"],
    });
    expect(plan.fields).toEqual(["tagline", "categories", "hashtags"]);
  });

  it("leaves out an unknown category and what is already there", () => {
    const details = detailsOf({
      tagline: "Coussins, nappes et rideaux brodés à la main à Sousse.",
      categories: ["home"],
      hashtags: ["faitmain", "broderie", "sousse"],
    });
    const proposal = proposalOf({
      categories: { value: ["home", "garden"], source: "page_bio", words: ["coussin", "jardin"] },
      logo: null,
    });
    expect(prefillPlan(proposal, details, reference, 5)).toEqual({ patch: {}, fields: [] });
  });

  it("fills nothing the page does not give, and no hashtag when the shop is full", () => {
    const proposal = proposalOf({ tagline: null, categories: null, logo: null });
    const full = detailsOf({ hashtags: ["a1", "b2", "c3", "d4", "e5"] });
    expect(prefillPlan(proposal, full, reference, 5)).toEqual({ patch: {}, fields: [] });
    const plan = prefillPlan(proposal, detailsOf({ hashtags: ["lin"] }), reference, 2);
    expect(plan.patch).toEqual({ hashtags: ["lin", "faitmain"] });
  });

  it("lists what was taken out of the line in the note's order, never an unknown code", () => {
    expect(removedOf(proposalOf())).toEqual(["page_text", "hashtag", "phone_number"]);
    const odd = proposalOf({
      tagline: { value: "x", source: "page_bio", shortened: false, removed: ["emoji"] },
    });
    expect(removedOf(odd)).toEqual([]);
    expect(removedOf(proposalOf({ tagline: null }))).toEqual([]);
  });

  it("says why a page was not read only with a code it has words for", () => {
    expect(unreadReason("blocked")).toBe("blocked");
    expect(unreadReason("other_account")).toBe("other_account");
    expect(unreadReason("timeout")).toBeNull();
    expect(unreadReason(null)).toBeNull();
  });
});

describe("the proposal held apart", () => {
  it("keeps a change to a filled field with the proposal, the rest goes to the draft", () => {
    const held = { tagline: "Coussins brodés à Sousse.", hashtags: ["lin"] };
    expect(splitPatch({ tagline: "Coussins brodés.", store_type: "make" }, held)).toEqual({
      held: { tagline: "Coussins brodés." },
      rest: { store_type: "make" },
    });
    expect(splitPatch({ name: "Jasmin" }, {})).toEqual({ held: {}, rest: { name: "Jasmin" } });
  });

  it("hands the hook's actions to the button", () => {
    const setup = {
      prefill: { status: "idle" as const },
      fillFromPage: vi.fn().mockResolvedValue(undefined),
      keepPrefill: vi.fn().mockResolvedValue(undefined),
      undoPrefill: vi.fn(),
    };
    const props = prefillOf(setup);
    props.onFill();
    props.onKeep();
    props.onUndo();
    expect(props.state).toEqual({ status: "idle" });
    expect(setup.fillFromPage).toHaveBeenCalledOnce();
    expect(setup.keepPrefill).toHaveBeenCalledOnce();
    expect(setup.undoPrefill).toHaveBeenCalledOnce();
  });
});
