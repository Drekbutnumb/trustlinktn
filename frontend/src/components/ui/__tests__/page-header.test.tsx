// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Button } from "../button";
import { PageHeader } from "../page-header";

afterEach(cleanup);

const slot = (root: ParentNode, name: string) =>
  root.querySelector<HTMLElement>(`[data-slot="${name}"]`);

describe("PageHeader", () => {
  it("renders a <header> with the title as the page's h1 and nothing optional", () => {
    const { container } = render(<PageHeader title="Mes réclamations" />);
    const header = slot(container, "page-header") as HTMLElement;
    expect(header.tagName).toBe("HEADER");
    const title = screen.getByRole("heading", { level: 1, name: "Mes réclamations" });
    expect(title).toHaveAttribute("data-slot", "page-header-title");
    expect(title.className).toContain("font-display");
    for (const part of ["eyebrow", "description", "leading", "actions"]) {
      expect(slot(header, `page-header-${part}`)).toBeNull();
    }
  });

  it("renders the eyebrow, description, leading, actions and the content below", () => {
    const { container } = render(
      <PageHeader
        eyebrow="Carnet de commandes"
        title="Commandes"
        description="Les commandes confirmées par WhatsApp."
        leading={<a href="#back">Retour</a>}
        actions={<Button>Nouvelle commande</Button>}
      >
        <nav aria-label="Filtres" />
      </PageHeader>,
    );
    const header = slot(container, "page-header") as HTMLElement;
    const eyebrow = slot(header, "page-header-eyebrow") as HTMLElement;
    expect(eyebrow).toHaveTextContent("Carnet de commandes");
    expect(eyebrow.className).toContain("uppercase");
    expect(eyebrow.className).toContain("text-muted");
    // No dot unless asked.
    expect(eyebrow.querySelector("[aria-hidden]")).toBeNull();
    expect(slot(header, "page-header-description")).toHaveTextContent(
      "Les commandes confirmées par WhatsApp.",
    );
    expect(
      slot(header, "page-header-leading")?.contains(screen.getByRole("link", { name: "Retour" })),
    ).toBe(true);
    expect(
      slot(header, "page-header-actions")?.contains(
        screen.getByRole("button", { name: "Nouvelle commande" }),
      ),
    ).toBe(true);
    // Children (tabs, filters) come after the title block.
    expect(header.lastElementChild).toBe(screen.getByRole("navigation", { name: "Filtres" }));
  });

  it("puts a decorative red dot before the eyebrow with `dot`", () => {
    const { container } = render(<PageHeader eyebrow="En direct" dot title="Modération" />);
    const eyebrow = slot(container, "page-header-eyebrow") as HTMLElement;
    const dot = eyebrow.firstElementChild as HTMLElement;
    expect(dot).toHaveAttribute("aria-hidden", "true");
    expect(dot.className).toContain("bg-red");
    expect(eyebrow).toHaveTextContent(/^En direct$/);
  });

  it("changes the heading level with `as` and tightens with size=sm", () => {
    const { container } = render(
      <PageHeader as="h2" size="sm" title="Réponses" className="mb-6" id="replies" />,
    );
    const title = screen.getByRole("heading", { level: 2, name: "Réponses" });
    expect(title.className).toContain("text-[22px]");
    expect(title.className).not.toContain("sm:text-[30px]");
    const header = slot(container, "page-header") as HTMLElement;
    expect(header.className).toContain("gap-3");
    expect(header.className).toContain("mb-6");
    expect(header).toHaveAttribute("id", "replies");
  });

  it("uses the 26px / 30px title sizes by default", () => {
    render(<PageHeader title="Titre" />);
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className).toContain("text-[26px]");
    expect(title.className).toContain("sm:text-[30px]");
  });
});
