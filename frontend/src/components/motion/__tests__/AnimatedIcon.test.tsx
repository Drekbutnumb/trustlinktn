/** @vitest-environment jsdom */
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AnimatedCheck,
  AnimatedShieldCheck,
  DrawIcon,
  DrawPath,
  ICON_PATHS,
} from "../AnimatedIcon";
import { stubInView, stubReducedMotion } from "./helpers";

beforeEach(() => {
  stubInView(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** motion draws a stroke by normalising the path to length 1 and animating its dash. */
const isUndrawn = (path: SVGPathElement) => path.getAttribute("pathLength") === "1";
/** A plain path: no dash was ever written, the stroke is simply there. */
const isPlain = (path: SVGPathElement) =>
  !path.hasAttribute("pathLength") &&
  !path.hasAttribute("stroke-dasharray") &&
  !path.hasAttribute("stroke-dashoffset");

describe("DrawIcon", () => {
  it("is the drawing's decorative 24 × 24 stroke frame", () => {
    const { container } = render(
      <DrawIcon className="text-muted">
        <path d="M0 0h24" />
      </DrawIcon>,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg.getAttribute("width")).toBe("24");
    expect(svg.getAttribute("height")).toBe("24");
    expect(svg.getAttribute("fill")).toBe("none");
    expect(svg.getAttribute("stroke")).toBe("currentColor");
    expect(svg.getAttribute("stroke-width")).toBe("2");
    expect(svg.getAttribute("stroke-linecap")).toBe("round");
    expect(svg.getAttribute("stroke-linejoin")).toBe("round");
    expect(svg.getAttribute("class")).toBe("text-muted");
    expect(svg.querySelectorAll("path")).toHaveLength(1);
  });

  it("takes a size and a stroke width", () => {
    const { container } = render(<DrawIcon size={40} strokeWidth={1.6} />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("40");
    expect(svg.getAttribute("height")).toBe("40");
    expect(svg.getAttribute("stroke-width")).toBe("1.6");
  });
});

describe("DrawPath", () => {
  it("starts undrawn, then draws itself on mount", async () => {
    const { container } = render(
      <svg>
        <DrawPath d={ICON_PATHS.check} delay={0} duration={0.02} data-testid="p" />
      </svg>,
    );
    const path = container.querySelector("path") as SVGPathElement;
    expect(path.getAttribute("d")).toBe(ICON_PATHS.check);
    expect(isUndrawn(path)).toBe(true);
    expect(path.getAttribute("stroke-dasharray")).toMatch(/^0(px)? 1(px)?$/);
    await waitFor(() => expect(path.getAttribute("stroke-dasharray")).toMatch(/^1(px)? 1(px)?$/));
  });

  it("waits for the viewport with trigger=inView", async () => {
    const { container, unmount } = render(
      <svg>
        <DrawPath d={ICON_PATHS.check} delay={0} duration={0.02} trigger="inView" />
      </svg>,
    );
    const offScreen = container.querySelector("path") as SVGPathElement;
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(offScreen.getAttribute("stroke-dasharray")).toMatch(/^0(px)? 1(px)?$/);
    unmount();

    stubInView(true);
    const visible = render(
      <svg>
        <DrawPath d={ICON_PATHS.check} delay={0} duration={0.02} trigger="inView" />
      </svg>,
    );
    const path = visible.container.querySelector("path") as SVGPathElement;
    await waitFor(() => expect(path.getAttribute("stroke-dasharray")).toMatch(/^1(px)? 1(px)?$/));
  });

  it("is simply drawn under reduced motion", () => {
    stubReducedMotion(true);
    const { container } = render(
      <svg>
        <DrawPath d={ICON_PATHS.check} />
        <DrawPath d={ICON_PATHS.shieldTick} trigger="inView" />
      </svg>,
    );
    const paths = Array.from(container.querySelectorAll("path"));
    expect(paths.map((path) => path.getAttribute("d"))).toEqual([
      ICON_PATHS.check,
      ICON_PATHS.shieldTick,
    ]);
    for (const path of paths) expect(isPlain(path)).toBe(true);
  });
});

describe("AnimatedCheck", () => {
  it("is an 18px tick in the green token", () => {
    const { container } = render(<AnimatedCheck />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("width")).toBe("18");
    expect(svg.getAttribute("stroke")).toBe("var(--green)");
    expect(svg.getAttribute("stroke-width")).toBe("2.8");
    const paths = svg.querySelectorAll("path");
    expect(paths).toHaveLength(1);
    expect(paths[0].getAttribute("d")).toBe(ICON_PATHS.check);
    expect(isUndrawn(paths[0])).toBe(true);
  });

  it("shows the full tick at once under reduced motion", () => {
    stubReducedMotion(true);
    const { container } = render(<AnimatedCheck size={24} stroke="currentColor" />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("24");
    expect(svg.getAttribute("stroke")).toBe("currentColor");
    const path = svg.querySelector("path") as SVGPathElement;
    expect(path.getAttribute("d")).toBe(ICON_PATHS.check);
    expect(isPlain(path)).toBe(true);
  });
});

describe("AnimatedShieldCheck", () => {
  it("is a static shield in the text colour with a green tick that draws itself", () => {
    const { container } = render(<AnimatedShieldCheck />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("40");
    expect(svg.getAttribute("stroke")).toBe("var(--text)");
    expect(svg.getAttribute("stroke-width")).toBe("1.6");
    const [shield, tick] = Array.from(svg.querySelectorAll("path"));
    expect(shield.getAttribute("d")).toBe(ICON_PATHS.shield);
    expect(isPlain(shield)).toBe(true);
    expect(tick.getAttribute("d")).toBe(ICON_PATHS.shieldTick);
    expect(tick.getAttribute("stroke")).toBe("var(--green)");
    expect(tick.getAttribute("stroke-width")).toBe("2.4");
    expect(isUndrawn(tick)).toBe(true);
  });

  it("can draw the shield outline too", () => {
    const { container } = render(<AnimatedShieldCheck drawShield />);
    const [shield, tick] = Array.from(container.querySelectorAll("path"));
    expect(shield.getAttribute("d")).toBe(ICON_PATHS.shield);
    expect(isUndrawn(shield)).toBe(true);
    expect(isUndrawn(tick)).toBe(true);
  });

  it("shows the finished icon under reduced motion", () => {
    stubReducedMotion(true);
    const { container } = render(<AnimatedShieldCheck drawShield />);
    const paths = Array.from(container.querySelectorAll("path"));
    expect(paths).toHaveLength(2);
    for (const path of paths) expect(isPlain(path)).toBe(true);
    expect(paths[1].getAttribute("stroke")).toBe("var(--green)");
  });
});
