// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Chip, chipVariants } from "../chip";

afterEach(cleanup);

describe("Chip", () => {
  it("renders a neutral small <span> by default", () => {
    render(<Chip>3 · produit différent</Chip>);
    const chip = screen.getByText("3 · produit différent");
    expect(chip.tagName).toBe("SPAN");
    expect(chip).toHaveAttribute("data-slot", "chip");
    expect(chip.className).toContain("bg-panel2");
    expect(chip.className).toContain("text-muted");
    expect(chip.className).toContain("text-[10.5px]");
    expect(chip.querySelector('[data-slot="chip-dot"]')).toBeNull();
  });

  it.each([
    ["neutral", ["bg-panel2", "border-line-hi", "text-muted"]],
    ["strong", ["bg-panel2", "border-line-hi", "text-text"]],
    ["red", ["bg-red", "text-white"]],
    ["accent", ["bg-acc-bg", "border-acc-line", "text-red-text"]],
    ["green", ["bg-green-bg", "text-green"]],
    ["warn", ["bg-warn-bg", "text-warn-text"]],
    ["faint", ["bg-tier-none", "text-black"]],
  ] as const)("styles the %s variant from tokens", (variant, classes) => {
    const className = chipVariants({ variant });
    for (const name of classes) expect(className.split(" ")).toContain(name);
  });

  it("has a medium size", () => {
    render(<Chip size="md">Instagram</Chip>);
    const chip = screen.getByText("Instagram");
    expect(chip.className).toContain("text-[13px]");
    expect(chip.className).not.toContain("text-[10.5px]");
  });

  it("puts a decorative status dot before the text, in the text colour unless told otherwise", () => {
    const { rerender } = render(
      <Chip variant="green" dot>
        Propriétaire vérifié
      </Chip>,
    );
    const chip = screen.getByText("Propriétaire vérifié");
    const dot = chip.querySelector('[data-slot="chip-dot"]') as HTMLElement;
    expect(chip.firstElementChild).toBe(dot);
    expect(dot).toHaveAttribute("aria-hidden", "true");
    expect(dot.className).toContain("bg-current");
    expect(chip).toHaveTextContent(/^Propriétaire vérifié$/);

    rerender(
      <Chip dot dotClassName="bg-green">
        Propriétaire vérifié
      </Chip>,
    );
    const custom = screen
      .getByText("Propriétaire vérifié")
      .querySelector('[data-slot="chip-dot"]') as HTMLElement;
    expect(custom.className).toContain("bg-green");
    expect(custom.className).not.toContain("bg-current");
  });

  it("merges custom classes and passes attributes through", () => {
    render(
      <Chip className="text-text" title="Plateforme détectée" data-testid="chip">
        TikTok
      </Chip>,
    );
    const chip = screen.getByTestId("chip");
    expect(chip).toHaveAttribute("title", "Plateforme détectée");
    expect(chip.className).toContain("text-text");
    expect(chip.className).not.toContain("text-muted");
  });

  it("renders the child element with asChild (a button chip)", () => {
    const onClick = vi.fn();
    render(
      <Chip asChild variant="accent" onClick={onClick}>
        <button type="button">instagram.com/chic.store.demo</button>
      </Chip>,
    );
    const button = screen.getByRole("button", { name: "instagram.com/chic.store.demo" });
    expect(button).toHaveAttribute("data-slot", "chip");
    expect(button.className).toContain("bg-acc-bg");
    expect(button.parentElement?.tagName).not.toBe("SPAN");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
