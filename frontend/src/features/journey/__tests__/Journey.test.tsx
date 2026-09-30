// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ANCHORS } from "@/lib/routes";

import "@testing-library/jest-dom/vitest";
import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { Journey } from "../components/Journey";
import { JOURNEY_STEPS } from "../data";
import { JOURNEY_DEMO } from "../facts";

// jsdom has no IntersectionObserver; Motion's whileInView needs one to exist.
class FakeIntersectionObserver {
  readonly root = null;
  readonly rootMargin = "";
  readonly thresholds: number[] = [];
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeAll(() => {
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  cleanup();
  // A test may have switched reduced motion on: back to the default (no matchMedia in jsdom).
  vi.unstubAllGlobals();
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

function reduceMotion() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
}

function renderJourney(
  props: React.ComponentProps<typeof Journey> = {},
  locale: "fr" | "ar" | "en" = "fr",
  messages: AbstractIntlMessages = fr,
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Africa/Tunis">
      <Journey {...props} />
    </NextIntlClientProvider>,
  );
}

const titles = JOURNEY_STEPS.map((step) => fr.journey.steps[step.id].title);

describe("Journey", () => {
  it("renders one card per step of the data array, in order", () => {
    renderJourney();
    const list = screen.getByRole("list", { name: fr.journey.stepsList });
    const items = within(list).getAllByRole("listitem");
    expect(JOURNEY_STEPS).toHaveLength(5);
    expect(items).toHaveLength(JOURNEY_STEPS.length);
    expect(items.map((item) => item.dataset.step)).toEqual(JOURNEY_STEPS.map((s) => s.id));

    const headings = within(list).getAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(titles);
    for (const step of JOURNEY_STEPS) {
      const article = screen.getByRole("article", { name: fr.journey.steps[step.id].title });
      expect(article).toBeInTheDocument();
    }
  });

  it("is a labelled region opened by the title strip", () => {
    renderJourney();
    const section = screen.getByRole("region", { name: fr.journey.title });
    // The anchor every link to this section reads (`#verif` in the drawing).
    expect(section).toHaveAttribute("id", ANCHORS.verify);
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent(fr.journey.title);
    expect(within(section).getByText(fr.journey.label)).toBeInTheDocument();
    // "L'IA prépare le dossier. <b>Une personne décide.</b> Toujours."
    const strong = within(section).getByText("Une personne décide.");
    expect(strong.tagName).toBe("B");
    expect(strong.parentElement).toHaveTextContent(
      "L'IA prépare le dossier. Une personne décide. Toujours.",
    );
  });

  it("follows the array: fewer steps, fewer cards and fewer stops for the dot", () => {
    const { container } = renderJourney({ steps: JOURNEY_STEPS.slice(0, 3) });
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    const track = container.querySelector('[data-slot="journey-track"]');
    expect(track).toHaveAttribute("data-steps", "3");
    expect(track).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector('[data-slot="journey-dot"]')).toBeInTheDocument();
  });

  it("gives the desktop grid one column per step, the count the line computes its stops from", () => {
    // A sixth step (the drawing has five): the row must not stay at five columns, or the
    // sixth card wraps while the dot's stops are spread over six. (The ids are a closed union,
    // so the extra card repeats one: React warns about the duplicate key, nothing else.)
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const six = [...JOURNEY_STEPS, JOURNEY_STEPS[0]];
    for (const steps of [JOURNEY_STEPS, JOURNEY_STEPS.slice(0, 3), six]) {
      const { container, unmount } = renderJourney({ steps });
      const grid = container.querySelector<HTMLElement>('[data-slot="journey-steps"]');
      const track = container.querySelector('[data-slot="journey-track"]');
      expect(grid?.style.getPropertyValue("--journey-steps")).toBe(String(steps.length));
      expect(track).toHaveAttribute("data-steps", String(steps.length));
      // The xl columns read the variable: no fixed count in the class list.
      expect(grid?.className).toContain("var(--journey-steps)");
      expect(grid?.className).not.toMatch(/grid-cols-5\b/);
      unmount();
    }
    warn.mockRestore();
  });

  it("keeps the mini demos decorative and marks the AI step as the accent card", () => {
    const { container } = renderJourney();
    const demos = container.querySelectorAll('[data-slot="journey-demo"]');
    expect(demos).toHaveLength(JOURNEY_STEPS.length);
    for (const demo of demos) {
      expect(demo).toHaveAttribute("aria-hidden", "true");
    }

    const ai = container.querySelector('[data-step="ai"]') as HTMLElement;
    expect(ai.querySelector('[data-slot="card-gradient-border"]')).not.toBeNull();
    expect(ai.querySelector('[data-slot="card"]')?.className).toContain("border-red-line");
    // The other cards keep the plain line border and no gradient ring.
    const evidence = container.querySelector('[data-step="evidence"]') as HTMLElement;
    expect(evidence.querySelector('[data-slot="card-gradient-border"]')).toBeNull();

    // Demo copy from the drawing is there (hidden from assistive tech, visible on screen).
    expect(within(ai).getByText(fr.journey.demo.quote)).toBeInTheDocument();
    expect(within(ai).getByText(fr.journey.demo.checks.unique)).toBeInTheDocument();
    expect(within(evidence).getByText(fr.journey.demo.required)).toBeInTheDocument();
  });

  it("isolates numbers and amounts left-to-right so the Arabic page cannot reorder them", () => {
    const { container } = renderJourney();
    const ai = container.querySelector('[data-step="ai"]') as HTMLElement;
    const evidence = container.querySelector('[data-step="evidence"]') as HTMLElement;

    for (const value of [JOURNEY_DEMO.number, JOURNEY_DEMO.amount, JOURNEY_DEMO.date]) {
      expect(within(ai).getByText(value)).toHaveAttribute("dir", "ltr");
    }
    expect(within(ai).getByText(`${JOURNEY_DEMO.confidence} %`)).toHaveAttribute("dir", "ltr");
    expect(within(evidence).getByText(JOURNEY_DEMO.amount)).toHaveAttribute("dir", "ltr");
  });

  it("prints one confidence value: the bar, its number and the moderator's file agree", () => {
    // The value lives in the data (`JOURNEY_DEMO.confidence`); the catalogs only place it.
    for (const catalog of [fr, ar, en]) {
      expect(catalog.journey.demo.confidence).toContain("{confidence}");
      expect(catalog.journey.demo.fileFacts).toContain("{confidence}");
      expect(catalog.journey.demo.confidence + catalog.journey.demo.fileFacts).not.toMatch(
        new RegExp(`\\b${JOURNEY_DEMO.confidence}\\b`),
      );
    }

    // Latin digits in every language, Arabic included (the rest of the page writes them so).
    const printed = `${JOURNEY_DEMO.confidence} %`;
    for (const [locale, messages] of [
      ["fr", fr],
      ["ar", ar],
      ["en", en],
    ] as const) {
      reduceMotion(); // the bar is then drawn at its final width, no animation to wait for
      const { container, unmount } = renderJourney({}, locale, messages);
      const ai = container.querySelector('[data-step="ai"]') as HTMLElement;
      const review = container.querySelector('[data-step="review"]') as HTMLElement;
      const number = within(ai).getByText(printed);
      const bar = number.previousElementSibling?.firstElementChild as HTMLElement;
      expect(bar.style.width, locale).toBe(`${JOURNEY_DEMO.confidence}%`);
      expect(review, locale).toHaveTextContent(printed);
      expect(review.textContent, locale).not.toContain("{confidence}");
      unmount();
    }
  });

  it("accepts a different anchor and extra classes", () => {
    renderJourney({ id: "how", className: "mx-0" });
    const section = screen.getByRole("region", { name: fr.journey.title });
    expect(section).toHaveAttribute("id", "how");
    expect(section).toHaveAttribute("aria-labelledby", "how-title");
    expect(section.className).toContain("mx-0");
    expect(section.className).not.toContain("mx-4");
  });

  it("renders everything static under reduced motion", () => {
    reduceMotion();
    const { container } = renderJourney();
    const dot = container.querySelector('[data-slot="journey-dot"]') as HTMLElement;
    expect(dot.tagName).toBe("SPAN");
    expect(dot.style.left).toBe("10%");
    const items = screen.getAllByRole("listitem");
    for (const item of items) {
      expect(item.getAttribute("style")).toBeNull();
    }
    // The rising pieces of the demos are plain too: nothing starts invisible.
    const hidden = Array.from(container.querySelectorAll<HTMLElement>("[style]")).filter(
      (el) => el.style.opacity === "0",
    );
    expect(hidden).toHaveLength(0);
  });
});
