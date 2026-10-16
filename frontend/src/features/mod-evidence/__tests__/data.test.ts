import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import type { Box, QueueItem, Review } from "../api";
import {
  actionOf,
  ageLevel,
  applyFilter,
  blockersOf,
  boxTag,
  caseIdOf,
  casePath,
  countFilters,
  familyOf,
  flattenMeta,
  keyLabel,
  nextAfter,
  nextUndecided,
  partCounts,
  partOf,
  PROCESSING,
  PROCESSING_DOT,
  publishStateOf,
  rectFromDrag,
  sameClaim,
  shortId,
  toFrac,
  toPixels,
  visibleFilters,
  waitingOf,
  zoomStep,
} from "../data";

function item(id: string, over: Partial<QueueItem> = {}, ev: Partial<QueueItem["evidence"]> = {}) {
  return {
    evidence: {
      id,
      kind: "chat_screenshot",
      mime: "image/jpeg",
      size_bytes: 1000,
      status: "uploaded",
      strength_level: 1,
      reused_elsewhere: false,
      uploaded_at: "2026-10-07T03:36:45Z",
      processing_status: "done",
      viewable: true,
      shared_with_other_party: false,
      video: null,
      ...ev,
    },
    claim_id: "claim-1",
    claim_status: "submitted",
    entry_role: "claimant",
    entry_type: "opening",
    suggested_boxes: 0,
    ...over,
  } as QueueItem;
}

function box(id: string, x: number, y: number, status = "suggested", over: Partial<Box> = {}) {
  return {
    id,
    source: "ocr",
    kind: "phone",
    label: "phone",
    x,
    y,
    w: 40,
    h: 20,
    confidence: 0.9,
    status,
    ...over,
  } as Box;
}

function review(over: Partial<Review> = {}): Review {
  return {
    evidence: item("ev-1").evidence,
    processing_status: "done",
    width: 540,
    height: 960,
    metadata: null,
    reading: null,
    redactions: [],
    reporter_masks: [],
    keyframes: [],
    similar: [],
    published: false,
    claim_id: "claim-1",
    entry_role: "claimant",
    preview_url: "http://x/original",
    published_url: null,
    ...over,
  } as Review;
}

describe("the queue", () => {
  const items = [
    item("a", { suggested_boxes: 2 }),
    item("b", { entry_role: "respondent" }, { mime: "video/mp4" }),
    item("c", {}, { mime: "application/pdf", processing_status: "pending" }),
    item("d", { claim_id: "claim-2" }, { reused_elsewhere: true, kind: "item_photo" }),
  ];

  it("counts every filter from the loaded list", () => {
    const c = countFilters(items);
    expect(c.all).toBe(4);
    expect(c.toDecide).toBe(1);
    expect(c.replies).toBe(1);
    expect(c.images).toBe(2);
    expect(c.videos).toBe(1);
    expect(c.documents).toBe(1);
    expect(c.processing).toBe(1);
    expect(c.reused).toBe(1);
    expect(c.failed).toBe(0);
  });

  it("shows only the filters that hold something, plus all and the chosen one", () => {
    const c = countFilters(items);
    expect(visibleFilters(c, "all")).not.toContain("failed");
    expect(visibleFilters(c, "failed")).toContain("failed");
    expect(visibleFilters(c, "all")[0]).toBe("all");
  });

  it("filters, then searches ids, claim ids, kinds and their words", () => {
    expect(applyFilter(items, "videos", "").map((i) => i.evidence.id)).toEqual(["b"]);
    expect(applyFilter(items, "all", "item_").map((i) => i.evidence.id)).toEqual(["d"]);
    expect(applyFilter(items, "all", "claim-2").map((i) => i.evidence.id)).toEqual(["d"]);
    expect(
      applyFilter(items, "all", "photo de", (k) => (k === "item_photo" ? "Photo de l'article" : k)),
    ).toHaveLength(1);
    expect(applyFilter(items, "unknown", "")).toHaveLength(4);
  });

  it("finds the other files of the same claim", () => {
    expect(sameClaim(items, "claim-1", "a").map((i) => i.evidence.id)).toEqual(["b", "c"]);
    expect(sameClaim(items, null, "a")).toEqual([]);
  });

  it("opens the next file after a published one, else the one before", () => {
    expect(nextAfter(["a", "b", "c"], "b")).toBe("c");
    expect(nextAfter(["a", "b", "c"], "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(["a", "b"], "z")).toBe("a");
  });

  it("colours the wait after the thresholds", () => {
    const now = Date.parse("2026-10-07T12:00:00Z");
    expect(ageLevel("2026-10-07T10:00:00Z", now)).toBe("fresh");
    expect(ageLevel("2026-10-06T10:00:00Z", now)).toBe("warn");
    expect(ageLevel("2026-10-03T10:00:00Z", now)).toBe("late");
    expect(ageLevel(null, now)).toBe("fresh");
  });
});

describe("files and parts", () => {
  it("tells the family of a file from its type", () => {
    expect(familyOf("image/png")).toBe("image");
    expect(familyOf("video/mp4")).toBe("video");
    expect(familyOf("application/pdf")).toBe("pdf");
    expect(familyOf("text/plain")).toBe("other");
  });

  it("reads a part from the address, the masking tool by default", () => {
    expect(partOf("reading")).toBe("reading");
    expect(partOf("nope")).toBe("mask");
    expect(partOf(null)).toBe("mask");
  });

  it("puts the opened file in the address, with or without the locale", () => {
    expect(casePath("/moderation/evidence", "abc")).toBe("/moderation/evidence/abc");
    expect(casePath("/ar/moderation/evidence/old", "new")).toBe("/ar/moderation/evidence/new");
    expect(casePath("/en/moderation/evidence/old", null)).toBe("/en/moderation/evidence");
    expect(caseIdOf("/moderation/evidence/abc")).toBe("abc");
    expect(caseIdOf("/moderation/evidence")).toBeNull();
    expect(caseIdOf("/moderation/claims/abc")).toBeNull();
  });

  it("flattens the metadata into rows", () => {
    expect(
      flattenMeta({ width: 640, exif: { Software: "Snapseed 2.21" }, tags: ["a", "b"] }),
    ).toEqual([
      ["width", "640"],
      ["exif.Software", "Snapseed 2.21"],
      ["tags", "a, b"],
    ]);
    expect(flattenMeta(null)).toEqual([]);
  });

  it("shortens an id", () => {
    expect(shortId("0dccddf7-65b6-450f-867b-abb7367e0a68")).toBe("367e0a68");
  });
});

describe("the zones", () => {
  it("names a zone by what the words showed, else by its kind", () => {
    expect(boxTag({ kind: "other", label: "email" })).toBe("email");
    expect(boxTag({ kind: "face", label: null })).toBe("face");
    expect(boxTag({ kind: "unknown", label: null })).toBe("other");
    // a person's name proposed from the words (source "ai") and one a moderator drew
    expect(boxTag({ kind: "name", label: "name" })).toBe("name");
    expect(boxTag({ kind: "name", label: null })).toBe("name");
  });

  it("goes to the next zone to decide in reading order, around the end", () => {
    const boxes = [box("low", 0, 500), box("top", 0, 10), box("mid", 0, 200, "confirmed")];
    expect(nextUndecided(boxes, null)).toBe("top");
    expect(nextUndecided(boxes, "top")).toBe("low");
    expect(nextUndecided(boxes, "low")).toBe("top");
    expect(nextUndecided([box("x", 0, 0, "rejected")], null)).toBeNull();
  });

  it("turns a drag in any direction into a zone inside the image", () => {
    const d = rectFromDrag({ x: 0.5, y: 0.6 }, { x: 0.1, y: 0.2 });
    expect(d.x).toBeCloseTo(0.1);
    expect(d.y).toBeCloseTo(0.2);
    expect(d.w).toBeCloseTo(0.4);
    expect(d.h).toBeCloseTo(0.4);
    const r = rectFromDrag({ x: -0.2, y: 0.5 }, { x: 1.3, y: 0.5 });
    expect(r.x).toBe(0);
    expect(r.w).toBe(1);
  });

  it("sends a drawn zone in the image's own pixels, kept inside it", () => {
    expect(toPixels({ x: 0.1, y: 0.25, w: 0.5, h: 0.1 }, 540, 960, "phone")).toEqual({
      kind: "phone",
      x: 54,
      y: 240,
      w: 270,
      h: 96,
    });
    expect(toPixels({ x: 0.9, y: 0.9, w: 0.5, h: 0.5 }, 100, 100, "face")).toEqual({
      kind: "face",
      x: 90,
      y: 90,
      w: 10,
      h: 10,
    });
    expect(toPixels({ x: 0.1, y: 0.1, w: 0.001, h: 0.2 }, 540, 960, "other")).toBeNull();
  });

  it("places a zone in shares of the image", () => {
    expect(toFrac({ x: 54, y: 240, w: 270, h: 96 }, 540, 960)).toEqual({
      x: 0.1,
      y: 0.25,
      w: 0.5,
      h: 0.1,
    });
  });
});

describe("publishing", () => {
  it("says what waits: zones, the sender's zones, a video's faces", () => {
    const r = review({
      redactions: [box("a", 0, 0), box("b", 0, 10, "confirmed")],
      reporter_masks: [
        { x: 0, y: 0, w: 0.1, h: 0.1, px: null, decision: null },
        { x: 0, y: 0, w: 0.1, h: 0.1, px: null, decision: "adopted" },
      ],
    });
    expect(waitingOf(r)).toEqual({ boxes: 1, masks: 1, faces: 0, total: 2 });
    expect(blockersOf(r)).toEqual(["boxes", "masks"]);
    expect(blockersOf(review({ processing_status: "pending" }))).toEqual(["processing"]);
    expect(blockersOf(review())).toEqual([]);
  });

  it("never blocks a video or a document (published as it is)", () => {
    const video = review({
      evidence: item("v", {}, { mime: "video/mp4" }).evidence,
      redactions: [box("a", 0, 0)],
    });
    expect(blockersOf(video)).toEqual([]);
  });

  it("says in one word what the publish button waits for", () => {
    expect(publishStateOf(review({ published: true, redactions: [box("a", 0, 0)] }))).toBe(
      "published",
    );
    expect(publishStateOf(review({ redactions: [box("a", 0, 0)] }))).toBe("blocked");
    expect(publishStateOf(review({ processing_status: "pending" }))).toBe("blocked");
    expect(publishStateOf(review({ redactions: [box("a", 0, 0, "rejected")] }))).toBe("ready");
  });

  it("has the word that marks a late wait in the three languages", () => {
    for (const catalog of [fr, ar, en]) expect(catalog.modEvidence.common.late).toBeTruthy();
  });

  it("gives every processing state a dot, green only once it is over", () => {
    for (const state of PROCESSING) expect(PROCESSING_DOT[state]).toBeDefined();
    expect(Object.entries(PROCESSING_DOT).filter(([, dot]) => dot === "done")).toEqual([
      ["done", "done"],
    ]);
  });

  it("counts each part's number", () => {
    expect(partCounts(null)).toEqual({});
    const r = review({
      redactions: [box("a", 0, 0)],
      similar: [{ evidence_id: "x", distance: 2 }],
      reading: {
        text: "x",
        description: null,
        sources: [],
        phones: ["+21622123456"],
        handles: [],
        links: [],
        dates: ["2026-09-13"],
        amounts: [],
      },
    });
    expect(partCounts(r)).toEqual({ mask: 1, reading: 2, similar: 1 });
  });
});

describe("keys", () => {
  it("maps a key press to its action, in any case", () => {
    expect(actionOf("J")).toBe("down");
    expect(actionOf("k")).toBe("up");
    expect(actionOf("Enter")).toBe("open");
    expect(actionOf("=")).toBe("zoomIn");
    expect(actionOf("?")).toBe("help");
    expect(actionOf("q")).toBeNull();
  });

  it("spells keys for <Kbd>", () => {
    expect(keyLabel("j")).toBe("J");
    expect(keyLabel("Escape")).toBe("Esc");
    expect(keyLabel("Enter")).toBe("↵");
  });

  it("steps the zoom along its stops", () => {
    expect(zoomStep(1, 1)).toBe(1.5);
    expect(zoomStep(1, -1)).toBe(0.75);
    expect(zoomStep(4, 1)).toBe(4);
    expect(zoomStep(0.5, -1)).toBe(0.5);
  });
});
