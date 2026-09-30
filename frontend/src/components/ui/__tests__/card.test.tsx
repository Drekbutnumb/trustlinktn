// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Card, CardDescription, CardEyebrow, CardIcon, CardTitle, cardVariants } from "../card";

afterEach(cleanup);

const ring = (root: HTMLElement) => root.querySelector('[data-slot="card-gradient-border"]');
const spot = (root: HTMLElement) => root.querySelector("[data-spotlight-layer]");

describe("Card", () => {
  it("renders the glass panel: a <div> with panel fill, line border, blur and 16px padding", () => {
    const { container } = render(<Card>contenu</Card>);
    const card = container.firstElementChild as HTMLElement;
    expect(card.tagName).toBe("DIV");
    expect(card.getAttribute("data-slot")).toBe("card");
    expect(card.textContent).toBe("contenu");
    const classes = card.className.split(" ");
    for (const name of ["relative", "border", "border-line", "bg-panel", "text-text", "p-4"]) {
      expect(classes).toContain(name);
    }
    expect(card.className).toContain("backdrop-blur");
    // The 1px top highlight of the drawing.
    expect(card.className).toContain("var(--hi)");
    // No option is on by default.
    expect(card.hasAttribute("data-spotlight")).toBe(false);
    expect(spot(card)).toBeNull();
    expect(card.className).not.toContain("hover:-translate-y-1.5");
  });

  it("maps padding, shadow and glass to their classes", () => {
    expect(cardVariants({ padding: "none" }).split(" ")).not.toContain("p-4");
    expect(cardVariants({ padding: "md" })).toContain("p-[22px]");
    expect(cardVariants({ padding: "lg" }).split(" ")).toContain("p-6");
    // The shadows are the tokens (`shadow-md` / `shadow-lg` = var(--shadow-md) / var(--shadow-lg)).
    expect(cardVariants({ shadow: "md" })).toMatch(/shadow-md\b/);
    expect(cardVariants({ shadow: "lg" })).toMatch(/shadow-lg\b/);
    expect(cardVariants({ shadow: "none" })).not.toMatch(/shadow-(md|lg)\b/);
    expect(cardVariants({ glass: false })).not.toContain("backdrop-blur");
  });

  it("lifts on hover, and stays still under reduced motion", () => {
    const { container } = render(<Card hover>x</Card>);
    const card = container.firstElementChild as HTMLElement;
    expect(card.className).toContain("hover:-translate-y-1.5");
    expect(card.className).toContain("hover:border-line-hi");
    expect(card.className).toContain("motion-reduce:transition-none");
    expect(card.className).toContain("motion-reduce:hover:translate-y-0");
    expect(card.className).toContain("motion-reduce:hover:scale-100");
  });

  it("adds the decorative spotlight layer and the data-spotlight hook", () => {
    const { container } = render(<Card spotlight>x</Card>);
    const card = container.firstElementChild as HTMLElement;
    expect(card.getAttribute("data-spotlight")).toBe("");
    const layer = spot(card) as HTMLElement;
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.className).toContain("pointer-events-none");
    expect(layer.className).toContain("opacity-0");
    expect(layer.className).toContain("group-hover/card:opacity-100");
    // The glow sits where the motion layer writes --spot-x / --spot-y, red from the token.
    expect(layer.className).toContain("var(--spot-x,30%)");
    expect(layer.className).toContain("var(--spot-y,20%)");
    expect(layer.className).toContain("var(--red)");
    expect(card.className.split(" ")).toContain("group/card");
  });

  it("merges custom classes and passes attributes through", () => {
    const { container } = render(
      <Card className="p-8" id="levels" aria-label="Carte des niveaux" role="region">
        x
      </Card>,
    );
    const card = container.firstElementChild as HTMLElement;
    expect(card.className.split(" ")).toContain("p-8");
    expect(card.className.split(" ")).not.toContain("p-4");
    expect(card.id).toBe("levels");
    expect(card.getAttribute("role")).toBe("region");
    expect(card.getAttribute("aria-label")).toBe("Carte des niveaux");
  });

  it("makes the child the card with asChild and keeps its content after the layers", () => {
    const { container } = render(
      <Card asChild hover spotlight gradientBorder className="block">
        <a href="#sign-up" className="no-underline">
          <span>Je suis acheteur</span>
        </a>
      </Card>,
    );
    expect(container.querySelectorAll("a")).toHaveLength(1);
    const link = container.firstElementChild as HTMLElement;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("#sign-up");
    expect(link.getAttribute("data-slot")).toBe("card");
    expect(link.getAttribute("data-spotlight")).toBe("");
    for (const name of ["bg-panel", "block", "no-underline"]) {
      expect(link.className.split(" ")).toContain(name);
    }
    const children = Array.from(link.children);
    expect(children[0]).toBe(ring(link));
    expect(children[1]).toBe(spot(link));
    expect(children[2]?.textContent).toBe("Je suis acheteur");
    expect(link.textContent).toBe("Je suis acheteur");
  });
});

describe("Card parts", () => {
  it("renders the eyebrow, title, description and icon box on their elements", () => {
    const { container } = render(
      <Card>
        <CardEyebrow className="mb-2">
          <CardIcon>
            <svg data-testid="icon" />
          </CardIcon>
          Pour les acheteurs
        </CardEyebrow>
        <CardTitle id="t">Vérifiez avant de payer</CardTitle>
        <CardDescription>Des faits, avec preuves.</CardDescription>
      </Card>,
    );
    const part = (name: string) => container.querySelector(`[data-slot="${name}"]`) as HTMLElement;

    expect(part("card-eyebrow").tagName).toBe("SPAN");
    expect(part("card-eyebrow").className).toContain("uppercase");
    expect(part("card-eyebrow").className).toContain("text-muted");
    expect(part("card-eyebrow").className.split(" ")).toContain("mb-2");

    expect(part("card-title").tagName).toBe("H3");
    expect(part("card-title").id).toBe("t");
    expect(part("card-title").className).toContain("font-display");
    expect(part("card-title").textContent).toBe("Vérifiez avant de payer");

    expect(part("card-description").tagName).toBe("P");
    expect(part("card-description").className).toContain("text-muted");

    expect(part("card-icon").className).toContain("bg-panel2");
    expect(part("card-icon").className).toContain("border-line-hi");
    expect(part("card-icon").querySelector("svg")).not.toBeNull();
  });
});

describe("Card gradientBorder", () => {
  it("renders no ring layer by default", () => {
    const { container } = render(<Card>x</Card>);
    expect(ring(container)).toBeNull();
  });

  it("draws the ring with the tl-gb utility, never with arbitrary mask classes", () => {
    const { container } = render(<Card gradientBorder>x</Card>);
    const layer = ring(container);
    expect(layer).not.toBeNull();
    expect(layer?.getAttribute("aria-hidden")).toBe("true");
    expect(layer?.classList.contains("tl-gb")).toBe(true);
    // `[mask:…]` is emitted after `[mask-composite:exclude]` and resets it to `add`:
    // the gradient then fills the whole card instead of a 1px ring.
    expect(layer?.className).not.toMatch(/\[mask/);
  });

  it("re-parents the ring into the child with asChild", () => {
    const { container } = render(
      <Card asChild gradientBorder>
        <article>x</article>
      </Card>,
    );
    const article = container.querySelector("article");
    expect(article?.getAttribute("data-slot")).toBe("card");
    expect(article && ring(article)?.classList.contains("tl-gb")).toBe(true);
  });
});

describe("tl-gb utility (globals.css)", () => {
  const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");
  const block = /@utility tl-gb \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";

  it("exists and is a masked 1px ring", () => {
    expect(block).toMatch(/inset:\s*-1px/);
    expect(block).toMatch(/padding:\s*1px/);
    expect(block).toMatch(/content-box/);
  });

  it("sets mask-composite: exclude after the mask shorthand, so nothing resets it", () => {
    const shorthand = block.search(/(^|\s)(-webkit-)?mask:/);
    const composite = block.search(/(^|\s)mask-composite:\s*exclude/);
    expect(shorthand).toBeGreaterThan(-1);
    expect(composite).toBeGreaterThan(shorthand);
  });
});
