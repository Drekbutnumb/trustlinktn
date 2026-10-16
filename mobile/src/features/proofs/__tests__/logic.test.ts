/**
 * "Mes preuves"' rules on the phone: where a card's links lead, when a purchase or an order can be
 * filmed, the list kept up to date, the keep sheet's kinds and its "Garder", the words of every
 * error the recorder and the keep sheet can meet, the recording's type, what a claim takes from a
 * purchase; and the website's shared rules the screens lean on (the recorder's steps, the picker).
 */
import { describe, expect, it } from "@jest/globals";

import {
  appendPurchases,
  canFilmOrder,
  canFilmPurchase,
  canKeep,
  disputeLinkOf,
  filesOfPurchase,
  hasUsable,
  keepWordOf,
  kindsInOrder,
  orderLinkOf,
  recorderWordOf,
  recordingMime,
  replacePurchase,
  sourceOf,
  storeLinkOf,
  tunisToday,
} from "../logic";
import { RECORDER_START, pickerGroups, recorderStep, togglePick } from "../web/rules";

const order = (status = "confirmed", source = "market") => ({
  id: "o1",
  reference: "ORD-1",
  source,
  status,
});
const purchase = (over: Partial<Parameters<typeof canFilmPurchase>[0]> & { id?: string } = {}) => ({
  id: "p1",
  side: "buyer" as const,
  order: null as ReturnType<typeof order> | null,
  files: [] as { usable: boolean }[],
  files_max: 12,
  ...over,
});

describe("a purchase's card", () => {
  it("says where the purchase comes from", () => {
    expect(sourceOf({ order: null })).toBe("outside");
    expect(sourceOf({ order: order("confirmed", "market") })).toBe("market");
    expect(sourceOf({ order: order("confirmed", "book") })).toBe("book");
  });

  it("opens the order, in the store's view for Mes envois", () => {
    expect(orderLinkOf(purchase())).toBeNull();
    expect(orderLinkOf(purchase({ order: order() }))).toBe("/orders/o1");
    expect(orderLinkOf(purchase({ side: "store", order: order() }))).toBe("/orders/o1?as=store");
  });

  it("opens a claim about the other side with the purchase's files (the website's link)", () => {
    expect(disputeLinkOf(purchase())).toBe("/disputes/new?about=store&proofs=p1");
    expect(disputeLinkOf(purchase({ order: order() }))).toBe(
      "/disputes/new?about=store&order=o1&proofs=p1",
    );
    expect(disputeLinkOf(purchase({ side: "store", order: order() }))).toBe(
      "/disputes/new?about=buyer&order=o1&proofs=p1",
    );
  });

  it("offers the claim only while a file may still join one", () => {
    expect(hasUsable(purchase({ files: [{ usable: false }] }))).toBe(false);
    expect(hasUsable(purchase({ files: [{ usable: false }, { usable: true }] }))).toBe(true);
  });

  it("films a buyer's unboxing while there is room, a store's packing only while packed", () => {
    const states = ["confirmed", "shipped"];
    expect(canFilmPurchase(purchase(), states)).toBe(true);
    expect(canFilmPurchase(purchase({ files: [{ usable: true }], files_max: 1 }), states)).toBe(
      false,
    );
    expect(canFilmPurchase(purchase({ side: "store", order: order("shipped") }), states)).toBe(
      true,
    );
    expect(canFilmPurchase(purchase({ side: "store", order: order("delivered") }), states)).toBe(
      false,
    );
    expect(canFilmPurchase(purchase({ side: "store" }), states)).toBe(false);
    expect(canFilmOrder("buyer", "delivered", states)).toBe(true);
    expect(canFilmOrder("store", "pending_confirmation", states)).toBe(false);
    expect(canFilmOrder("store", "confirmed", states)).toBe(true);
  });

  it("keeps the list up to date: a changed purchase in place, a new one first, no twice", () => {
    const a = { id: "a", n: 1 };
    const b = { id: "b", n: 1 };
    expect(replacePurchase([a, b], { id: "b", n: 2 })).toEqual([a, { id: "b", n: 2 }]);
    expect(replacePurchase([a], b)).toEqual([b, a]);
    expect(replacePurchase(null, a)).toEqual([a]);
    expect(appendPurchases([a], [a, b])).toEqual([a, b]);
  });
});

describe("keeping files", () => {
  it("offers the usual kinds first, then the reference's order", () => {
    expect(kindsInOrder(["other", "payment_receipt", "chat_screenshot", "item_photo"])).toEqual([
      "chat_screenshot",
      "payment_receipt",
      "other",
      "item_photo",
    ]);
    expect(kindsInOrder(null)).toEqual([
      "chat_screenshot",
      "payment_receipt",
      "listing_screenshot",
    ]);
  });

  it("keeps a purchase outside with its link or a few words, files with one ready", () => {
    const base = { outside: true, store: "", label: "", ready: 0, sending: false };
    expect(canKeep(base)).toBe(false);
    expect(canKeep({ ...base, store: "instagram.com/chic" })).toBe(true);
    expect(canKeep({ ...base, label: "Robe noire" })).toBe(true);
    expect(canKeep({ ...base, label: "Robe noire", sending: true })).toBe(false);
    expect(canKeep({ ...base, outside: false })).toBe(false);
    expect(canKeep({ ...base, outside: false, ready: 1 })).toBe(true);
  });

  it("words the keep sheet's errors as the website does", () => {
    const codes = (c: string) => c === "rate_limited";
    for (const code of [
      "not_a_store",
      "store_or_label_required",
      "invalid_date",
      "proof_files_full",
      "kind_not_kept",
      "evidence_invalid",
      "file_too_large",
      "invalid_file_type",
    ])
      expect(keepWordOf(code, codes)).toEqual({ from: "keep", key: code });
    expect(keepWordOf("rate_limited", codes)).toEqual({ from: "codes", key: "rate_limited" });
    // a note on a purchase with an order never changes its store: the website's generic words
    expect(keepWordOf("fixed_by_order", codes)).toEqual({ from: "generic" });
  });

  it("dates a purchase in Tunisia", () => {
    // 23:30 UTC on the 15th is already the 16th in Tunis (UTC+1)
    expect(tunisToday(new Date("2026-10-15T23:30:00Z"))).toBe("2026-10-16");
  });
});

describe("the recorder", () => {
  it("words every error: the phone's own, the website's, else its generic line", () => {
    for (const code of ["camera_denied", "no_recorder", "cancelled", "invalid_file_type"])
      expect(recorderWordOf(code)).toEqual({ from: "app", key: code });
    for (const code of [
      "recording_too_late",
      "recording_expired",
      "order_state_invalid",
      "proof_files_full",
      "empty_recording",
      "rate_limited",
    ])
      expect(recorderWordOf(code)).toEqual({ from: "web", key: code });
    for (const code of [
      "recording_used",
      "recording_not_found",
      "invalid_purpose",
      "target_required",
      "fixed_by_order",
      "network_error",
    ])
      expect(recorderWordOf(code)).toEqual({ from: "web", key: "generic" });
  });

  it("sends the video with its own type when the session takes it", () => {
    expect(recordingMime("video/mp4", ["video/webm", "video/mp4"])).toBe("video/mp4");
    expect(recordingMime("VIDEO/MP4;codecs=avc1", ["video/mp4"])).toBe("video/mp4");
    // an iPhone's QuickTime film: not a recording type of the server
    expect(recordingMime("video/quicktime", ["video/webm", "video/mp4"])).toBeNull();
    expect(recordingMime("", ["video/mp4"])).toBeNull();
    expect(recordingMime(null, ["video/mp4"])).toBeNull();
  });

  it("follows the website's steps (shared): a run, a failure, again", () => {
    let s = recorderStep(RECORDER_START, { type: "ask" });
    expect(s.phase).toBe("camera");
    for (const type of ["camera_ok", "start", "opened", "stop", "sent"] as const)
      s = recorderStep(s, { type });
    expect(s.phase).toBe("done");
    // a late failure never undoes a kept video
    expect(recorderStep(s, { type: "fail", reason: "x" }).phase).toBe("done");
    expect(recorderStep(s, { type: "again" }).phase).toBe("camera");
    const failed = recorderStep(RECORDER_START, { type: "fail", reason: "camera_denied" });
    expect(failed).toEqual({ phase: "error", reason: "camera_denied" });
    expect(recorderStep(failed, { type: "ask" }).phase).toBe("camera");
  });
});

describe("a claim from a purchase", () => {
  const file = (id: string, purchaseId: string, withOrder: boolean, url: string | null = null) => ({
    id,
    purchase: {
      id: purchaseId,
      order: withOrder ? { id: `o-${purchaseId}` } : null,
      store_url: url,
    },
  });

  it("takes the purchase's files, ten at most", () => {
    const files = [
      ...Array.from({ length: 12 }, (_, i) => file(`f${i}`, "p1", false)),
      file("g", "p2", true),
    ];
    expect(filesOfPurchase(files, "p1").map((f) => f.id)).toHaveLength(10);
    expect(filesOfPurchase(files, "p2").map((f) => f.id)).toEqual(["g"]);
    expect(filesOfPurchase(files, "p3")).toEqual([]);
  });

  it("names the store by the link of a purchase outside the platform", () => {
    expect(storeLinkOf([file("a", "p1", true), file("b", "p2", false, "instagram.com/chic")])).toBe(
      "instagram.com/chic",
    );
    expect(storeLinkOf([file("a", "p1", true)])).toBeNull();
  });

  it("groups the picker by purchase, the claim's order first, ten picks at most (shared)", () => {
    const files = [file("a", "p1", false), file("b", "p2", true), file("c", "p1", false)];
    const groups = pickerGroups(files, "o-p2");
    expect(groups.map((g) => g.purchaseId)).toEqual(["p2", "p1"]);
    expect(groups[1]!.files.map((f) => f.id)).toEqual(["a", "c"]);
    expect(togglePick(["a"], "a", 2)).toEqual([]);
    expect(togglePick(["a", "b"], "c", 2)).toEqual(["a", "b"]);
  });
});
