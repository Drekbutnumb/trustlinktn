// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Chip } from "../chip";
import {
  DataRow,
  dataRowVariants,
  KeyValue,
  KeyValueList,
  keyValueListVariants,
} from "../key-value";

afterEach(cleanup);

const slot = (root: ParentNode, name: string) =>
  root.querySelector<HTMLElement>(`[data-slot="${name}"]`);
const slots = (root: ParentNode, name: string) =>
  Array.from(root.querySelectorAll<HTMLElement>(`[data-slot="${name}"]`));

describe("KeyValueList + KeyValue", () => {
  it("renders a <dl> of <dt> / <dd> pairs, in the row layout by default", () => {
    const { container } = render(
      <KeyValueList>
        <KeyValue label="Vérifié depuis" value="2026-08" />
        <KeyValue label="Réponses de la boutique" value="0/3" />
      </KeyValueList>,
    );
    const list = slot(container, "key-value-list");
    expect(list?.tagName).toBe("DL");
    expect(list).toHaveAttribute("data-layout", "row");

    const rows = slots(container, "key-value");
    expect(rows).toHaveLength(2);
    // Valid <dl> content: each pair sits in a <div> holding one <dt> and one <dd>.
    for (const row of rows) {
      expect(row.tagName).toBe("DIV");
      expect(row.parentElement).toBe(list);
      expect(row.querySelectorAll("dt")).toHaveLength(1);
      expect(row.querySelectorAll("dd")).toHaveLength(1);
    }
    expect(screen.getByText("Vérifié depuis").tagName).toBe("DT");
    expect(slot(rows[0], "key-value-value")).toHaveTextContent("2026-08");
    expect(rows[0].className).toContain("flex-row");
    expect(rows[0].className).toContain("justify-between");
  });

  it("keeps a missing value's row with a placeholder (em dash by default)", () => {
    const { container } = render(
      <KeyValueList>
        <KeyValue label="a" value={null} />
        <KeyValue label="b" />
        <KeyValue label="c" value="" />
        <KeyValue label="d" value={null} placeholder="non renseigné" />
      </KeyValueList>,
    );
    const values = slots(container, "key-value-value");
    expect(values.map((value) => value.textContent)).toEqual(["—", "—", "—", "non renseigné"]);
    for (const value of values) expect(value.className).toContain("text-faint");
  });

  it("shows zero as a fact, never as a missing value", () => {
    const { container } = render(<KeyValue label="Réclamations" value={0} mono />);
    const value = slot(container, "key-value-value");
    expect(value).toHaveTextContent("0");
    expect(value?.className).not.toContain("text-faint");
  });

  it("sets data in JetBrains Mono with `mono` and adds the hint under the value", () => {
    const { container } = render(<KeyValue label="Depuis" value="2026-08" mono hint="démo" />);
    const value = slot(container, "key-value-value");
    expect(value?.className).toContain("font-mono");
    expect(value?.textContent).toBe("2026-08démo");
    expect(screen.getByText("démo").className).toContain("text-faint");
  });

  it("accepts any node as the value (a Chip)", () => {
    const { container } = render(
      <KeyValue label="Statut" value={<Chip variant="green">Propriétaire vérifié</Chip>} />,
    );
    const value = slot(container, "key-value-value");
    expect(slot(value as HTMLElement, "chip")).toHaveTextContent("Propriétaire vérifié");
  });

  it("stacks the label above the value in the stacked layout", () => {
    const { container } = render(
      <KeyValueList layout="stacked">
        <KeyValue label="Plateforme" value="Instagram" />
      </KeyValueList>,
    );
    expect(slot(container, "key-value-list")).toHaveAttribute("data-layout", "stacked");
    const row = slot(container, "key-value") as HTMLElement;
    expect(row.className).toContain("flex-col");
    expect(row.className).not.toContain("justify-between");
    expect(slot(row, "key-value-value")?.className).toContain("text-start");
    // The label keeps its full width when stacked.
    expect(slot(row, "key-value-label")?.className).not.toContain("max-w-[55%]");
  });

  it("lays pairs on two columns from `sm` in the grid layout", () => {
    const { container } = render(
      <KeyValueList layout="grid">
        <KeyValue label="a" value="1" />
        <KeyValue label="b" value="2" />
      </KeyValueList>,
    );
    const list = slot(container, "key-value-list") as HTMLElement;
    expect(list).toHaveAttribute("data-layout", "grid");
    expect(list.className).toContain("sm:grid-cols-2");
    expect(keyValueListVariants({ layout: "grid" })).toContain("sm:grid");
  });

  it("tightens the rows with density=compact", () => {
    const { container } = render(
      <KeyValueList density="compact">
        <KeyValue label="a" value="1" />
      </KeyValueList>,
    );
    const row = slot(container, "key-value") as HTMLElement;
    expect(row.className).toContain("py-1.5");
    expect(row.className).not.toContain("py-2.5");
  });

  it("works outside a list with the row / normal defaults, and merges custom classes", () => {
    const { container } = render(
      <KeyValue
        label="a"
        value="1"
        className="py-4"
        labelClassName="text-text"
        valueClassName="text-red-text"
        data-testid="row"
      />,
    );
    const row = screen.getByTestId("row");
    expect(row.className).toContain("flex-row");
    expect(row.className).toContain("py-4");
    expect(row.className).not.toContain("py-2.5");
    expect(slot(container, "key-value-label")?.className).toContain("text-text");
    expect(slot(container, "key-value-label")?.className).not.toContain("text-muted");
    expect(slot(container, "key-value-value")?.className).toContain("text-red-text");
  });
});

describe("DataRow", () => {
  it("renders a hairline list row with title, text, icon box and trailing slot", () => {
    const { container } = render(
      <DataRow
        icon={<svg data-testid="icon" />}
        title="Lien de la boutique"
        text="Comparé aux liens déjà signalés"
        trailing={<Chip>3</Chip>}
      />,
    );
    const row = slot(container, "data-row") as HTMLElement;
    expect(row.tagName).toBe("DIV");
    expect(row.className).toContain("border-line2");
    expect(row.className).not.toContain("bg-panel2");
    expect(slot(row, "data-row-title")).toHaveTextContent("Lien de la boutique");
    expect(slot(row, "data-row-text")).toHaveTextContent("Comparé aux liens déjà signalés");
    expect(slot(row, "card-icon")?.contains(screen.getByTestId("icon"))).toBe(true);
    expect(slot(slot(row, "data-row-trailing") as HTMLElement, "chip")).toHaveTextContent("3");
    expect(slot(row, "data-row-arrow")).toBeNull();
  });

  it("leaves out the optional parts that are not given", () => {
    const { container } = render(<DataRow title="Titre seul" />);
    const row = slot(container, "data-row") as HTMLElement;
    expect(slot(row, "card-icon")).toBeNull();
    expect(slot(row, "data-row-text")).toBeNull();
    expect(slot(row, "data-row-trailing")).toBeNull();
  });

  it("renders extra children under the text", () => {
    const { container } = render(
      <DataRow title="Titre" text="Texte">
        <span data-testid="extra">2026-08</span>
      </DataRow>,
    );
    const column = slot(container, "data-row-title")?.parentElement as HTMLElement;
    expect(column.contains(screen.getByTestId("extra"))).toBe(true);
  });

  it("is the 46px panel2 row with a decorative arrow (flipped in RTL) as variant=action", () => {
    const { container } = render(<DataRow variant="action" arrow title="Ajoutez votre reçu" />);
    const row = slot(container, "data-row") as HTMLElement;
    expect(row.className).toContain("min-h-[46px]");
    expect(row.className).toContain("bg-panel2");
    expect(row.className).toContain("motion-reduce:transition-none");
    const arrow = slot(row, "data-row-arrow") as HTMLElement;
    expect(arrow).toHaveAttribute("aria-hidden", "true");
    expect(arrow.className).toContain("rtl:-scale-x-100");
    expect(dataRowVariants({ variant: "action" })).toContain("focus-visible:outline-red");
  });

  it("makes the child element the row with asChild, without nesting it in itself", () => {
    const { container } = render(
      <DataRow
        asChild
        variant="action"
        arrow
        title="Vous avez commandé ici ?"
        text="Ajoutez votre reçu"
        className="w-full"
      >
        <a href="#receipt" className="no-underline" />
      </DataRow>,
    );
    const links = container.querySelectorAll("a");
    // One link only: an <a> inside an <a> is invalid HTML and a hydration error.
    expect(links).toHaveLength(1);
    const link = links[0];
    expect(container.firstElementChild).toBe(link);
    expect(link).toHaveAttribute("href", "#receipt");
    expect(link).toHaveAttribute("data-slot", "data-row");
    expect(link.className).toContain("bg-panel2");
    expect(link.className).toContain("w-full");
    expect(link.className).toContain("no-underline");
    expect(slot(link, "data-row-title")).toHaveTextContent("Vous avez commandé ici ?");
    expect(slot(link, "data-row-text")).toHaveTextContent("Ajoutez votre reçu");
    expect(slot(link, "data-row-arrow")).not.toBeNull();
    // The link is named by its title and text; the decorative arrow stays out of the name.
    expect(screen.getByRole("link")).toHaveAccessibleName(
      /^Vous avez commandé ici \?\s*Ajoutez votre reçu$/,
    );
  });

  it("keeps the child's own content under the text with asChild", () => {
    const { container } = render(
      <DataRow asChild title="Titre">
        <button type="button">
          <span data-testid="own">2026-08</span>
        </button>
      </DataRow>,
    );
    expect(container.querySelectorAll("button")).toHaveLength(1);
    const column = slot(container, "data-row-title")?.parentElement as HTMLElement;
    expect(column.contains(screen.getByTestId("own"))).toBe(true);
  });
});
