import { describe, expect, it } from "vitest";

import { RECORDER_CODECS } from "../data";
import {
  RECORDER_START,
  baseMime,
  busyRecording,
  clockLabel,
  fitsWindow,
  hasRoom,
  packingAllowed,
  pickRecorderMime,
  pickerGroups,
  purchaseName,
  recorderStep,
  secondsLeft,
  shortHash,
  togglePick,
  windowSeconds,
  type RecorderEvent,
  type RecorderState,
} from "../rules";

const T0 = "2026-10-16T10:00:00Z";
const at = (s: number) => new Date(Date.parse(T0) + s * 1000).toISOString();

describe("the recorder's container", () => {
  it("takes the first type of the server's list the device records, best codec first", () => {
    const chrome = (m: string) => m.startsWith("video/webm");
    expect(pickRecorderMime(["video/webm", "video/mp4"], chrome)).toBe(
      RECORDER_CODECS["video/webm"][0],
    );
    const safari = (m: string) => m === "video/mp4";
    expect(pickRecorderMime(["video/webm", "video/mp4"], safari)).toBe("video/mp4");
    expect(pickRecorderMime(["video/webm"], () => false)).toBeNull();
    // a browser that throws on a type it does not know
    const throws = (m: string) => {
      if (m.includes("vp9")) throw new Error("unknown");
      return m.startsWith("video/webm");
    };
    expect(pickRecorderMime(["video/webm"], throws)).toBe("video/webm;codecs=vp8,opus");
  });

  it("drops the codecs when it names the type", () => {
    expect(baseMime("video/webm;codecs=vp9,opus")).toBe("video/webm");
    expect(baseMime(" VIDEO/MP4 ")).toBe("video/mp4");
  });
});

describe("the clock", () => {
  it("counts down to zero and never below", () => {
    expect(secondsLeft(0, 0, 120)).toBe(120);
    expect(secondsLeft(0, 30_200, 120)).toBe(90);
    expect(secondsLeft(0, 200_000, 120)).toBe(0);
  });

  it("writes minutes and seconds", () => {
    expect(clockLabel(0)).toBe("0:00");
    expect(clockLabel(42)).toBe("0:42");
    expect(clockLabel(125)).toBe("2:05");
  });
});

describe("a recording's server times (mirror of the backend)", () => {
  it("measures the window", () => {
    expect(windowSeconds(T0, at(31))).toBe(31);
    expect(windowSeconds(at(5), T0)).toBe(0);
  });

  it("a video longer than the window plus the slack was filmed before", () => {
    expect(fitsWindow(30, T0, at(31), 20)).toBe(true);
    expect(fitsWindow(51, T0, at(31), 20)).toBe(true);
    expect(fitsWindow(52, T0, at(31), 20)).toBe(false);
    expect(fitsWindow(null, T0, at(31), 20)).toBeNull();
  });

  it("shows a fingerprint by its ends", () => {
    const hex = "3f9a1c2b".padEnd(60, "0") + "d41e";
    expect(shortHash(hex)).toBe("3f9a1c2b…d41e");
    expect(shortHash(null)).toBe("");
    expect(shortHash("abcd")).toBe("abcd");
  });
});

describe("the recorder's steps", () => {
  const run = (events: RecorderEvent[], from: RecorderState = RECORDER_START) =>
    events.reduce(recorderStep, from);

  it("goes camera, ready, opening, recording, sending, done", () => {
    const end = run([
      { type: "ask" },
      { type: "camera_ok" },
      { type: "start" },
      { type: "opened" },
      { type: "stop" },
      { type: "sent" },
    ]);
    expect(end).toEqual({ phase: "done", reason: null });
  });

  it("ignores an event that does not fit the step", () => {
    expect(run([{ type: "stop" }])).toEqual(RECORDER_START);
    expect(run([{ type: "ask" }, { type: "start" }]).phase).toBe("camera");
  });

  it("keeps why it failed, and starts again from the camera", () => {
    const failed = run([{ type: "ask" }, { type: "fail", reason: "camera_denied" }]);
    expect(failed).toEqual({ phase: "error", reason: "camera_denied" });
    expect(recorderStep(failed, { type: "again" })).toEqual({ phase: "camera", reason: null });
    // a kept video stays kept
    const done: RecorderState = { phase: "done", reason: null };
    expect(recorderStep(done, { type: "fail", reason: "x" })).toBe(done);
  });

  it("can't be closed while a recording runs or goes up", () => {
    expect(["opening", "recording", "sending"].every((p) => busyRecording(p as never))).toBe(true);
    expect(busyRecording("ready")).toBe(false);
    expect(busyRecording("done")).toBe(false);
  });
});

describe("purchases", () => {
  it("are named by their words, else their store, else their order", () => {
    const base = { order: null, store: null, store_url: null, label: null };
    expect(purchaseName({ ...base, label: "Robe noire" })).toBe("Robe noire");
    expect(purchaseName({ ...base, store: { name: "Chic Store" } })).toBe("Chic Store");
    expect(purchaseName({ ...base, store_url: "instagram.com/x" })).toBe("instagram.com/x");
    expect(purchaseName({ ...base, order: { reference: "ORD-1" } })).toBe("ORD-1");
  });

  it("keep files up to their limit", () => {
    expect(hasRoom({ files: [1, 2], files_max: 3 })).toBe(true);
    expect(hasRoom({ files: [1, 2, 3], files_max: 3 })).toBe(false);
  });

  it("a store films its packing only while the order is packed", () => {
    expect(packingAllowed("confirmed", ["confirmed", "shipped"])).toBe(true);
    expect(packingAllowed("pending_confirmation", ["confirmed", "shipped"])).toBe(false);
  });
});

describe("the picker", () => {
  const file = (id: string, purchase: string, order: string | null = null) => ({
    id,
    purchase: { id: purchase, order: order ? { id: order } : null },
  });

  it("groups by purchase in the server's order, the claim's order first", () => {
    const files = [file("a", "p1"), file("b", "p2", "o2"), file("c", "p1")];
    expect(pickerGroups(files).map((g) => [g.purchaseId, g.files.map((f) => f.id)])).toEqual([
      ["p1", ["a", "c"]],
      ["p2", ["b"]],
    ]);
    expect(pickerGroups(files, "o2").map((g) => g.purchaseId)).toEqual(["p2", "p1"]);
  });

  it("picks and unpicks, never more than allowed", () => {
    expect(togglePick([], "a", 2)).toEqual(["a"]);
    expect(togglePick(["a"], "a", 2)).toEqual([]);
    expect(togglePick(["a", "b"], "c", 2)).toEqual(["a", "b"]);
  });
});
