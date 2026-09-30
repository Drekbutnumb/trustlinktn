/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { CornerBrackets, type BracketState } from "../CornerBrackets";
import { ProgressSegments, segmentFill } from "../ProgressSegments";

afterEach(cleanup);

const STATES: BracketState[] = ["idle", "scanning", "done", "locked"];

describe("CornerBrackets", () => {
  it("renders four decorative corners, idle by default", () => {
    const { container } = render(<CornerBrackets />);
    const host = container.firstElementChild as HTMLElement;
    expect(host.getAttribute("aria-hidden")).toBe("true");
    expect(host.dataset.state).toBe("idle");
    expect(host.querySelectorAll("[data-corner]")).toHaveLength(4);
  });

  it.each(STATES)("exposes the %s state for the stylesheet", (state) => {
    const { container } = render(<CornerBrackets state={state} />);
    expect((container.firstElementChild as HTMLElement).dataset.state).toBe(state);
  });

  it("follows the state through a scan (idle → scanning → done) and back", () => {
    const { container, rerender } = render(<CornerBrackets state="idle" />);
    const host = () => container.firstElementChild as HTMLElement;
    rerender(<CornerBrackets state="scanning" />);
    expect(host().dataset.state).toBe("scanning");
    rerender(<CornerBrackets state="done" />);
    expect(host().dataset.state).toBe("done");
    rerender(<CornerBrackets state="idle" />);
    expect(host().dataset.state).toBe("idle");
  });

  it("passes inset and corner size to CSS as custom properties", () => {
    const { container } = render(<CornerBrackets inset={12} size={18} />);
    const host = container.firstElementChild as HTMLElement;
    expect(host.style.getPropertyValue("--tl-brk-inset")).toBe("12px");
    expect(host.style.getPropertyValue("--tl-brk-size")).toBe("18px");
  });

  it("keeps consumer className and data attributes", () => {
    const { container } = render(<CornerBrackets className="extra" data-testid="brk" />);
    const host = container.firstElementChild as HTMLElement;
    expect(host.classList.contains("extra")).toBe(true);
    expect(host.dataset.testid).toBe("brk");
  });
});

describe("ProgressSegments", () => {
  it("fills segments before the active one, marks the active one, leaves the rest", () => {
    const { container } = render(<ProgressSegments count={4} active={2} />);
    const fills = Array.from(container.querySelectorAll("[data-fill]")).map(
      (el) => (el as HTMLElement).dataset.fill,
    );
    expect(fills).toEqual(["done", "done", "active", "todo"]);
  });

  it("fills everything when complete", () => {
    expect([0, 1, 2, 3].map((i) => segmentFill(i, 1, true))).toEqual([
      "done",
      "done",
      "done",
      "done",
    ]);
  });

  it("shows nothing started by default", () => {
    expect([0, 1, 2, 3].map((i) => segmentFill(i, -1, false))).toEqual([
      "todo",
      "todo",
      "todo",
      "todo",
    ]);
  });
});
