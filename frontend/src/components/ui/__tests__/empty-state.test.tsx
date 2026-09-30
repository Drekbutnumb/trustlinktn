// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Button } from "../button";
import { Chip } from "../chip";
import { EmptyState, emptyStateVariants } from "../empty-state";

afterEach(cleanup);

const slot = (root: ParentNode, name: string) =>
  root.querySelector<HTMLElement>(`[data-slot="${name}"]`);

describe("EmptyState", () => {
  it("renders only a title in a bordered, centred panel2 box by default", () => {
    const { container } = render(<EmptyState title="Aucun signalement pour l'instant" />);
    const box = slot(container, "empty-state") as HTMLElement;
    expect(box.className).toContain("bg-panel2");
    expect(box.className).toContain("border-line");
    expect(box.className).toContain("items-center");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(
      "Aucun signalement pour l'instant",
    );
    for (const part of ["icon", "chip", "text", "action"]) {
      expect(slot(box, `empty-state-${part}`)).toBeNull();
    }
  });

  it("renders the icon, chip, text, extra content and actions in that order", () => {
    const { container } = render(
      <EmptyState
        icon={<svg data-testid="icon" />}
        chip={
          <Chip variant="faint" size="md">
            Aucun signalement pour l&apos;instant
          </Chip>
        }
        title="Rien de signalé sur ce lien"
        text="Cela ne dit rien de plus : aucune réclamation n'a été déposée."
        action={<Button variant="secondary">Ajoutez votre reçu</Button>}
      >
        <p data-testid="extra">démo</p>
      </EmptyState>,
    );
    const box = slot(container, "empty-state") as HTMLElement;
    const order = Array.from(box.children).map(
      (child) => child.getAttribute("data-slot") ?? child.getAttribute("data-testid"),
    );
    expect(order).toEqual([
      "empty-state-icon",
      "empty-state-chip",
      "empty-state-title",
      "empty-state-text",
      "extra",
      "empty-state-action",
    ]);
    // The icon is decoration; the words carry the meaning.
    expect(slot(box, "empty-state-icon")).toHaveAttribute("aria-hidden", "true");
    expect(slot(box, "empty-state-text")?.className).toContain("text-muted");
    expect(screen.getByRole("button", { name: "Ajoutez votre reçu" })).toBeInTheDocument();
    expect(slot(box, "chip")).toHaveTextContent("Aucun signalement pour l'instant");
  });

  it("picks the heading level with `as` (a plain paragraph for inline empties)", () => {
    const { rerender } = render(<EmptyState as="h2" title="Titre" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Titre");
    rerender(<EmptyState as="p" title="Titre" />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("Titre").tagName).toBe("P");
  });

  it("aligns to the start side, actions included", () => {
    const { container } = render(
      <EmptyState align="start" title="Titre" action={<Button>Action</Button>} />,
    );
    const box = slot(container, "empty-state") as HTMLElement;
    expect(box.className).toContain("items-start");
    expect(box.className).toContain("text-start");
    expect(slot(box, "empty-state-action")?.className).toContain("justify-start");
  });

  it("can drop the box and change its size", () => {
    expect(emptyStateVariants({ bordered: false })).not.toContain("bg-panel2");
    expect(emptyStateVariants({ size: "sm" })).toContain("py-4");
    expect(emptyStateVariants({ size: "lg" })).toContain("py-10");
    const { container } = render(
      <EmptyState bordered={false} size="lg" title="Titre" className="mt-4" role="status" />,
    );
    const box = slot(container, "empty-state") as HTMLElement;
    expect(box.className).not.toContain("bg-panel2");
    expect(box.className).toContain("py-10");
    expect(box.className).toContain("mt-4");
    expect(box).toHaveAttribute("role", "status");
  });
});
