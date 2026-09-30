/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Reveal } from "../Reveal";
import { Stagger, StaggerItem } from "../Stagger";
import { REVEAL_DURATION, REVEAL_EASE, REVEAL_STEP, REVEAL_Y } from "../timing";
import { stubInView, stubReducedMotion } from "./helpers";

beforeEach(() => {
  // Off screen unless a test says otherwise.
  stubInView(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const hidden = (element: HTMLElement) => element.style.opacity === "0";
/** Final state without motion: no inline opacity or transform was ever written. */
const untouched = (element: HTMLElement) =>
  element.style.opacity === "" && element.style.transform === "";

describe("Reveal", () => {
  it("keeps the drawing's tl-up numbers", () => {
    expect(REVEAL_Y).toBe(14);
    expect(REVEAL_DURATION).toBe(0.5);
    expect(REVEAL_STEP).toBe(0.12);
    expect(REVEAL_EASE).toEqual([0.25, 0.1, 0.25, 1]);
  });

  it("renders a <div> with its children and passes attributes through", () => {
    render(
      <Reveal className="mt-4" id="journey" data-testid="reveal">
        <p>Collez un lien</p>
      </Reveal>,
    );
    const element = screen.getByTestId("reveal");
    expect(element.tagName).toBe("DIV");
    expect(element.id).toBe("journey");
    expect(element.classList.contains("mt-4")).toBe(true);
    expect(element.textContent).toBe("Collez un lien");
  });

  it("renders the tag given with `as`", () => {
    render(
      <Reveal as="section" aria-label="Niveaux">
        x
      </Reveal>,
    );
    expect(screen.getByRole("region", { name: "Niveaux" }).tagName).toBe("SECTION");
  });

  it("starts hidden and 14px lower while it is off screen", () => {
    render(<Reveal data-testid="reveal">x</Reveal>);
    const element = screen.getByTestId("reveal");
    expect(hidden(element)).toBe(true);
    expect(element.style.transform).toContain("translateY(14px)");
  });

  it("uses the rise distance given with `y`", () => {
    render(
      <Reveal y={40} data-testid="reveal">
        x
      </Reveal>,
    );
    expect(screen.getByTestId("reveal").style.transform).toContain("translateY(40px)");
  });

  it("fades in and settles once it enters the viewport", async () => {
    stubInView(true);
    render(
      <Reveal duration={0.01} data-testid="reveal">
        x
      </Reveal>,
    );
    const element = screen.getByTestId("reveal");
    await waitFor(() => expect(element.style.opacity).toBe("1"));
    expect(element.style.transform).not.toContain("translateY(14px)");
  });

  it("renders the final state at once under reduced motion", () => {
    stubReducedMotion(true);
    render(
      <Reveal as="section" className="mt-4" data-testid="reveal">
        <p>Collez un lien</p>
      </Reveal>,
    );
    const element = screen.getByTestId("reveal");
    expect(element.tagName).toBe("SECTION");
    expect(element.classList.contains("mt-4")).toBe(true);
    expect(element.textContent).toBe("Collez un lien");
    expect(untouched(element)).toBe(true);
  });
});

describe("Stagger + StaggerItem", () => {
  it("renders the group and its items on the tags given with `as`", () => {
    render(
      <Stagger as="ul" className="grid" data-testid="group">
        <StaggerItem as="li">Sans preuve</StaggerItem>
        <StaggerItem as="li">Un signalement</StaggerItem>
      </Stagger>,
    );
    const group = screen.getByTestId("group");
    expect(group.tagName).toBe("UL");
    expect(group.classList.contains("grid")).toBe(true);
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["Sans preuve", "Un signalement"]);
  });

  it("hides the items, not the group, until the group is in view", () => {
    render(
      <Stagger data-testid="group">
        <StaggerItem data-testid="item">a</StaggerItem>
        <StaggerItem data-testid="item">b</StaggerItem>
      </Stagger>,
    );
    expect(hidden(screen.getByTestId("group"))).toBe(false);
    for (const item of screen.getAllByTestId("item")) {
      expect(hidden(item)).toBe(true);
      expect(item.style.transform).toContain("translateY(14px)");
    }
  });

  it("reveals every item once the group enters the viewport", async () => {
    stubInView(true);
    render(
      <Stagger step={0.01}>
        <StaggerItem duration={0.01} data-testid="item">
          a
        </StaggerItem>
        <StaggerItem duration={0.01} data-testid="item">
          b
        </StaggerItem>
      </Stagger>,
    );
    await waitFor(() => {
      for (const item of screen.getAllByTestId("item")) expect(item.style.opacity).toBe("1");
    });
  });

  it("leaves an item static outside a Stagger parent", () => {
    render(<StaggerItem data-testid="item">seul</StaggerItem>);
    expect(untouched(screen.getByTestId("item"))).toBe(true);
  });

  it("renders everything in its final state under reduced motion", () => {
    stubReducedMotion(true);
    render(
      <Stagger as="ol" data-testid="group">
        <StaggerItem as="li" order={2} data-testid="item">
          a
        </StaggerItem>
        <StaggerItem as="li" data-testid="item">
          b
        </StaggerItem>
      </Stagger>,
    );
    const group = screen.getByTestId("group");
    expect(group.tagName).toBe("OL");
    expect(untouched(group)).toBe(true);
    const items = screen.getAllByTestId("item");
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.tagName).toBe("LI");
      expect(untouched(item)).toBe(true);
    }
  });
});
