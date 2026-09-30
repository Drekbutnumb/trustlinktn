/** @vitest-environment jsdom */
/** The scroll-linked pieces: `Parallax`, `ScrollProgress`, `SmoothScroll` / `MotionProvider`. */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Parallax } from "../Parallax";
import { ScrollProgress } from "../ScrollProgress";
import { LENIS_DEFAULTS, MotionProvider, SmoothScroll, useLenis } from "../SmoothScroll";
import { stubReducedMotion } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Parallax", () => {
  it("renders a <div> with its children and passes attributes through", () => {
    render(
      <Parallax className="absolute" aria-hidden="true" data-testid="layer">
        <svg data-testid="crescent" />
      </Parallax>,
    );
    const layer = screen.getByTestId("layer");
    expect(layer.tagName).toBe("DIV");
    expect(layer.classList.contains("absolute")).toBe(true);
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.contains(screen.getByTestId("crescent"))).toBe(true);
  });

  it("renders the tag given with `as` and keeps the caller's style", () => {
    render(
      <Parallax as="figure" speed={-0.3} style={{ opacity: 0.5 }} data-testid="layer">
        x
      </Parallax>,
    );
    const layer = screen.getByTestId("layer");
    expect(layer.tagName).toBe("FIGURE");
    expect(layer.style.opacity).toBe("0.5");
  });

  it("is offset on the Y axis by its speed (50px per 100px of travel at 0.5)", () => {
    render(
      <Parallax speed={0.5} data-testid="layer">
        x
      </Parallax>,
    );
    // Start of its travel across the viewport: +speed × 100 px, drifting up from there.
    expect(screen.getByTestId("layer").style.transform).toContain("translateY(50px)");
  });

  it("does not move at all under reduced motion", () => {
    stubReducedMotion(true);
    render(
      <Parallax speed={0.5} style={{ opacity: 0.5 }} data-testid="layer">
        <p>contenu</p>
      </Parallax>,
    );
    const layer = screen.getByTestId("layer");
    expect(layer.textContent).toBe("contenu");
    expect(layer.style.transform).toBe("");
    expect(layer.style.opacity).toBe("0.5");
  });
});

describe("ScrollProgress", () => {
  it("renders one decorative, empty bar and accepts a class", () => {
    const { container } = render(<ScrollProgress className="print:hidden" />);
    expect(container.children).toHaveLength(1);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.tagName).toBe("DIV");
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    expect(bar.classList.contains("print:hidden")).toBe(true);
    expect(bar.textContent).toBe("");
  });

  it("starts empty at the top of the page (scaleX 0), with or without reduced motion", () => {
    const { container, unmount } = render(<ScrollProgress />);
    expect((container.firstElementChild as HTMLElement).style.transform).toContain("scaleX(0)");
    unmount();

    stubReducedMotion(true);
    const reduced = render(<ScrollProgress />);
    const bar = reduced.container.firstElementChild as HTMLElement;
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    expect(bar.style.transform).toContain("scaleX(0)");
  });
});

function LenisProbe() {
  const lenis = useLenis();
  return <output data-testid="lenis">{lenis ? "smooth" : "native"}</output>;
}

/** A live Lenis instance marks <html> with the `lenis` class and removes it when destroyed. */
const pageIsSmooth = () => document.documentElement.classList.contains("lenis");

describe("SmoothScroll", () => {
  it("keeps touch scrolling native and honours reduced motion in its defaults", () => {
    expect(LENIS_DEFAULTS.syncTouch).toBe(false);
    expect(LENIS_DEFAULTS.smoothWheel).toBe(true);
    expect(LENIS_DEFAULTS.anchors).toBe(true);
    expect(LENIS_DEFAULTS.respectReducedMotion).toBe(true);
  });

  it("adds no wrapper element and drives the page with Lenis", async () => {
    const { container } = render(
      <SmoothScroll>
        <main>page</main>
        <LenisProbe />
      </SmoothScroll>,
    );
    expect(Array.from(container.children).map((child) => child.tagName)).toEqual([
      "MAIN",
      "OUTPUT",
    ]);
    await waitFor(() => expect(screen.getByTestId("lenis").textContent).toBe("smooth"));
    expect(pageIsSmooth()).toBe(true);
  });

  it("stops Lenis when it unmounts", async () => {
    const { unmount } = render(
      <SmoothScroll>
        <main>page</main>
      </SmoothScroll>,
    );
    await waitFor(() => expect(pageIsSmooth()).toBe(true));
    unmount();
    expect(pageIsSmooth()).toBe(false);
  });

  it("renders the children alone, with native scrolling, under reduced motion", async () => {
    stubReducedMotion(true);
    const { container } = render(
      <SmoothScroll>
        <main>page</main>
        <LenisProbe />
      </SmoothScroll>,
    );
    expect(Array.from(container.children).map((child) => child.tagName)).toEqual([
      "MAIN",
      "OUTPUT",
    ]);
    // Give a Lenis instance the time to appear: none must.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId("lenis").textContent).toBe("native");
    expect(pageIsSmooth()).toBe(false);
  });

  it("stops Lenis when the visitor turns reduced motion on, and keeps the page", async () => {
    const preference = stubReducedMotion(false);
    render(
      <SmoothScroll>
        <main>page</main>
      </SmoothScroll>,
    );
    await waitFor(() => expect(pageIsSmooth()).toBe(true));
    act(() => preference.set(true));
    await waitFor(() => expect(pageIsSmooth()).toBe(false));
    expect(screen.getByRole("main").textContent).toBe("page");
  });
});

describe("MotionProvider", () => {
  it("wraps the app without adding an element", async () => {
    const { container } = render(
      <MotionProvider>
        <main>page</main>
        <LenisProbe />
      </MotionProvider>,
    );
    expect(Array.from(container.children).map((child) => child.tagName)).toEqual([
      "MAIN",
      "OUTPUT",
    ]);
    await waitFor(() => expect(screen.getByTestId("lenis").textContent).toBe("smooth"));
  });
});
