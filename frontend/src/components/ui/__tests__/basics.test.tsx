// @vitest-environment jsdom
/** The smallest primitives: `Kbd`, `Skeleton`, `Spinner`, `VisuallyHidden`. */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Kbd } from "../kbd";
import { Skeleton } from "../skeleton";
import { Spinner } from "../spinner";
import { VisuallyHidden } from "../visually-hidden";

afterEach(cleanup);

describe("Kbd", () => {
  it("renders a <kbd> key hint in mono, faint, with a line border", () => {
    render(<Kbd className="ms-1">Ctrl</Kbd>);
    const key = screen.getByText("Ctrl");
    expect(key.tagName).toBe("KBD");
    expect(key).toHaveAttribute("data-slot", "kbd");
    expect(key.className).toContain("font-mono");
    expect(key.className).toContain("text-faint");
    expect(key.className).toContain("border-line");
    expect(key.className).toContain("ms-1");
  });
});

describe("Skeleton", () => {
  it("is a decorative pulsing block that stops under reduced motion", () => {
    const { container } = render(<Skeleton className="h-[46px] grow" data-testid="sk" />);
    const block = container.firstElementChild as HTMLElement;
    expect(block).toHaveAttribute("data-slot", "skeleton");
    expect(block).toHaveAttribute("aria-hidden", "true");
    expect(block).toHaveAttribute("data-testid", "sk");
    expect(block.className).toContain("animate-pulse");
    expect(block.className).toContain("motion-reduce:animate-none");
    expect(block.className).toContain("bg-panel2");
    expect(block.className).toContain("h-[46px]");
    expect(block).toBeEmptyDOMElement();
  });
});

describe("Spinner", () => {
  it("renders a decorative 16px arc in the current colour that stops under reduced motion", () => {
    const { container } = render(<Spinner />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg).toHaveAttribute("data-slot", "spinner");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("width", "16");
    expect(svg).toHaveAttribute("height", "16");
    expect(svg).toHaveAttribute("stroke", "currentColor");
    expect(svg.getAttribute("class")).toContain("animate-spin");
    expect(svg.getAttribute("class")).toContain("motion-reduce:animate-none");
    expect(svg.querySelectorAll("path")).toHaveLength(1);
  });

  it("takes a size and extra classes", () => {
    const { container } = render(<Spinner size={24} className="text-red-text" />);
    const svg = container.querySelector("svg") as SVGSVGElement;
    expect(svg).toHaveAttribute("width", "24");
    expect(svg).toHaveAttribute("height", "24");
    expect(svg.getAttribute("class")).toContain("text-red-text");
  });
});

describe("VisuallyHidden", () => {
  it("keeps its text for screen readers only", () => {
    render(
      <button type="button">
        <VisuallyHidden>Changer de mode clair / sombre</VisuallyHidden>
      </button>,
    );
    const hidden = screen.getByText("Changer de mode clair / sombre");
    expect(hidden.tagName).toBe("SPAN");
    expect(hidden).toHaveAttribute("data-slot", "visually-hidden");
    expect(hidden.className).toContain("sr-only");
    // Still the accessible name of what contains it.
    expect(screen.getByRole("button")).toHaveAccessibleName("Changer de mode clair / sombre");
  });

  it("hides the child element itself with asChild (the scan field's clipped label)", () => {
    render(
      <>
        <VisuallyHidden asChild>
          <label htmlFor="scan">Lien de boutique ou numéro</label>
        </VisuallyHidden>
        <input id="scan" />
      </>,
    );
    const label = screen.getByText("Lien de boutique ou numéro");
    expect(label.tagName).toBe("LABEL");
    expect(label.className).toContain("sr-only");
    expect(label.parentElement?.tagName).not.toBe("SPAN");
    expect(screen.getByLabelText("Lien de boutique ou numéro").tagName).toBe("INPUT");
  });
});
