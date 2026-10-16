// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Button, buttonVariants } from "../button";

afterEach(cleanup);

describe("Button", () => {
  it("renders a real button with type=button and the primary red style by default", () => {
    render(<Button>Scanner</Button>);
    const button = screen.getByRole("button", { name: "Scanner" });
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("bg-red");
    expect(button.className).toContain("h-10");
  });

  it("keeps a red focus-visible ring on every variant", () => {
    for (const variant of [
      "primary",
      "outline",
      "ghost",
      "whatsapp",
      "link",
      "secondary",
      "subtle",
    ] as const) {
      expect(buttonVariants({ variant })).toContain("focus-visible:outline-red");
    }
  });

  it("applies the sizes from the contract (sm 32 / md 40 / lg 46 / xl 60)", () => {
    expect(buttonVariants({ size: "sm" })).toContain("h-8");
    expect(buttonVariants({ size: "md" })).toContain("h-10");
    expect(buttonVariants({ size: "lg" })).toContain("h-[46px]");
    expect(buttonVariants({ size: "xl" })).toContain("h-[60px]");
    expect(buttonVariants({ size: "xl" })).toContain("font-display");
  });

  it("merges custom classes and calls onClick", () => {
    const onClick = vi.fn();
    render(
      <Button className="h-11" onClick={onClick}>
        Se connecter
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Se connecter" });
    expect(button.className).toContain("h-11");
    expect(button.className).not.toContain("h-10");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders the child element with asChild (polymorphism without radix)", () => {
    render(
      <Button asChild variant="outline">
        <a href="#sign-up">Créer un compte</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Créer un compte" });
    expect(link).toHaveAttribute("href", "#sign-up");
    expect(link.className).toContain("border-line-hi");
    expect(link).not.toHaveAttribute("type");
  });

  it("chains the child's own handler with the slot handler when asChild", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <Button asChild onClick={outer}>
        <a href="#" onClick={inner}>
          Rapport complet
        </a>
      </Button>,
    );
    fireEvent.click(screen.getByRole("link"));
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it("shows a spinner, sets aria-busy and blocks clicks while loading", () => {
    const onClick = vi.fn();
    const { container } = render(
      <Button loading onClick={onClick}>
        Vérifier
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Vérifier" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    expect(container.querySelector('[data-slot="spinner"]')).not.toBeNull();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is disabled and dimmed with the disabled prop", () => {
    render(<Button disabled>Nouveau scan</Button>);
    const button = screen.getByRole("button", { name: "Nouveau scan" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("data-disabled");
    expect(button).not.toHaveAttribute("data-loading");
  });

  it("marks an asChild link as aria-disabled instead of using the disabled attribute", () => {
    render(
      <Button asChild disabled>
        <a href="#share">Partager</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Partager" });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("disabled");
  });
});
