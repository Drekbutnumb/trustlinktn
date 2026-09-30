/** @vitest-environment jsdom */
/**
 * The decorative brand pieces: `LiveDot`, `DerjaStamp`, `Radar`, `ScanBeam`, `ScanlineOverlay`,
 * `Led`. CSS modules resolve to `{}` under Vitest, so these assert structure, ARIA, `data-*`
 * and the CSS custom properties the stylesheet reads, never class names.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DerjaStamp } from "../DerjaStamp";
import { Led } from "../Led";
import { LiveDot } from "../LiveDot";
import { Radar } from "../Radar";
import { ScanBeam } from "../ScanBeam";
import { ScanlineOverlay } from "../ScanlineOverlay";

afterEach(cleanup);

const host = (container: HTMLElement) => container.firstElementChild as HTMLElement;
const cssVar = (element: HTMLElement, name: string) => element.style.getPropertyValue(name);

describe("LiveDot", () => {
  it("is a decorative 10px dot inside its ring", () => {
    const { container } = render(<LiveDot />);
    const dot = host(container);
    expect(dot.tagName).toBe("SPAN");
    expect(dot.getAttribute("aria-hidden")).toBe("true");
    expect(cssVar(dot, "--tl-live")).toBe("10px");
    expect(dot.children).toHaveLength(2);
    expect(dot.textContent).toBe("");
  });

  it("takes a size and the consumer's class and style", () => {
    const { container } = render(<LiveDot size={14} className="extra" style={{ opacity: 0.5 }} />);
    const dot = host(container);
    expect(cssVar(dot, "--tl-live")).toBe("14px");
    expect(dot.classList.contains("extra")).toBe(true);
    expect(dot.style.opacity).toBe("0.5");
  });
});

describe("DerjaStamp", () => {
  it("holds one Arabic line, marked rtl and lang=ar, rotated -4° like the drawing", () => {
    const { container } = render(<DerjaStamp>ثبّت قبل ما تخلّص</DerjaStamp>);
    const stamp = host(container);
    expect(cssVar(stamp, "--tl-stamp-rot")).toBe("-4deg");
    const line = screen.getByText("ثبّت قبل ما تخلّص");
    expect(line.getAttribute("dir")).toBe("rtl");
    expect(line.getAttribute("lang")).toBe("ar");
    expect(stamp.contains(line)).toBe(true);
    // Real text: read by screen readers, in Arabic.
    expect(stamp.hasAttribute("aria-hidden")).toBe(false);
  });

  it("takes another rotation and passes attributes through", () => {
    const { container } = render(
      <DerjaStamp rotate={3} className="extra" title="Derja">
        x
      </DerjaStamp>,
    );
    const stamp = host(container);
    expect(cssVar(stamp, "--tl-stamp-rot")).toBe("3deg");
    expect(stamp.classList.contains("extra")).toBe(true);
    expect(stamp.getAttribute("title")).toBe("Derja");
  });
});

describe("Radar", () => {
  /** disc > [vertical axis, horizontal axis, sweep, 3 blips, centre] */
  const parts = (container: HTMLElement) => Array.from(host(container).children[0].children);
  const blips = (container: HTMLElement) => parts(container).slice(3, 6) as HTMLElement[];

  it("is decorative: a 150px disc with two axes, a sweep, three blips and a centre", () => {
    const { container } = render(<Radar />);
    const radar = host(container);
    expect(radar.getAttribute("aria-hidden")).toBe("true");
    expect(cssVar(radar, "--tl-radar")).toBe("150px");
    // No caption unless a label is given.
    expect(radar.children).toHaveLength(1);
    expect(parts(container)).toHaveLength(7);
    expect(radar.textContent).toBe("");
  });

  it("places the blips at the drawing's coordinates, each with its own delay", () => {
    const { container } = render(<Radar />);
    expect(
      blips(container).map((blip) => [
        blip.style.left,
        blip.style.top,
        blip.style.width,
        blip.style.animationDelay,
      ]),
    ).toEqual([
      ["96px", "44px", "5px", "0s"],
      ["52px", "98px", "5px", "0.5s"],
      ["110px", "104px", "4px", "0.9s"],
    ]);
  });

  it("scales the blips with the disc", () => {
    const { container } = render(<Radar size={300} />);
    expect(cssVar(host(container), "--tl-radar")).toBe("300px");
    const [first] = blips(container);
    expect([first.style.left, first.style.top, first.style.width, first.style.height]).toEqual([
      "192px",
      "88px",
      "10px",
      "10px",
    ]);
  });

  it("shows the caption from the messages under the disc", () => {
    const { container } = render(<Radar label="EN ATTENTE" className="extra" />);
    const radar = host(container);
    expect(radar.children).toHaveLength(2);
    expect(radar.lastElementChild?.textContent).toBe("EN ATTENTE");
    expect(radar.classList.contains("extra")).toBe(true);
  });
});

describe("ScanBeam", () => {
  it("is a decorative 90px beam using the console's --beam token by default", () => {
    const { container } = render(<ScanBeam />);
    const beam = host(container);
    expect(beam.getAttribute("aria-hidden")).toBe("true");
    expect(cssVar(beam, "--tl-beam-h")).toBe("90px");
    // No override: the stylesheet falls back to the theme token.
    expect(cssVar(beam, "--tl-beam-bg")).toBe("");
  });

  it("builds a stronger beam from the red token when an intensity is given (AI card: 26px, 35 %)", () => {
    const { container } = render(<ScanBeam height={26} intensity={0.35} className="extra" />);
    const beam = host(container);
    expect(cssVar(beam, "--tl-beam-h")).toBe("26px");
    expect(beam.classList.contains("extra")).toBe(true);
    expect(cssVar(beam, "--tl-beam-bg")).toBe(
      "linear-gradient(180deg, transparent, color-mix(in srgb, var(--red) 35%, transparent), transparent)",
    );
  });
});

describe("ScanlineOverlay", () => {
  it("is an empty decorative layer that keeps the consumer's attributes", () => {
    const { container } = render(<ScanlineOverlay className="extra" data-testid="lines" />);
    const layer = host(container);
    expect(layer.tagName).toBe("DIV");
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.classList.contains("extra")).toBe(true);
    expect(layer.dataset.testid).toBe("lines");
    expect(layer.textContent).toBe("");
  });
});

describe("Led", () => {
  it("is a decorative 7px light, off by default", () => {
    const { container } = render(<Led />);
    const led = host(container);
    expect(led.tagName).toBe("SPAN");
    expect(led.getAttribute("aria-hidden")).toBe("true");
    expect(led.dataset.on).toBe("false");
    expect(cssVar(led, "--tl-led")).toBe("7px");
  });

  it("exposes its lit state to the stylesheet and follows it", () => {
    const { container, rerender } = render(<Led on />);
    expect(host(container).dataset.on).toBe("true");
    rerender(<Led on={false} />);
    expect(host(container).dataset.on).toBe("false");
  });

  it("takes a size, blink and the consumer's class", () => {
    const { container } = render(<Led on blink size={9} className="extra" />);
    const led = host(container);
    expect(cssVar(led, "--tl-led")).toBe("9px");
    expect(led.classList.contains("extra")).toBe(true);
    expect(led.dataset.on).toBe("true");
  });
});
