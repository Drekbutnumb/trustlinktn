// @vitest-environment node
import { describe, expect, it } from "vitest";

import { moduleState } from "../hooks";

/** Feature detection (api map intro): only a 404 on the module's probe hides the module. */
describe("moduleState", () => {
  it("is unknown until the probe answered", () => {
    expect(moduleState({ status: "idle", data: null })).toBe("unknown");
    expect(moduleState({ status: "loading", data: null })).toBe("unknown");
  });

  it("is off when the probe resolved null (404: the module is switched off)", () => {
    expect(moduleState({ status: "ready", data: null })).toBe("off");
  });

  it("is on when the probe answered", () => {
    expect(moduleState({ status: "ready", data: { post_kinds: [] } })).toBe("on");
    expect(moduleState({ status: "ready", data: true })).toBe("on");
  });

  it("stays on when the probe failed for another reason (backend down or starting)", () => {
    expect(moduleState({ status: "error", data: null })).toBe("on");
  });
});
