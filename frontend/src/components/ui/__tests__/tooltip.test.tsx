// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Tooltip } from "../tooltip";

afterEach(cleanup);

describe("Tooltip", () => {
  it("describes its trigger with a role=tooltip bubble", () => {
    render(
      <Tooltip content="Plusieurs signalements concordants, avec preuves.">
        <button type="button">Signalements corroborés</button>
      </Tooltip>,
    );
    const trigger = screen.getByRole("button", { name: "Signalements corroborés" });
    const bubble = screen.getByRole("tooltip");
    expect(bubble).toHaveTextContent("Plusieurs signalements concordants, avec preuves.");
    expect(bubble.id).not.toBe("");
    expect(trigger).toHaveAttribute("aria-describedby", bubble.id);
    expect(trigger).toHaveAccessibleDescription(
      "Plusieurs signalements concordants, avec preuves.",
    );
    // The bubble text is a description, never part of the trigger's name.
    expect(trigger).toHaveAccessibleName("Signalements corroborés");
  });

  it("shows on hover and on keyboard focus through CSS only, without catching the pointer", () => {
    render(
      <Tooltip content="Détail">
        <button type="button">Niveau</button>
      </Tooltip>,
    );
    const bubble = screen.getByRole("tooltip");
    const host = bubble.parentElement as HTMLElement;
    expect(host).toHaveAttribute("data-slot", "tooltip");
    expect(host.className).toContain("group/tip");
    expect(bubble.className).toContain("opacity-0");
    expect(bubble.className).toContain("group-hover/tip:opacity-100");
    expect(bubble.className).toContain("group-focus-within/tip:opacity-100");
    expect(bubble.className).toContain("pointer-events-none");
    expect(bubble.className).toContain("motion-reduce:transition-none");
  });

  it("opens above by default and below with side=bottom", () => {
    const { rerender } = render(
      <Tooltip content="Détail">
        <button type="button">Niveau</button>
      </Tooltip>,
    );
    expect(screen.getByRole("tooltip").className).toContain("bottom-full");

    rerender(
      <Tooltip content="Détail" side="bottom" contentClassName="max-w-[200px]" className="ms-2">
        <button type="button">Niveau</button>
      </Tooltip>,
    );
    const bubble = screen.getByRole("tooltip");
    expect(bubble.className).toContain("top-full");
    expect(bubble.className).not.toContain("bottom-full");
    expect(bubble.className).toContain("max-w-[200px]");
    expect(bubble.parentElement?.className).toContain("ms-2");
  });

  it("keeps the trigger's own props and handlers", () => {
    const onClick = vi.fn();
    render(
      <Tooltip content="Détail">
        <a href="#levels" className="underline" onClick={onClick}>
          Carte des niveaux
        </a>
      </Tooltip>,
    );
    const link = screen.getByRole("link", { name: "Carte des niveaux" });
    expect(link).toHaveAttribute("href", "#levels");
    expect(link.className).toContain("underline");
    fireEvent.click(link);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("wraps plain text in a focusable element so the keyboard can reach it", () => {
    render(<Tooltip content="Un seul signalement examiné.">Un signalement</Tooltip>);
    const trigger = screen.getByText("Un signalement");
    expect(trigger).toHaveAttribute("tabindex", "0");
    expect(trigger).toHaveAttribute("aria-describedby", screen.getByRole("tooltip").id);
  });

  it("gives each tooltip its own id", () => {
    render(
      <>
        <Tooltip content="A">
          <button type="button">a</button>
        </Tooltip>
        <Tooltip content="B">
          <button type="button">b</button>
        </Tooltip>
      </>,
    );
    const [first, second] = screen.getAllByRole("tooltip");
    expect(first.id).not.toBe(second.id);
    expect(screen.getByRole("button", { name: "b" })).toHaveAccessibleDescription("B");
  });
});
