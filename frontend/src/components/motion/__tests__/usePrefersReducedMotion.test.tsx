/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePrefersReducedMotion } from "../usePrefersReducedMotion";
import { stubReducedMotion } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Probe() {
  return <output data-testid="out">{usePrefersReducedMotion() ? "reduced" : "full"}</output>;
}

const out = () => screen.getByTestId("out").textContent;

describe("usePrefersReducedMotion", () => {
  it("is false when the visitor asked for nothing", () => {
    stubReducedMotion(false);
    render(<Probe />);
    expect(out()).toBe("full");
  });

  it("is true when the OS asks for reduced motion", () => {
    stubReducedMotion(true);
    render(<Probe />);
    expect(out()).toBe("reduced");
  });

  it("follows the preference live, both ways", () => {
    const preference = stubReducedMotion(false);
    render(<Probe />);
    expect(out()).toBe("full");
    act(() => preference.set(true));
    expect(out()).toBe("reduced");
    act(() => preference.set(false));
    expect(out()).toBe("full");
  });

  it("is false on the server whatever the preference, so the markup matches on hydration", () => {
    stubReducedMotion(true);
    expect(renderToString(<Probe />)).toContain("full");
  });

  it("is false where matchMedia does not exist", () => {
    vi.stubGlobal("matchMedia", undefined);
    render(<Probe />);
    expect(out()).toBe("full");
  });
});
