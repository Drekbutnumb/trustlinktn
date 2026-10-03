import { describe, expect, it } from "vitest";

import fr from "../../../../../../messages/fr.json";
import {
  codeTime,
  currentStep,
  digitsOf,
  kindOf,
  sizeParts,
  stepsOf,
  viewOf,
  type WindowView,
} from "../view";
import { hereStore, pageStore } from "./fixtures";

describe("viewOf", () => {
  it("a page elsewhere: the code, then what the reading says", () => {
    expect(viewOf(pageStore())).toBe("code");
    expect(viewOf(pageStore({ state: "checking" }))).toBe("checking");
    expect(viewOf(pageStore({ last_check_result: "code_not_found" }))).toBe("notfound");
    expect(viewOf(pageStore({ last_check_result: "blocked" }))).toBe("notfound");
    expect(viewOf(pageStore({ last_check_result: "error" }))).toBe("notfound");
    expect(viewOf(pageStore({ last_check_result: "store_already_verified" }))).toBe("taken");
    expect(viewOf(pageStore({ state: "review" }))).toBe("review");
    expect(viewOf(pageStore({ state: "refused", refused_reason: "x" }))).toBe("refused");
    expect(viewOf(pageStore({ state: "expired" }))).toBe("renew");
    expect(viewOf(pageStore({ state: "none", challenge_id: null, code: null }))).toBe("start");
    expect(viewOf(pageStore({ state: "verified", code: null }))).toBe("done");
  });

  it("what the window knows first: a check on its way, a page taken", () => {
    expect(viewOf(pageStore(), { checking: true, taken: false })).toBe("checking");
    expect(viewOf(pageStore({ state: "expired" }), { checking: false, taken: true })).toBe("taken");
    // verified always wins
    expect(viewOf(pageStore({ state: "verified" }), { checking: true, taken: true })).toBe("done");
  });

  it("a store born here: the e-mail, then the seal", () => {
    expect(kindOf(hereStore())).toBe("here");
    expect(viewOf(hereStore())).toBe("mail");
    expect(viewOf(hereStore({ state: "verified" }))).toBe("done");
  });
});

describe("the steps on the left", () => {
  const value = (view: WindowView) => stepsOf("page", view).map((s) => `${s.value}:${s.state}`);

  it("follow the drawing's states (2 done, 1 current, 0 to come)", () => {
    expect(value("code")).toEqual(["todo:1", "idle:0", "todo:0"]);
    expect(value("checking")).toEqual(["done:2", "checking:1", "todo:0"]);
    expect(value("notfound")).toEqual(["done:2", "notfound:1", "todo:0"]);
    expect(value("done")).toEqual(["done:2", "found:2", "page:2"]);
    expect(stepsOf("here", "mail").map((s) => `${s.id}:${s.value}:${s.state}`)).toEqual([
      "email:todo:1",
      "verified:todo:0",
    ]);
    expect(stepsOf("here", "done").map((s) => `${s.value}:${s.state}`)).toEqual([
      "done:2",
      "here:2",
    ]);
    expect(currentStep("page", "renew")).toBe(0);
    expect(currentStep("page", "review")).toBe(1);
  });

  it("every step line exists in the French catalog", () => {
    const views: WindowView[] = [
      "code",
      "checking",
      "notfound",
      "review",
      "taken",
      "refused",
      "renew",
      "start",
      "mail",
      "done",
    ];
    const steps = fr.setup.window.steps as Record<string, Record<string, string>>;
    for (const kind of ["page", "here"] as const) {
      for (const view of views) {
        for (const step of stepsOf(kind, view)) {
          expect(
            steps[step.id]?.[step.value],
            `${kind} ${view} ${step.id}.${step.value}`,
          ).toBeTruthy();
        }
      }
    }
    for (const view of views) expect(fr.setup.window.titles[view]).toBeTruthy();
  });
});

describe("codeTime", () => {
  it("hours, two-digit minutes and the share of 48 h left", () => {
    const now = Date.parse("2026-10-03T10:00:00Z");
    const time = codeTime("2026-10-05T09:58:00Z", now);
    expect(time).toEqual({ hours: 47, minutes: "58", ratio: expect.closeTo(0.9993, 3) });
    expect(codeTime("2026-10-03T10:05:00Z", now)?.minutes).toBe("05");
    expect(codeTime("2026-10-03T09:00:00Z", now)).toEqual({ hours: 0, minutes: "00", ratio: 0 });
    expect(codeTime(null, now)).toBeNull();
    expect(codeTime("not a date", now)).toBeNull();
  });
});

describe("sizeParts", () => {
  it("Ko under 1 Mo, Mo with one decimal above (drawing pickFile)", () => {
    expect(sizeParts(356_352)).toEqual({ unit: "sizeKo", value: 348 });
    expect(sizeParts(10)).toEqual({ unit: "sizeKo", value: 1 });
    expect(sizeParts(1_258_291)).toEqual({ unit: "sizeMo", value: 1.2 });
  });
});

describe("digitsOf", () => {
  it("keeps digits only, at most six", () => {
    expect(digitsOf("Code : 123 456", 6)).toBe("123456");
    expect(digitsOf("12a3", 6)).toBe("123");
    expect(digitsOf("12345678", 6)).toBe("123456");
  });
});
