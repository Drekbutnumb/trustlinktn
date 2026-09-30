/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CountUp } from "../CountUp";
import { stubInView, stubReducedMotion } from "./helpers";

beforeEach(() => {
  stubInView(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CountUp", () => {
  it("renders a <span> showing the starting value while it is off screen", async () => {
    const onComplete = vi.fn();
    render(<CountUp to={3} onComplete={onComplete} className="font-mono" data-testid="count" />);
    const element = screen.getByTestId("count");
    expect(element.tagName).toBe("SPAN");
    expect(element.classList.contains("font-mono")).toBe(true);
    expect(element.textContent).toBe("0");
    // Nothing starts until it is visible.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(element.textContent).toBe("0");
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("starts from `from` and renders the tag given with `as`", () => {
    render(<CountUp as="p" from={10} to={12} data-testid="count" />);
    const element = screen.getByTestId("count");
    expect(element.tagName).toBe("P");
    expect(element.textContent).toBe("10");
  });

  it("counts to the final value once visible, then reports completion once", async () => {
    stubInView(true);
    const onComplete = vi.fn();
    render(<CountUp to={3} duration={0.05} onComplete={onComplete} data-testid="count" />);
    const element = screen.getByTestId("count");
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(element.textContent).toBe("3"));
  });

  it("keeps the decimals asked for", async () => {
    stubInView(true);
    render(<CountUp to={4.5} decimals={1} duration={0.05} data-testid="count" />);
    const element = screen.getByTestId("count");
    expect(element.textContent).toBe("0.0");
    await waitFor(() => expect(element.textContent).toBe("4.5"));
  });

  it("formats the value with `format`", async () => {
    stubInView(true);
    render(
      <CountUp
        to={3}
        duration={0.05}
        format={(value) => `${Math.round(value)}/3`}
        data-testid="count"
      />,
    );
    const element = screen.getByTestId("count");
    expect(element.textContent).toBe("0/3");
    await waitFor(() => expect(element.textContent).toBe("3/3"));
  });

  it("shows the final value at once under reduced motion, with no counting", async () => {
    stubReducedMotion(true);
    stubInView(true);
    const seen = new Set<string>();
    const onComplete = vi.fn();
    render(
      <CountUp
        to={7}
        duration={5}
        delay={5}
        format={(value) => {
          const text = String(value);
          seen.add(text);
          return text;
        }}
        onComplete={onComplete}
        data-testid="count"
      />,
    );
    // Set in the mount effect: no 5 s delay, no 5 s count.
    expect(onComplete).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("7"));
    // Only the start and the end were ever formatted: no intermediate value.
    expect(Array.from(seen).sort()).toEqual(["0", "7"]);
  });

  it("does not restart when only the onComplete callback changes", async () => {
    stubInView(true);
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(
      <CountUp to={2} duration={0.05} onComplete={first} data-testid="count" />,
    );
    await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
    rerender(<CountUp to={2} duration={0.05} onComplete={second} data-testid="count" />);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(second).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("count").textContent).toBe("2");
  });
});
