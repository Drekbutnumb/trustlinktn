/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Spotlight } from "../Spotlight";
import { stubReducedMotion } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The host's box on the page: the light position is relative to it. */
function placeAt(element: HTMLElement, left: number, top: number) {
  element.getBoundingClientRect = () =>
    ({
      left,
      top,
      right: left + 300,
      bottom: top + 200,
      width: 300,
      height: 200,
      x: left,
      y: top,
    }) as DOMRect;
}

const mx = (element: HTMLElement) => element.style.getPropertyValue("--mx");
const my = (element: HTMLElement) => element.style.getPropertyValue("--my");

describe("Spotlight", () => {
  it("is the card itself: a <div> with its children and one decorative light layer", () => {
    render(
      <Spotlight className="rounded-lg" data-testid="card">
        <h3>Je suis acheteur</h3>
      </Spotlight>,
    );
    const card = screen.getByTestId("card");
    expect(card.tagName).toBe("DIV");
    expect(card.classList.contains("rounded-lg")).toBe(true);
    expect(screen.getByRole("heading", { name: "Je suis acheteur" })).toBeTruthy();
    const layer = card.lastElementChild as HTMLElement;
    expect(layer.tagName).toBe("SPAN");
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.textContent).toBe("");
    expect(card.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
  });

  it("passes the drawing's radius and intensity to CSS (520px, 18 %) and accepts others", () => {
    const { rerender } = render(<Spotlight data-testid="card">x</Spotlight>);
    const card = screen.getByTestId("card");
    expect(card.style.getPropertyValue("--tl-spot-r")).toBe("520px");
    expect(card.style.getPropertyValue("--tl-spot-a")).toBe("18%");
    // No position until the pointer moves: CSS falls back to the static 30 % / 20 %.
    expect(mx(card)).toBe("");
    expect(my(card)).toBe("");

    rerender(
      <Spotlight radius={300} intensity={0.35} style={{ color: "red" }} data-testid="card">
        x
      </Spotlight>,
    );
    expect(card.style.getPropertyValue("--tl-spot-r")).toBe("300px");
    expect(card.style.getPropertyValue("--tl-spot-a")).toBe("35%");
    expect(card.style.color).toBe("red");
  });

  it('renders a link card with as="a"', () => {
    render(
      <Spotlight as="a" href="#sign-up" rel="nofollow">
        Créer un compte
      </Spotlight>,
    );
    const link = screen.getByRole("link", { name: "Créer un compte" });
    expect(link.getAttribute("href")).toBe("#sign-up");
    expect(link.getAttribute("rel")).toBe("nofollow");
  });

  it("follows the mouse, relative to the card, and forgets the position on leave", () => {
    const onPointerMove = vi.fn();
    const onPointerLeave = vi.fn();
    render(
      <Spotlight onPointerMove={onPointerMove} onPointerLeave={onPointerLeave} data-testid="card">
        x
      </Spotlight>,
    );
    const card = screen.getByTestId("card");
    placeAt(card, 100, 40);

    fireEvent.pointerMove(card, { clientX: 160, clientY: 90, pointerType: "mouse" });
    expect(mx(card)).toBe("60px");
    expect(my(card)).toBe("50px");
    expect(onPointerMove).toHaveBeenCalledTimes(1);

    fireEvent.pointerMove(card, { clientX: 250, clientY: 140, pointerType: "mouse" });
    expect(mx(card)).toBe("150px");
    expect(my(card)).toBe("100px");

    fireEvent.pointerLeave(card, { pointerType: "mouse" });
    expect(mx(card)).toBe("");
    expect(my(card)).toBe("");
    expect(onPointerLeave).toHaveBeenCalledTimes(1);
    // The sizing variables stay.
    expect(card.style.getPropertyValue("--tl-spot-r")).toBe("520px");
  });

  it("does not track a finger", () => {
    const onPointerMove = vi.fn();
    render(
      <Spotlight onPointerMove={onPointerMove} data-testid="card">
        x
      </Spotlight>,
    );
    const card = screen.getByTestId("card");
    fireEvent.pointerMove(card, { clientX: 160, clientY: 90, pointerType: "touch" });
    expect(mx(card)).toBe("");
    expect(my(card)).toBe("");
    // The consumer's handler still runs.
    expect(onPointerMove).toHaveBeenCalledTimes(1);
  });

  it("keeps the static light and stops tracking under reduced motion", () => {
    stubReducedMotion(true);
    const onPointerMove = vi.fn();
    render(
      <Spotlight onPointerMove={onPointerMove} data-testid="card">
        <p>contenu</p>
      </Spotlight>,
    );
    const card = screen.getByTestId("card");
    // Same final markup: the content and the light layer (shown by CSS on hover).
    expect(card.textContent).toBe("contenu");
    expect(card.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
    expect(card.style.getPropertyValue("--tl-spot-r")).toBe("520px");

    fireEvent.pointerMove(card, { clientX: 160, clientY: 90, pointerType: "mouse" });
    expect(mx(card)).toBe("");
    expect(my(card)).toBe("");
    expect(onPointerMove).toHaveBeenCalledTimes(1);
  });
});
