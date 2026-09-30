/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Logo, LogoMark } from "../Logo";
import { TunisiaFlag } from "../TunisiaFlag";

afterEach(cleanup);

describe("LogoMark", () => {
  it("is the decorative two-links mark: one link in the red token, one in the text colour", () => {
    const { container } = render(<LogoMark />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("width")).toBe("34");
    expect(svg.getAttribute("height")).toBe("34");
    expect(svg.getAttribute("viewBox")).toBe("0 0 34 34");
    const links = Array.from(svg.querySelectorAll("rect"));
    expect(links.map((link) => link.getAttribute("stroke"))).toEqual([
      "var(--red)",
      "currentColor",
    ]);
    for (const link of links) expect(link.getAttribute("stroke-width")).toBe("2.6");
  });

  it("takes the assistant button's size and stroke", () => {
    const { container } = render(<LogoMark size={24} strokeWidth={2.8} className="extra" />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg.getAttribute("width")).toBe("24");
    expect(svg.getAttribute("height")).toBe("24");
    expect(svg.classList.contains("extra")).toBe(true);
    expect(svg.querySelector("rect")?.getAttribute("stroke-width")).toBe("2.8");
  });
});

describe("Logo", () => {
  it("renders the mark, the TrustLinkTN wordmark and the named flag", () => {
    const { container } = render(<Logo />);
    const logo = container.firstElementChild as HTMLElement;
    expect(logo.tagName).toBe("SPAN");
    expect(logo.textContent).toBe("TrustLinkTN");
    // Header size of the drawing: 34px mark, 22px text, 28px flag.
    expect(logo.querySelector('svg[aria-hidden="true"]')?.getAttribute("width")).toBe("34");
    expect(logo.style.getPropertyValue("--tl-logo-fs")).toBe("22px");
    expect(logo.style.getPropertyValue("--tl-logo-gap")).toBe("12px");
    const flag = screen.getByRole("img", { name: "Tunisie" });
    expect(flag.getAttribute("width")).toBe("28");
  });

  it.each([
    ["sm", "28", "18px", "22"],
    ["md", "34", "22px", "28"],
    ["lg", "44", "28px", "34"],
  ] as const)("sizes the %s logo like the drawing", (size, mark, text, flag) => {
    const { container } = render(<Logo size={size} />);
    const logo = container.firstElementChild as HTMLElement;
    expect(logo.querySelector('svg[aria-hidden="true"]')?.getAttribute("width")).toBe(mark);
    expect(logo.style.getPropertyValue("--tl-logo-fs")).toBe(text);
    expect(screen.getByRole("img").getAttribute("width")).toBe(flag);
  });

  it("names the flag with the translated word", () => {
    render(<Logo flagLabel="تونس" />);
    expect(screen.getByRole("img", { name: "تونس" })).toBeTruthy();
  });

  it("can drop the flag or the wordmark", () => {
    const { container, rerender } = render(<Logo flag={false} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.textContent).toBe("TrustLinkTN");

    rerender(<Logo wordmark={false} />);
    expect(container.textContent).toBe("");
    expect(screen.getByRole("img", { name: "Tunisie" })).toBeTruthy();
    expect(container.querySelectorAll("svg")).toHaveLength(2);
  });

  it("keeps the consumer's class, style and attributes", () => {
    const { container } = render(
      <Logo className="extra" style={{ opacity: 0.5 }} data-testid="logo" />,
    );
    const logo = container.firstElementChild as HTMLElement;
    expect(logo.classList.contains("extra")).toBe(true);
    expect(logo.style.opacity).toBe("0.5");
    expect(logo.dataset.testid).toBe("logo");
    expect(logo.style.getPropertyValue("--tl-logo-fs")).toBe("22px");
  });
});

describe("TunisiaFlag", () => {
  it("is an image named Tunisie, 3:2, 28px wide by default", () => {
    render(<TunisiaFlag />);
    const flag = screen.getByRole("img", { name: "Tunisie" });
    expect(flag.getAttribute("width")).toBe("28");
    expect(flag.getAttribute("height")).toBe("19");
    expect(flag.getAttribute("viewBox")).toBe("0 0 300 200");
  });

  it("is drawn in the flag red and white: field, disc, crescent and star", () => {
    const { container } = render(<TunisiaFlag />);
    const shapes = Array.from(container.querySelectorAll("rect, circle, polygon"));
    expect(shapes.map((shape) => `${shape.tagName}:${shape.getAttribute("fill")}`)).toEqual([
      "rect:#E70013",
      "circle:#FFFFFF",
      "circle:#E70013",
      "circle:#FFFFFF",
      "polygon:#E70013",
    ]);
  });

  it("follows the width and keeps the ratio", () => {
    render(<TunisiaFlag width={22} label="Tunisia" className="extra" />);
    const flag = screen.getByRole("img", { name: "Tunisia" });
    expect(flag.getAttribute("width")).toBe("22");
    expect(flag.getAttribute("height")).toBe("15");
    expect(flag.classList.contains("extra")).toBe(true);
  });

  it("hides from assistive tech when decorative", () => {
    const { container } = render(<TunisiaFlag decorative />);
    const flag = container.querySelector("svg") as SVGSVGElement;
    expect(flag.getAttribute("aria-hidden")).toBe("true");
    expect(flag.hasAttribute("role")).toBe(false);
    expect(flag.hasAttribute("aria-label")).toBe(false);
    expect(screen.queryByRole("img")).toBeNull();
  });
});
