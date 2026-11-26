import { describe, expect, it } from "vitest";

import {
  aboutOf,
  boxBetween,
  canSend,
  checklist,
  directionOf,
  isPrivateTarget,
  kindForFile,
  limitReached,
  maskNational,
  masksToSave,
  moveBox,
  numbersIn,
  orderDay,
  readMasks,
  refusalOf,
  timelineOf,
  wantedRows,
  type ClaimDraftState,
  duplicateOf,
  screenshotInPhotoSlot,
  SCREENSHOT_KIND,
  showsNoProduct,
} from "../rules";

const base: ClaimDraftState = {
  about: "store",
  targetOk: true,
  title: "Robe reçue dans une autre couleur",
  text: "Commandée beige le 12/09, reçue marron le 15/09, la boutique dit que c'est la lumière.",
  incidentDate: "2026-09-12",
  labels: [],
  required: [["chat_screenshot"]],
  proofs: [{ id: "e1", kind: "chat_screenshot", image: true, toMask: false, masked: false }],
  minPhotos: 1,
  consent: true,
};

describe("checklist", () => {
  it("is ready when every check passes", () => {
    const checks = checklist(base, "2026-10-05");
    expect(checks.every((c) => c.state === "ok")).toBe(true);
    expect(canSend(checks)).toBe(true);
  });

  it("needs a photo: a PDF alone is not enough", () => {
    const s = {
      ...base,
      proofs: [{ id: "e2", kind: "chat_screenshot", image: false, toMask: false, masked: false }],
    };
    const checks = checklist(s, "2026-10-05");
    expect(checks.find((c) => c.key === "photo")?.state).toBe("todo");
    expect(canSend(checks)).toBe(false);
  });

  it("a date in the future and label words stop it; masking only warns", () => {
    const s = {
      ...base,
      incidentDate: "2026-12-01",
      labels: ["arnaqueur"],
      proofs: [{ ...base.proofs[0], toMask: true }],
    };
    const checks = checklist(s, "2026-10-05");
    expect(checks.find((c) => c.key === "date")?.state).toBe("todo");
    expect(checks.find((c) => c.key === "facts")?.state).toBe("warn");
    expect(checks.find((c) => c.key === "masking")).toEqual({
      key: "masking",
      state: "warn",
      n: 1,
    });
    expect(canSend(checks)).toBe(false);
  });

  it("an empty form ticks nothing: no words, no proof yet", () => {
    const empty = {
      ...base,
      targetOk: false,
      title: "",
      text: "",
      incidentDate: "",
      required: [],
      proofs: [],
      consent: false,
    };
    const checks = checklist(empty, "2026-10-05");
    expect(checks.filter((c) => c.state === "ok")).toEqual([]);
    expect(canSend(checks)).toBe(false);
  });

  it("sending waits for 'J'ai compris qui verra quoi'", () => {
    const checks = checklist({ ...base, consent: false }, "2026-10-05");
    expect(checks.at(-1)).toEqual({ key: "consent", state: "todo" });
    expect(canSend(checks)).toBe(false);
  });

  it("a type's evidence groups need one kind each", () => {
    const s = { ...base, required: [["chat_screenshot"], ["item_photo", "unboxing_video"]] };
    expect(checklist(s, "2026-10-05").find((c) => c.key === "required")?.state).toBe("todo");
    const more = {
      ...s,
      proofs: [
        ...base.proofs,
        { id: "e3", kind: "unboxing_video", image: false, toMask: false, masked: false },
      ],
    };
    expect(checklist(more, "2026-10-05").find((c) => c.key === "required")?.state).toBe("ok");
  });

  it("knows the direction and finds numbers to mask", () => {
    expect(directionOf("company")).toBe("to_delivery");
    expect(directionOf("buyer")).toBe("seller_to_buyer");
    expect(numbersIn("J'ai écrit sur 98 100 200 puis +216 22 123 456.")).toEqual([
      "98 100 200",
      "+216 22 123 456",
    ]);
  });
});

describe("who", () => {
  it("reads a pre-filled claim's direction back", () => {
    expect(aboutOf("to_delivery")).toBe("company");
    expect(aboutOf("seller_to_buyer")).toBe("buyer");
    expect(aboutOf("buyer_to_seller")).toBe("store");
    expect(aboutOf("sideways")).toBeNull();
  });

  it("keeps people private: numbers, buyers, delivery agents (hard rule)", () => {
    expect(isPrivateTarget("store", "company")).toBe(false);
    expect(isPrivateTarget("company", "company")).toBe(false);
    expect(isPrivateTarget("company", "agent")).toBe(true);
    expect(isPrivateTarget("number", "company")).toBe(true);
    expect(isPrivateTarget("buyer", "company")).toBe(true);
  });

  it("never names a number in full", () => {
    expect(maskNational("29510107")).toBe("•• ••• 107");
  });
});

describe("proofs", () => {
  it("lists the type's groups as required, then the advised kinds", () => {
    const rows = wantedRows(
      [["chat_screenshot"], ["item_photo", "unboxing_video"]],
      ["chat_screenshot", "payment_receipt"],
      ["unboxing_video"],
    );
    expect(rows).toEqual([
      { kinds: ["chat_screenshot"], required: true, ok: false },
      { kinds: ["item_photo", "unboxing_video"], required: true, ok: true },
      { kinds: ["payment_receipt"], required: false, ok: false },
    ]);
  });

  it("leaves out kinds the reference does not have", () => {
    const rows = wantedRows([], ["chat_screenshot", "gone_kind"], [], new Set(["chat_screenshot"]));
    expect(rows.map((r) => r.kinds)).toEqual([["chat_screenshot"]]);
  });

  it("sends a video as the row's video kind, a picture as the other", () => {
    expect(kindForFile(["item_photo", "unboxing_video"], "video/mp4")).toBe("unboxing_video");
    expect(kindForFile(["item_photo", "unboxing_video"], "image/png")).toBe("item_photo");
    expect(kindForFile(["chat_screenshot"], "video/mp4")).toBe("chat_screenshot");
  });

  it("names why a file was refused", () => {
    expect(refusalOf("invalid_file_type")).toEqual({ reason: "format" });
    expect(refusalOf("file_too_large", { max_mb: 20 })).toEqual({ reason: "size", maxMb: 20 });
    expect(refusalOf("upload_missing")).toEqual({ reason: "other" });
  });
});

describe("masking", () => {
  const proposed = [
    { x: 0.1, y: 0.1, w: 0.2, h: 0.05 },
    { x: 0.5, y: 0.6, w: 0.3, h: 0.1 },
  ];

  it("reads saved masks back as toggles and drawn zones", () => {
    const saved = [proposed[1], { x: 0.05, y: 0.9, w: 0.1, h: 0.05 }];
    const read = readMasks(saved, proposed);
    expect(read.hidden).toEqual([false, true]);
    expect(read.drawn).toEqual([{ x: 0.05, y: 0.9, w: 0.1, h: 0.05 }]);
    expect(masksToSave(proposed, read.hidden, read.drawn)).toEqual(saved);
  });

  it("draws inside the image and keeps a moved zone in it", () => {
    expect(boxBetween(0.5, 0.5, 0.2, 0.3)).toEqual({ x: 0.2, y: 0.3, w: 0.3, h: 0.2 });
    expect(boxBetween(0.5, 0.5, 0.501, 0.9)).toBeNull();
    expect(boxBetween(-1, 0.2, 0.3, 2)).toEqual({ x: 0, y: 0.2, w: 0.3, h: 0.8 });
    expect(moveBox({ x: 0.8, y: 0.1, w: 0.3, h: 0.1 }, 0.5, -1)).toEqual({
      x: 0.7,
      y: 0,
      w: 0.3,
      h: 0.1,
    });
  });
});

describe("a delivery report's storyline", () => {
  it("sends the lines with a day and a text, to the minute", () => {
    expect(
      timelineOf([
        { date: "2026-09-18", time: "", text: " Colis remis au livreur " },
        { date: "2026-09-20", time: "14:30", text: "Livreur injoignable" },
        { date: "", time: "", text: "sans jour" },
        { date: "2026-09-21", time: "", text: "  " },
      ]),
    ).toEqual([
      { at: "2026-09-18T00:00:00", event: "Colis remis au livreur" },
      { at: "2026-09-20T14:30:00", event: "Livreur injoignable" },
    ]);
    expect(timelineOf([])).toBeNull();
  });
});

describe("the day limit and an order's day", () => {
  it("says when today's limit is reached", () => {
    expect(limitReached({ filed_today: 4, claims_per_user_per_day: 5 })).toBe(false);
    expect(limitReached({ filed_today: 5, claims_per_user_per_day: 5 })).toBe(true);
    expect(limitReached({ filed_today: 0, claims_per_user_per_day: 0 })).toBe(false);
  });

  it("takes the order's last step, never a day in the future", () => {
    expect(orderDay("2026-09-20T10:00:00Z", "2026-09-12T08:00:00Z", "2026-10-05")).toBe(
      "2026-09-20",
    );
    expect(orderDay(null, "2026-09-12T08:00:00Z", "2026-10-05")).toBe("2026-09-12");
    expect(orderDay("2026-11-01T10:00:00Z", "2026-09-12T08:00:00Z", "2026-10-05")).toBe(
      "2026-10-05",
    );
  });
});

describe("the same file twice and a screenshot in the photo slot", () => {
  const proofs = [
    { id: "ev-1", key: "a" },
    { id: "ev-2", key: "b" },
    { id: "", key: "new" },
  ];

  it("names the earlier proof that has the same bytes", () => {
    expect(duplicateOf(proofs, "ev-2", "new")).toBe(2);
    expect(duplicateOf(proofs, "ev-9", "new")).toBeNull();
    expect(duplicateOf(proofs, null, "new")).toBeNull();
    expect(duplicateOf([{ id: "ev-1", key: "a" }], "ev-1", "a")).toBeNull();
  });

  it("warns only for a screenshot filed as a photo of the item, until it is kept", () => {
    expect(screenshotInPhotoSlot({ kind: "item_photo", looksLike: "screenshot" })).toBe(true);
    expect(
      screenshotInPhotoSlot({ kind: "item_photo", looksLike: "screenshot", kindKept: true }),
    ).toBe(false);
    expect(screenshotInPhotoSlot({ kind: "item_photo", looksLike: "photo" })).toBe(false);
    expect(screenshotInPhotoSlot({ kind: "chat_screenshot", looksLike: "screenshot" })).toBe(false);
    expect(SCREENSHOT_KIND).toBe("chat_screenshot");
  });
});

describe("showsNoProduct", () => {
  it("refuses only a photo of the item in which no product is seen", () => {
    expect(showsNoProduct({ kind: "item_photo", looksLike: "no_product" })).toBe(true);
    expect(showsNoProduct({ kind: "item_photo", looksLike: "photo" })).toBe(false);
    expect(showsNoProduct({ kind: "chat_screenshot", looksLike: "no_product" })).toBe(false);
    expect(showsNoProduct({ kind: "item_photo", looksLike: null })).toBe(false);
  });
});
